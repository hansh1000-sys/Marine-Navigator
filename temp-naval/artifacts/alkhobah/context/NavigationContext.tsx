import "@/tasks/backgroundLocation";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Asset } from "expo-asset";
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
import { AppState, AppStateStatus } from "react-native";
import { BACKGROUND_LOCATION_TASK } from "@/tasks/backgroundLocation";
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
  pendingMapGoto: { lat: number; lng: number } | null;
  setCompassHeading: (h: number) => void;
  addWaypoint: (wp: Omit<Waypoint, "id" | "createdAt">) => void;
  addWaypoints: (wps: Omit<Waypoint, "id" | "createdAt">[]) => void;
  removeWaypoint: (id: string) => void;
  updateWaypoint: (id: string, updates: Partial<Omit<Waypoint, "id" | "createdAt">>) => void;
  setDestination: (wp: Waypoint | null) => void;
  clearTrack: () => void;
  openMapFile: (uri: string) => Promise<boolean>;
  closeMap: () => void;
  requestLocationPermission: () => Promise<boolean>;
  locationPermission: boolean;
  gotoMapWaypoint: (lat: number, lng: number) => void;
  clearPendingMapGoto: () => void;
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
  pendingMapGoto: null,
  setCompassHeading: () => {},
  addWaypoint: () => {},
  addWaypoints: () => {},
  removeWaypoint: () => {},
  updateWaypoint: () => {},
  setDestination: () => {},
  clearTrack: () => {},
  openMapFile: async () => false,
  closeMap: () => {},
  requestLocationPermission: async () => false,
  locationPermission: false,
  gotoMapWaypoint: () => {},
  clearPendingMapGoto: () => {},
});

