import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Location from "expo-location";
import * as SQLite from "expo-sqlite";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { generateId } from "@/utils/geo";

export interface Waypoint {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  note?: string;
  icon?: string;
  createdAt: number;
}

export interface TrackPoint {
  latitude: number;
  longitude: number;
  timestamp: number;
  speed?: number;
}

interface NavigationContextType {
  waypoints: Waypoint[];
  destination: Waypoint | null;
  currentLocation: Location.LocationObject | null;
  track: TrackPoint[];
  isTracking: boolean;
  mapFilePath: string | null;
  mapDb: SQLite.SQLiteDatabase | null;
  compassHeading: number;
  mapOpenError: string | null;
  setCompassHeading: (h: number) => void;
  addWaypoint: (wp: Omit<Waypoint, "id" | "createdAt">) => void;
  removeWaypoint: (id: string) => void;
  setDestination: (wp: Waypoint | null) => void;
  clearTrack: () => void;
  openMapFile: (uri: string) => Promise<boolean>;
  closeMap: () => void;
  requestLocationPermission: () => Promise<boolean>;
  locationPermission: boolean;
}

const NavigationContext = createContext<NavigationContextType>({
  waypoints: [],
  destination: null,
  currentLocation: null,
  track: [],
  isTracking: false,
  mapFilePath: null,
  mapDb: null,
  compassHeading: 0,
  mapOpenError: null,
  setCompassHeading: () => {},
  addWaypoint: () => {},
  removeWaypoint: () => {},
  setDestination: () => {},
  clearTrack: () => {},
  openMapFile: async () => false,
  closeMap: () => {},
  requestLocationPermission: async () => false,
  locationPermission: false,
});

