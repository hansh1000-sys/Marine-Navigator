import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapWebView, { MapWebViewRef } from "@/components/MapWebView";
import { useNavigation } from "@/context/NavigationContext";
import { useTheme } from "@/context/ThemeContext";
import { useColors } from "@/hooks/useColors";
import { formatLatDM, formatLonDM, haversineNM } from "@/utils/geo";

async function ensureSqliteDir() {
  if (!FileSystem.documentDirectory) return;
  const dir = FileSystem.documentDirectory + "SQLite/";
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
}

const WAYPOINT_ICONS = [
  "📍","📌","⚓","🚢","🛥️","⛵","🗺️","🧭",
  "🌊","🏝️","🐟","🐠","🦈","🐬","🐳","🦭",
  "⭐","🔴","🟡","🟢","🔵","🟠","🟣","⚪",
  "🚩","🏁","🎯","🔑","🗝️","💎","🏆","⚠️",
  "🏠","🏢","🏭","⛽","🅿️","🚁","✈️","🚗",
  "☀️","🌙","⛅","🌧️","🌈","🌅","🌠","🌋",
  "🎣","🤿","🏄","🌴","🏔️","🏖️","🏗️","🔭",
  "❌","✅","⭕","💠","🔷","🔶","🔸","🔹",
];

interface Coords { lat: number; lng: number; }