const MAX_TRACK_POINTS = 2000;
const TRACK_INTERVAL_MS = 3000;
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
  const [pendingMapGoto, setPendingMapGoto] = useState<{ lat: number; lng: number } | null>(null);

  const locationWatchRef = useRef<Location.LocationSubscription | null>(null);
  const lastTrackTimeRef = useRef(0);
  const currentDbRef = useRef<SQLite.SQLiteDatabase | null>(null);
  const appStateRef = useRef(AppState.currentState);
  const trackSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadPersisted();
    autoLoadMap();

    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current.match(/inactive|background/) && next === "active") {
        syncBackgroundTrack();
      }
      appStateRef.current = next;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (track.length === 0) return;
    if (trackSaveTimerRef.current) clearTimeout(trackSaveTimerRef.current);
    trackSaveTimerRef.current = setTimeout(() => {
      AsyncStorage.setItem("saved_track", JSON.stringify(track)).catch(() => {});
    }, 4000);
  }, [track]);

  async function syncBackgroundTrack() {
    try {
      const stored = await AsyncStorage.getItem("bg_track");
      if (stored) {
        const bgTrack: TrackPoint[] = JSON.parse(stored);
        if (bgTrack.length > 0) {
          setTrack((prev) => [...prev, ...bgTrack].slice(-MAX_TRACK_POINTS));
          await AsyncStorage.removeItem("bg_track");
        }
      }
      const lastLocStr = await AsyncStorage.getItem("bg_last_location");
      if (lastLocStr) {
        const lastLoc = JSON.parse(lastLocStr);
        setCurrentLocation((prev) =>
          prev
            ? {
                ...prev,
                coords: { ...prev.coords, latitude: lastLoc.latitude, longitude: lastLoc.longitude, speed: lastLoc.speed },
                timestamp: lastLoc.timestamp,
              }
            : null
        );
      }
    } catch {}
  }

  async function loadPersisted() {
    try {
      const stored = await AsyncStorage.getItem("waypoints");
      if (stored) setWaypoints(JSON.parse(stored));
    } catch {}
    try {
      const storedTrack = await AsyncStorage.getItem("saved_track");
      if (storedTrack) {
        const t: TrackPoint[] = JSON.parse(storedTrack);
        if (t.length > 0) setTrack(t);
      }
    } catch {}
  }

  async function saveWaypoints(wps: Waypoint[]) {
    await AsyncStorage.setItem("waypoints", JSON.stringify(wps));
  }

  async function autoLoadMap() {
    try {
      const saved = await AsyncStorage.getItem("mapFilePath");
      if (saved) {
        const info = await FileSystem.getInfoAsync(saved);
        if (info.exists) {
          await openDbFromPath(saved, true);
          return;
        }
        await AsyncStorage.removeItem("mapFilePath");
      }
      await loadBundledMap();
    } catch {}
  }

  async function loadBundledMap() {
    try {
      const asset = Asset.fromModule(require("../assets/map/navionics.mbtiles"));
      await asset.downloadAsync();
      if (asset.localUri) {
        await openDbFromPath(asset.localUri, false);
      }
    } catch (e: any) {
      console.warn("[MAP] bundled load failed:", e?.message);
    }
  }

  const requestLocationPermission = useCallback(async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    const granted = status === "granted";
    setLocationPermission(granted);
    if (granted) {
      startLocationWatch();
      startBackgroundTracking();
    }
    return granted;
  }, []);

  function startLocationWatch() {
    if (locationWatchRef.current) return;
    Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.BestForNavigation,
        distanceInterval: 1,
        timeInterval: 1000,
      },
      (loc) => {
        setCurrentLocation(loc);
        const acc = loc.coords.accuracy ?? 999;
        if (acc > 40) return;
        const now = Date.now();
        if (now - lastTrackTimeRef.current >= TRACK_INTERVAL_MS) {
          lastTrackTimeRef.current = now;
          setTrack((prev) => {
            const lat = loc.coords.latitude;
            const lng = loc.coords.longitude;
            if (prev.length > 0) {
              const last = prev[prev.length - 1];
              const dlat = Math.abs(lat - last.latitude);
              const dlng = Math.abs(lng - last.longitude);
              if (dlat < 0.00002 && dlng < 0.00002) return prev;
            }
            const newPt: TrackPoint = {
              latitude: lat,
              longitude: lng,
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

  async function startBackgroundTracking() {
    try {
      const bgStatus = await Location.getBackgroundPermissionsAsync();
      if (bgStatus.status !== "granted") {
        await Location.requestBackgroundPermissionsAsync();
      }
      const bgGranted = (await Location.getBackgroundPermissionsAsync()).status === "granted";
      if (!bgGranted) return;

      const isRunning = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      if (!isRunning) {
        await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
          accuracy: Location.Accuracy.BestForNavigation,
          distanceInterval: 10,
          timeInterval: 5000,
          showsBackgroundLocationIndicator: true,
          foregroundService: {
            notificationTitle: "الخوبة للملاحة",
            notificationBody: "تسجيل المسار جارٍ في الخلفية...",
            notificationColor: "#1E90FF",
          },
        });
      }
    } catch (e: any) {
      console.warn("[BG] startBackgroundTracking:", e?.message);
    }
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

  const addWaypoints = useCallback((wps: Omit<Waypoint, "id" | "createdAt">[]) => {
    const now = Date.now();
    const newWps: Waypoint[] = wps.map((wp, i) => ({
      ...wp, id: generateId() + i, createdAt: now + i,
    }));
    setWaypoints((prev) => {
      const updated = [...prev, ...newWps];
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

  const updateWaypoint = useCallback(
    (id: string, updates: Partial<Omit<Waypoint, "id" | "createdAt">>) => {
      setWaypoints((prev) => {
        const updated = prev.map((w) => (w.id === id ? { ...w, ...updates } : w));
        saveWaypoints(updated);
        return updated;
      });
      setDestinationState((d) => (d?.id === id ? { ...d, ...updates } : d));
    },
    []
  );

  const setDestination = useCallback((wp: Waypoint | null) => {
    setDestinationState(wp);
  }, []);

  const clearTrack = useCallback(() => {
    setTrack([]);
    setIsTracking(false);
    AsyncStorage.removeItem("saved_track").catch(() => {});
  }, []);

  const gotoMapWaypoint = useCallback((lat: number, lng: number) => {
    setPendingMapGoto({ lat, lng });
  }, []);

  const clearPendingMapGoto = useCallback(() => {
    setPendingMapGoto(null);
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
        pendingMapGoto,
        setCompassHeading,
        addWaypoint,
        addWaypoints,
        removeWaypoint,
        updateWaypoint,
        setDestination,
        clearTrack,
        openMapFile,
        closeMap,
        requestLocationPermission,
        locationPermission,
        gotoMapWaypoint,
        clearPendingMapGoto,
      }}
    >
      {children}
    </NavigationContext.Provider>
  );
}

export function useNavigation() {
  return useContext(NavigationContext);
}