const MAX_TRACK_POINTS = 1000;
const TRACK_INTERVAL_MS = 5000;
const DB_NAME = "navigation_map.db";

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const [destination, setDestinationState] = useState<Waypoint | null>(null);
  const [currentLocation, setCurrentLocation] = useState<Location.LocationObject | null>(null);
  const [track, setTrack] = useState<TrackPoint[]>([]);
  const [isTracking, setIsTracking] = useState(false);
  const [mapFilePath, setMapFilePath] = useState<string | null>(null);
  const [mapDb, setMapDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [compassHeading, setCompassHeading] = useState(0);
  const [locationPermission, setLocationPermission] = useState(false);
  const [mapOpenError, setMapOpenError] = useState<string | null>(null);

  const locationWatchRef = useRef<Location.LocationSubscription | null>(null);
  const lastTrackTimeRef = useRef(0);
  const currentDbRef = useRef<SQLite.SQLiteDatabase | null>(null);

  useEffect(() => {
    loadWaypoints();
    restoreMapFile();
  }, []);

  async function loadWaypoints() {
    try {
      const stored = await AsyncStorage.getItem("waypoints");
      if (stored) setWaypoints(JSON.parse(stored));
    } catch {}
  }

  async function saveWaypoints(wps: Waypoint[]) {
    await AsyncStorage.setItem("waypoints", JSON.stringify(wps));
  }

  async function restoreMapFile() {
    try {
      const saved = await AsyncStorage.getItem("mapFilePath");
      if (saved) {
        const info = await FileSystem.getInfoAsync(saved);
        if (info.exists) {
          await openDbFromPath(saved, true);
        } else {
          await AsyncStorage.removeItem("mapFilePath");
        }
      }
    } catch {}
  }

  const requestLocationPermission = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    const granted = status === "granted";
    setLocationPermission(granted);
    if (granted) startLocationWatch();
    return granted;
  }, []);

  function startLocationWatch() {
    if (locationWatchRef.current) return;
    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        distanceInterval: 2,
        timeInterval: 1000,
      },
      (loc) => {
        setCurrentLocation(loc);
        const now = Date.now();
        if (now - lastTrackTimeRef.current >= TRACK_INTERVAL_MS) {
          lastTrackTimeRef.current = now;
          setTrack((prev) => {
            const newPt: TrackPoint = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              timestamp: loc.timestamp,
              speed: loc.coords.speed ?? 0,
            };
            const updated = [...prev, newPt];
            return updated.length > MAX_TRACK_POINTS
              ? updated.slice(updated.length - MAX_TRACK_POINTS)
              : updated;
          });
          setIsTracking(true);
        }
      }
    ).then((sub) => {
      locationWatchRef.current = sub;
    });
  }

  async function closeExistingDb() {
    const db = currentDbRef.current;
    if (db) {
      try { await db.closeAsync(); } catch {}
      currentDbRef.current = null;
      setMapDb(null);
    }
  }

  async function openDbFromPath(sourcePath: string, skipCopy = false): Promise<boolean> {
    setMapOpenError(null);
    try {
      await closeExistingDb();

      const sqliteDir = (FileSystem.documentDirectory ?? "") + "SQLite/";
      await FileSystem.makeDirectoryAsync(sqliteDir, { intermediates: true });
      const dbPath = sqliteDir + DB_NAME;

      if (!skipCopy) {
        const existing = await FileSystem.getInfoAsync(dbPath);
        if (existing.exists) {
          await FileSystem.deleteAsync(dbPath, { idempotent: true });
        }
        await FileSystem.copyAsync({ from: sourcePath, to: dbPath });
        const after = await FileSystem.getInfoAsync(dbPath);
        if (!after.exists) {
          throw new Error("فشل نسخ الملف إلى مجلد التطبيق");
        }
      }

      const db = await SQLite.openDatabaseAsync(DB_NAME, { enableChangeListener: false });

      const tilesCheck = await db.getFirstAsync<{ cnt: number }>(
        "SELECT count(*) as cnt FROM sqlite_master WHERE type='table' AND name='tiles'"
      );
      if (!tilesCheck || tilesCheck.cnt === 0) {
        await db.closeAsync();
        if (!skipCopy) await FileSystem.deleteAsync(dbPath, { idempotent: true });
        throw new Error("الملف لا يحتوي على جدول tiles — تأكد أنه ملف MBTiles صحيح");
      }

      currentDbRef.current = db;
      setMapDb(db);
      setMapFilePath(dbPath);
      await AsyncStorage.setItem("mapFilePath", dbPath);
      return true;
    } catch (e: any) {
      const msg: string = e?.message ?? String(e);
      console.error("[MAP] openDbFromPath failed:", msg);
      setMapOpenError(msg);
      return false;
    }
  }

  const openMapFile = useCallback(async (uri: string) => {
    return openDbFromPath(uri, false);
  }, []);

  const closeMap = useCallback(async () => {
    await closeExistingDb();
    setMapFilePath(null);
    setMapOpenError(null);
    await AsyncStorage.removeItem("mapFilePath");
    const dbPath = (FileSystem.documentDirectory ?? "") + "SQLite/" + DB_NAME;
    await FileSystem.deleteAsync(dbPath, { idempotent: true }).catch(() => {});
  }, []);

  const addWaypoint = useCallback((wp: Omit<Waypoint, "id" | "createdAt">) => {
    const newWp: Waypoint = { ...wp, id: generateId(), createdAt: Date.now() };
    setWaypoints((prev) => {
      const updated = [...prev, newWp];
      saveWaypoints(updated);
      return updated;
    });
  }, []);

  const removeWaypoint = useCallback((id: string) => {
    setWaypoints((prev) => {
      const updated = prev.filter((w) => w.id !== id);
      saveWaypoints(updated);
      return updated;
    });
    setDestinationState((d) => (d?.id === id ? null : d));
  }, []);

  const setDestination = useCallback((wp: Waypoint | null) => {
    setDestinationState(wp);
  }, []);

  const clearTrack = useCallback(() => {
    setTrack([]);
    setIsTracking(false);
  }, []);

  return (
    <NavigationContext.Provider
      value={{
        waypoints,
        destination,
        currentLocation,
        track,
        isTracking,
        mapFilePath,
        mapDb,
        compassHeading,
        mapOpenError,
        setCompassHeading,
        addWaypoint,
        removeWaypoint,
        setDestination,
        clearTrack,
        openMapFile,
        closeMap,
        requestLocationPermission,
        locationPermission,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation() {
  return useContext(NavigationContext);
}