export default function MapScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isDark } = useTheme();
  const {
    mapDb, mapOpenError, openMapFile, waypoints, track,
    currentLocation, setDestination, addWaypoint,
    requestLocationPermission, locationPermission,
  } = useNavigation();

  const mapRef = useRef<MapWebViewRef>(null);
  const [loading, setLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapCenter, setMapCenter] = useState<Coords | null>(null);

  const [longPress, setLongPress] = useState<Coords | null>(null);
  const [pendingCoords, setPendingCoords] = useState<Coords | null>(null);
  const [savingActive, setSavingActive] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("");

  const [wpActionId, setWpActionId] = useState<string | null>(null);

  useEffect(() => {
    ensureSqliteDir();
    if (!locationPermission) requestLocationPermission();
    const cleanup = handleIncomingLinks();
    return cleanup;
  }, []);

  function handleIncomingLinks() {
    Linking.getInitialURL().then((url) => { if (url) tryOpenFromUrl(url); }).catch(() => {});
    const sub = Linking.addEventListener("url", ({ url }) => { if (url) tryOpenFromUrl(url); });
    return () => sub.remove();
  }

  async function tryOpenFromUrl(url: string) {
    if (!url) return;
    const lower = url.toLowerCase();
    if (lower.endsWith(".mbtiles") || lower.includes("mbtiles")) {
      setLoading(true);
      const ok = await openMapFile(url);
      setLoading(false);
      if (!ok) Alert.alert("خطأ في فتح الخريطة", mapOpenError ?? "تعذّر فتح الملف.", [{ text: "حسناً" }]);
    }
  }

  useEffect(() => {
    if (mapReady && currentLocation)
      mapRef.current?.updateLocation(currentLocation.coords.latitude, currentLocation.coords.longitude);
  }, [currentLocation, mapReady]);

  useEffect(() => { if (mapReady) mapRef.current?.updateWaypoints(waypoints); }, [waypoints, mapReady]);
  useEffect(() => { if (mapReady) mapRef.current?.updateTrack(track); }, [track, mapReady]);

  const handleMapReady = useCallback(async () => {
    setMapReady(true);
    if (mapDb) await initMap(mapDb);
    if (currentLocation)
      mapRef.current?.updateLocation(currentLocation.coords.latitude, currentLocation.coords.longitude);
    mapRef.current?.updateWaypoints(waypoints);
    mapRef.current?.updateTrack(track);
  }, [mapDb, currentLocation, waypoints, track]);

  async function initMap(db: any) {
    try {
      const meta = (await db.getAllAsync("SELECT name, value FROM metadata")) as { name: string; value: string }[];
      let minZoom = 0, maxZoom = 18, lat = 27.4, lng = 49.9, zoom = 10;
      for (const row of meta) {
        if (row.name === "minzoom") minZoom = parseInt(row.value) || 0;
        if (row.name === "maxzoom") maxZoom = parseInt(row.value) || 18;
        if (row.name === "center") {
          const p = row.value.split(",");
          if (p.length >= 3) { lng = parseFloat(p[0]); lat = parseFloat(p[1]); zoom = parseInt(p[2]); }
        }
        if (row.name === "bounds") {
          const b = row.value.split(",");
          if (b.length === 4) { lng = (parseFloat(b[0]) + parseFloat(b[2])) / 2; lat = (parseFloat(b[1]) + parseFloat(b[3])) / 2; }
        }
      }
      mapRef.current?.sendInit(minZoom, maxZoom, lat, lng, zoom);
    } catch {
      mapRef.current?.sendInit(0, 18, 27.4, 49.9, 10);
    }
  }

  async function handleOpenMap() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = (asset.name ?? "").toLowerCase();
      if (name && !name.endsWith(".mbtiles") && !name.endsWith(".db") && !name.endsWith(".sqlite")) {
        Alert.alert("ملف غير مدعوم", `التطبيق يدعم ملفات .mbtiles فقط.\nالملف: ${asset.name}`, [{ text: "حسناً" }]);
        return;
      }
      setLoading(true);
      const ok = await openMapFile(asset.uri);
      setLoading(false);
      if (!ok) {
        Alert.alert("فشل فتح الخريطة", mapOpenError ? `السبب: ${mapOpenError}` : "تعذّر فتح ملف الخريطة.", [{ text: "حسناً" }]);
        return;
      }
      if (mapReady && mapDb) await initMap(mapDb);
    } catch (e: any) {
      setLoading(false);
      Alert.alert("خطأ", e?.message ?? "حدث خطأ غير متوقع", [{ text: "حسناً" }]);
    }
  }

  function handleCenterOnMe() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    mapRef.current?.centerOnLocation();
  }

  function handleWaypointClick(id: string, name: string) {
    const wp = waypoints.find((w) => w.id === id);
    if (!wp) return;
    Alert.alert(
      wp.name,
      `${formatLatDM(wp.latitude)}\n${formatLonDM(wp.longitude)}`,
      [
        { text: "تعيين وجهة", onPress: () => { setDestination(wp); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } },
        { text: "إلغاء", style: "cancel" },
      ]
    );
  }

  function handleMapMove(lat: number, lng: number) {
    setMapCenter({ lat, lng });
  }

  function handleLongPress(lat: number, lng: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLongPress({ lat, lng });
  }

  function handleSetDestFromLongPress() {
    if (!longPress) return;
    const wp = {
      id: Date.now().toString(),
      name: `وجهة ${formatLatDM(longPress.lat)}`,
      latitude: longPress.lat,
      longitude: longPress.lng,
      createdAt: Date.now(),
    };
    setDestination(wp);
    setLongPress(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function openSaveModal(coords: Coords) {
    setPendingCoords(coords);
    setSaveNameInput((waypoints.length + 1).toString());
    setSelectedIcon("");
    setLongPress(null);
    setSavingActive(true);
  }

  function handleSaveWaypoint() {
    if (!pendingCoords) return;
    const name = saveNameInput.trim() || (waypoints.length + 1).toString();
    addWaypoint({ name, latitude: pendingCoords.lat, longitude: pendingCoords.lng, icon: selectedIcon || undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setSavingActive(false);
    setSaveNameInput("");
    setSelectedIcon("");
    setPendingCoords(null);
  }

  const centerDistNM = (mapCenter && currentLocation)
    ? haversineNM(currentLocation.coords.latitude, currentLocation.coords.longitude, mapCenter.lat, mapCenter.lng)
    : null;

  const btnTop = insets.top + 12;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <MapWebView
        ref={mapRef}
        db={mapDb}
        waypoints={waypoints}
        track={track}
        currentLat={currentLocation?.coords.latitude}
        currentLng={currentLocation?.coords.longitude}
        darkMode={isDark}
        onWaypointClick={handleWaypointClick}
        onMapReady={handleMapReady}
        onMapMove={handleMapMove}
        onLongPress={handleLongPress}
      />

      {!mapDb && !loading && (
        <View style={styles.noMapOverlay} pointerEvents="none">
          <View style={[styles.noMapCard, { backgroundColor: colors.card + "EE" }]}>
            <Ionicons name="map-outline" size={44} color={colors.mutedForeground} />
            <Text style={[styles.noMapText, { color: colors.mutedForeground }]}>لا توجد خريطة محملة</Text>
            <Text style={[styles.noMapSub, { color: colors.mutedForeground + "99" }]}>
              اضغط زر المجلد لفتح ملف MBTiles
            </Text>
          </View>
        </View>
      )}

      {loading && (
        <View style={styles.loadingOverlay}>
          <View style={[styles.loadingCard, { backgroundColor: colors.card }]}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[styles.loadingText, { color: colors.text }]}>جارٍ تحميل الخريطة...</Text>
          </View>
        </View>
      )}

      <View style={styles.crosshairContainer} pointerEvents="none">
        <View style={[styles.crosshairV, { backgroundColor: colors.accent }]} />
        <View style={[styles.crosshairH, { backgroundColor: colors.accent }]} />
        <View style={[styles.crosshairDot, { backgroundColor: colors.accent }]} />
      </View>

      {centerDistNM != null && (
        <View
          style={[styles.centerInfoBadge, { backgroundColor: colors.card + "F0", borderColor: colors.border }]}
          pointerEvents="none"
        >
          <Text style={[styles.centerInfoText, { color: colors.text }]}>
            {centerDistNM < 0.1
              ? `${(centerDistNM * 1852).toFixed(0)} م`
              : `${centerDistNM.toFixed(2)} م.ب`}
          </Text>
        </View>
      )}

      <View style={[styles.topButtons, { top: btnTop }]}>
        <TouchableOpacity
          style={[styles.mapBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={handleOpenMap}
          activeOpacity={0.8}
        >
          <Ionicons name="folder-open" size={22} color={colors.accent} />
        </TouchableOpacity>
      </View>

      <View style={[styles.rightButtons, { top: btnTop }]}>
        <TouchableOpacity
          style={[styles.mapBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          onPress={() => mapRef.current?.inject("map.setZoom(Math.min(map.getZoom()+1,18))")}
          activeOpacity={0.8}
        >
          <Ionicons name="add" size={24} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.mapBtn, { backgroundColor: colors.card, borderColor: colors.border, marginTop: 8 }]}
          onPress={() => mapRef.current?.inject("map.setZoom(Math.max(map.getZoom()-1,0))")}
          activeOpacity={0.8}
        >
          <Ionicons name="remove" size={24} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={[styles.bottomButtons, { bottom: insets.bottom + 70 }]}>
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 10 }]}
          onPress={() => mapCenter && openSaveModal(mapCenter)}
          activeOpacity={0.8}
        >
          <Ionicons name="bookmark" size={20} color={colors.accent} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.centerBtn, { backgroundColor: colors.primary }]}
          onPress={handleCenterOnMe}
          activeOpacity={0.8}
        >
          <MaterialIcons name="my-location" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Long Press Popup */}
      <Modal visible={!!longPress} transparent animationType="fade" onRequestClose={() => setLongPress(null)}>
        <TouchableOpacity style={styles.popupBackdrop} activeOpacity={1} onPress={() => setLongPress(null)}>
          <View
            style={[styles.popupCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            onStartShouldSetResponder={() => true}
          >
            <Text style={[styles.popupTitle, { color: colors.text }]}>نقطة محددة</Text>
            {longPress && (
              <>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLatDM(longPress.lat)}</Text>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLonDM(longPress.lng)}</Text>
              </>
            )}
            <View style={styles.popupBtns}>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.primary }]}
                onPress={handleSetDestFromLongPress}
                activeOpacity={0.85}
              >
                <Ionicons name="navigate" size={16} color="#FFF" />
                <Text style={styles.popupBtnText}>تعيين كوجهة</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.accent + "22", borderColor: colors.accent, borderWidth: 1 }]}
                onPress={() => longPress && openSaveModal(longPress)}
                activeOpacity={0.85}
              >
                <Ionicons name="bookmark" size={16} color={colors.accent} />
                <Text style={[styles.popupBtnText, { color: colors.accent }]}>حفظ الإحداثية</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Save Waypoint Modal */}
      <Modal visible={savingActive} transparent animationType="slide" onRequestClose={() => setSavingActive(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1, justifyContent: "flex-end" }}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setSavingActive(false)} />
          <View
            style={[styles.saveSheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 16 }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.popupTitle, { color: colors.text }]}>حفظ إحداثية</Text>

            {pendingCoords && (
              <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>
                {formatLatDM(pendingCoords.lat)} · {formatLonDM(pendingCoords.lng)}
              </Text>
            )}

            <TextInput
              style={[styles.nameInput, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="اسم الإحداثية"
              placeholderTextColor={colors.mutedForeground}
              value={saveNameInput}
              onChangeText={setSaveNameInput}
              textAlign="right"
              autoFocus
              returnKeyType="done"
            />

            <Text style={[styles.iconLabel, { color: colors.mutedForeground }]}>رمز (اختياري)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScrollRow}>
              <TouchableOpacity
                style={[
                  styles.iconCell,
                  !selectedIcon && { borderColor: colors.primary, backgroundColor: colors.primary + "22" },
                  { borderColor: !selectedIcon ? colors.primary : colors.border },
                ]}
                onPress={() => setSelectedIcon("")}
              >
                <Text style={{ fontSize: 18, color: colors.mutedForeground }}>—</Text>
              </TouchableOpacity>
              {WAYPOINT_ICONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={[
                    styles.iconCell,
                    selectedIcon === emoji && { borderColor: colors.primary, backgroundColor: colors.primary + "22" },
                    { borderColor: selectedIcon === emoji ? colors.primary : colors.border },
                  ]}
                  onPress={() => setSelectedIcon(emoji)}
                >
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.popupBtns}>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.muted, flex: 1 }]}
                onPress={() => setSavingActive(false)}
                activeOpacity={0.8}
              >
                <Text style={[styles.popupBtnText, { color: colors.mutedForeground }]}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.primary, flex: 1 }]}
                onPress={handleSaveWaypoint}
                activeOpacity={0.85}
              >
                <Ionicons name="checkmark" size={16} color="#FFF" />
                <Text style={styles.popupBtnText}>حفظ</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  noMapOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  noMapCard: { padding: 28, borderRadius: 18, alignItems: "center", gap: 10, maxWidth: 260 },
  noMapText: { fontSize: 16, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  noMapSub: { fontSize: 13, textAlign: "center", maxWidth: 200, lineHeight: 20 },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" },
  loadingCard: { padding: 28, borderRadius: 18, alignItems: "center", gap: 12, minWidth: 200 },
  loadingText: { fontSize: 15, fontFamily: "Inter_500Medium" },
  crosshairContainer: {
    position: "absolute", top: "50%", left: "50%",
    width: 0, height: 0, alignItems: "center", justifyContent: "center",
  },
  crosshairV: { position: "absolute", width: 2, height: 24, opacity: 0.9 },
  crosshairH: { position: "absolute", height: 2, width: 24, opacity: 0.9 },
  crosshairDot: { position: "absolute", width: 6, height: 6, borderRadius: 3 },
  centerInfoBadge: {
    position: "absolute", alignSelf: "center",
    top: "50%", marginTop: 32,
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 12, borderWidth: 1,
    alignItems: "center",
  },
  centerInfoText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  topButtons: { position: "absolute", left: 12 },
  rightButtons: { position: "absolute", right: 12 },
  mapBtn: {
    width: 46, height: 46, borderRadius: 10,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.4, shadowRadius: 4, elevation: 5,
  },
  bottomButtons: { position: "absolute", right: 12, alignItems: "center" },
  saveBtn: {
    width: 42, height: 42, borderRadius: 10,
    alignItems: "center", justifyContent: "center", borderWidth: 1,
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4, elevation: 4,
  },
  centerBtn: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#1E90FF", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.6, shadowRadius: 6, elevation: 6,
  },
  popupBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  popupCard: {
    width: 290, borderRadius: 18, borderWidth: 1, padding: 20, gap: 10, alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },
  popupTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  popupCoord: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center" },
  popupBtns: { flexDirection: "row", gap: 10, marginTop: 4, width: "100%" },
  popupBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 12, borderRadius: 12,
  },
  popupBtnText: { color: "#FFF", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  saveSheet: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 12, paddingHorizontal: 20, gap: 12,
  },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 4 },
  nameInput: {
    borderRadius: 10, borderWidth: 1,
    paddingHorizontal: 14, paddingVertical: 13,
    fontSize: 15, fontFamily: "Inter_400Regular", width: "100%",
  },
  iconLabel: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "right" },
  iconScrollRow: { maxHeight: 58 },
  iconCell: {
    width: 48, height: 48, borderRadius: 10, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center", marginRight: 6,
  },
});
