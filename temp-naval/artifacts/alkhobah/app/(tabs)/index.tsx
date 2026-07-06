import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Alert, KeyboardAvoidingView, Linking,
  Modal, Platform, ScrollView, StyleSheet, Text, TextInput,
  TouchableOpacity, View,
} from "react-native";
import MapWebView, { MapWebViewRef } from "@/components/MapWebView";
import { useDeviceButtons, useDevicePressEnd, useDevicePressStart } from "@/context/DeviceContext";
import { useNavigation } from "@/context/NavigationContext";
import { useTheme } from "@/context/ThemeContext";
import { useColors } from "@/hooks/useColors";
import { useCompass } from "@/hooks/useCompass";
import { bearing, formatLatDM, formatLonDM, haversineNM } from "@/utils/geo";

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

const PAN_PX = 16;        // pixels per D-pad tick
const PAN_MS = 55;        // interval between continuous pan ticks

function headingToCardinal(deg: number): string {
  const c = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  return c[Math.round(deg / 22.5) % 16] ?? "N";
}

export default function MapScreen() {
  const colors = useColors();
  const { isDark } = useTheme();
  const {
    mapDb, mapOpenError, openMapFile, waypoints, track,
    currentLocation, destination, setDestination, addWaypoint,
    requestLocationPermission, locationPermission,
    pendingMapGoto, clearPendingMapGoto, compassHeading,
  } = useNavigation();

  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const { heading } = useCompass(isFocused);
  const displayHeading = heading ?? compassHeading ?? 0;

  const mapRef = useRef<MapWebViewRef>(null);
  const panTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [loading, setLoading] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapCenter, setMapCenter] = useState<Coords | null>(null);

  const [longPress, setLongPress] = useState<Coords | null>(null);
  const [pendingCoords, setPendingCoords] = useState<Coords | null>(null);
  const [savingActive, setSavingActive] = useState(false);
  const [saveNameInput, setSaveNameInput] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("");

  // ── Measuring mode ──────────────────────────────────────────────────────────
  // 'off' → 'needB' (after first OK sets point A)
  const [measureMode, setMeasureMode] = useState<"off" | "needB">("off");
  const [measureA, setMeasureA] = useState<Coords | null>(null);

  // ── OK menu ─────────────────────────────────────────────────────────────────
  const [okMenuVisible, setOkMenuVisible] = useState(false);

  useEffect(() => {
    if (!locationPermission) requestLocationPermission();
    handleIncomingLinks();
  }, []);

  useEffect(() => {
    if (mapReady && pendingMapGoto) {
      mapRef.current?.gotoWaypoint(pendingMapGoto.lat, pendingMapGoto.lng);
      clearPendingMapGoto();
    }
  }, [pendingMapGoto, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    if (destination) {
      mapRef.current?.updateDestination(destination.latitude, destination.longitude);
    } else {
      mapRef.current?.updateDestination(null, null);
    }
  }, [destination, mapReady]);

  function handleIncomingLinks() {
    Linking.getInitialURL().then((url) => { if (url) tryOpenFromUrl(url); }).catch(() => {});
    Linking.addEventListener("url", ({ url }) => { if (url) tryOpenFromUrl(url); });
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
    if (mapReady && currentLocation) {
      mapRef.current?.updateLocation(
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        displayHeading
      );
    }
  }, [currentLocation, mapReady, displayHeading]);

  useEffect(() => { if (mapReady) mapRef.current?.updateWaypoints(waypoints.slice(0, 300)); }, [waypoints, mapReady]);
  useEffect(() => { if (mapReady) mapRef.current?.updateTrack(track); }, [track, mapReady]);

  const handleMapReady = useCallback(async () => {
    setMapReady(true);
    if (mapDb) await initMap(mapDb);
    if (currentLocation) {
      mapRef.current?.updateLocation(
        currentLocation.coords.latitude,
        currentLocation.coords.longitude,
        displayHeading
      );
    }
    mapRef.current?.updateWaypoints(waypoints.slice(0, 300));
    mapRef.current?.updateTrack(track);
    if (destination) mapRef.current?.updateDestination(destination.latitude, destination.longitude);
    if (pendingMapGoto) {
      mapRef.current?.gotoWaypoint(pendingMapGoto.lat, pendingMapGoto.lng);
      clearPendingMapGoto();
    }
  }, [mapDb, currentLocation, waypoints, track, destination, pendingMapGoto, displayHeading]);

  useEffect(() => {
    if (mapReady && mapDb) initMap(mapDb);
  }, [mapDb, mapReady]);

  async function initMap(db: any) {
    try {
      const meta = (await db.getAllAsync("SELECT name, value FROM metadata")) as { name: string; value: string }[];
      let minZoom = 0, maxZoom = 14, lat = 27.4, lng = 49.9, zoom = 10;
      for (const row of meta) {
        if (row.name === "minzoom") minZoom = parseInt(row.value) || 0;
        if (row.name === "maxzoom") maxZoom = parseInt(row.value) || 14;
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
      mapRef.current?.sendInit(0, 14, 27.4, 49.9, 10);
    }
  }

  function handleCenterOnMe() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    mapRef.current?.centerOnLocation();
  }

  function handleWaypointClick(id: string, _name: string) {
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

  function handleMapMove(lat: number, lng: number) { setMapCenter({ lat, lng }); }
  function handleLongPress(lat: number, lng: number) {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLongPress({ lat, lng });
  }

  function handleSetDestFromLongPress() {
    if (!longPress) return;
    const wp = { id: Date.now().toString(), name: `وجهة ${formatLatDM(longPress.lat)}`, latitude: longPress.lat, longitude: longPress.lng, createdAt: Date.now() };
    setDestination(wp);
    setLongPress(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function handleSetDestFromOk() {
    if (!mapCenter) return;
    const wp = {
      id: Date.now().toString(),
      name: `وجهة ${formatLatDM(mapCenter.lat)}`,
      latitude: mapCenter.lat,
      longitude: mapCenter.lng,
      createdAt: Date.now(),
    };
    setDestination(wp);
    setOkMenuVisible(false);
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
    setSavingActive(false); setSaveNameInput(""); setSelectedIcon(""); setPendingCoords(null);
  }

  // ── D-pad continuous pan ────────────────────────────────────────────────────
  function startPan(dx: number, dy: number) {
    stopPan();
    mapRef.current?.inject(`map.panBy([${dx},${dy}],{animate:false})`);
    panTimerRef.current = setInterval(() => {
      mapRef.current?.inject(`map.panBy([${dx},${dy}],{animate:false})`);
    }, PAN_MS);
  }
  function stopPan() {
    if (panTimerRef.current) { clearInterval(panTimerRef.current); panTimerRef.current = null; }
  }

  useEffect(() => () => stopPan(), []);

  useDevicePressStart((btn) => {
    if (btn === "D_UP")    { startPan(0, -PAN_PX); return true; }
    if (btn === "D_DOWN")  { startPan(0,  PAN_PX); return true; }
    if (btn === "D_LEFT")  { startPan(-PAN_PX, 0); return true; }
    if (btn === "D_RIGHT") { startPan( PAN_PX, 0); return true; }
  }, []);

  useDevicePressEnd((btn) => {
    if (["D_UP","D_DOWN","D_LEFT","D_RIGHT"].includes(btn)) { stopPan(); return true; }
  }, []);

  // ── Zoom & OK buttons ───────────────────────────────────────────────────────
  // priority=10 يضمن أن شاشة الخريطة تأخذ الأولوية دائماً على شاشة الإحداثيات (priority=0)
  useDeviceButtons((btn) => {
    if (!isFocused) return; // لا تعمل إلا عند الفعالية على شاشة الخريطة
    if (btn === "ZOOM_IN") {
      mapRef.current?.inject("map.setZoom(Math.min(map.getZoom()+1,18))");
      return true;
    }
    if (btn === "ZOOM_OUT") {
      mapRef.current?.inject("map.setZoom(Math.max(map.getZoom()-1,0))");
      return true;
    }
    if (btn === "OK") {
      if (measureMode === "needB") {
        // Complete measurement: set point B
        if (mapCenter && measureA) {
          const distNM = haversineNM(measureA.lat, measureA.lng, mapCenter.lat, mapCenter.lng);
          const distKM = distNM * 1.852;
          const bear   = bearing(measureA.lat, measureA.lng, mapCenter.lat, mapCenter.lng);
          // Draw line on map
          mapRef.current?.inject(
            `if(window._measLine)map.removeLayer(window._measLine);` +
            `window._measLine=L.polyline([[${measureA.lat},${measureA.lng}],[${mapCenter.lat},${mapCenter.lng}]],` +
            `{color:'#FF4444',weight:2.5,dashArray:'6,4',opacity:0.9}).addTo(map);` +
            `L.popup({closeButton:true,autoClose:false}).setLatLng([(${measureA.lat}+${mapCenter.lat})/2,(${measureA.lng}+${mapCenter.lng})/2])` +
            `.setContent('<div style="text-align:center;font-size:13px"><b>${distNM.toFixed(2)} م.بحري</b><br/>${distKM.toFixed(1)} كم · ${Math.round(bear)}°</div>').openOn(map);`
          );
          setMeasureMode("off");
          setMeasureA(null);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        return true;
      }
      // Plain OK press → show action menu (تعيين وجهة / حفظ إحداثية / إلغاء)
      setOkMenuVisible(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      return true;
    }
    if (btn === "OK_LONG") {
      // Long press OK (~4s) = save coordinate directly at the current map center
      if (mapCenter) {
        openSaveModal(mapCenter);
      } else {
        Alert.alert("غير متاح", "لم يتم تحديد مركز الخريطة بعد.");
      }
      return true;
    }
  }, [isFocused, measureMode, measureA, mapCenter], 10);

  function cancelMeasure() {
    setMeasureMode("off");
    setMeasureA(null);
    mapRef.current?.inject(
      `if(window._measMarker)map.removeLayer(window._measMarker);` +
      `if(window._measLine)map.removeLayer(window._measLine);` +
      `map.closePopup();`
    );
  }

  const centerDistNM = (mapCenter && currentLocation)
    ? haversineNM(currentLocation.coords.latitude, currentLocation.coords.longitude, mapCenter.lat, mapCenter.lng)
    : null;
  const centerBearing = (mapCenter && currentLocation)
    ? bearing(currentLocation.coords.latitude, currentLocation.coords.longitude, mapCenter.lat, mapCenter.lng)
    : null;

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
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={[styles.noMapText, { color: colors.mutedForeground }]}>جارٍ تحميل الخريطة...</Text>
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

      {/* Heading badge */}
      <View style={[styles.headingBadge, { top: 8, backgroundColor: colors.card + "F2", borderColor: colors.border }]} pointerEvents="none">
        <Text style={[styles.headingDeg, { color: colors.text }]}>{Math.round(displayHeading)}°</Text>
        <Text style={[styles.headingCard, { color: colors.accent }]}>{headingToCardinal(displayHeading)}</Text>
      </View>

      <View style={styles.crosshairContainer} pointerEvents="none">
        <View style={[styles.crosshairV, { backgroundColor: colors.accent }]} />
        <View style={[styles.crosshairH, { backgroundColor: colors.accent }]} />
        <View style={[styles.crosshairDot, { backgroundColor: colors.accent }]} />
      </View>

      {centerDistNM != null && centerBearing != null && (
        <View style={[styles.centerInfoBadge, { backgroundColor: colors.card + "F0", borderColor: colors.border }]} pointerEvents="none">
          <Text style={[styles.centerInfoText, { color: colors.text }]}>
            {centerDistNM < 0.1 ? `${(centerDistNM * 1852).toFixed(0)} م` : `${centerDistNM.toFixed(2)} م.ب`}
            {"  "}<Text style={{ color: colors.accent }}>{Math.round(centerBearing)}°</Text>
          </Text>
        </View>
      )}

      {/* Measuring mode banner */}
      {measureMode === "needB" && (
        <View style={[styles.measureBanner, { backgroundColor: "#FF444488", borderColor: "#FF4444" }]}>
          <Text style={styles.measureText}>📏 حرّك الخريطة ثم اضغط OK لتحديد النقطة الثانية</Text>
          <TouchableOpacity onPress={cancelMeasure} style={styles.measureCancel}>
            <Text style={{ color: "#FFF", fontSize: 11 }}>إلغاء</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Right buttons: north arrow (zoom now handled by the device's physical +/- buttons) */}
      <View style={[styles.rightButtons, { top: 8 }]}>
        <View style={[styles.northArrowBtn, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ transform: [{ rotate: `-${displayHeading}deg` }], alignItems: "center" }}>
            <View style={[styles.arrowNorth, { borderBottomColor: "#E53935" }]} />
            <View style={[styles.arrowSouth, { borderTopColor: colors.mutedForeground }]} />
          </View>
          <Text style={[styles.northLabel, { color: "#E53935" }]}>N</Text>
        </View>
      </View>

      {/* Bottom buttons: measure + save + center */}
      <View style={[styles.bottomButtons, { bottom: 8 }]}>
        <TouchableOpacity
          style={[styles.saveBtn, {
            backgroundColor: measureMode !== "off" ? "#FF4444" : colors.card,
            borderColor: measureMode !== "off" ? "#FF4444" : colors.border,
            marginBottom: 6,
          }]}
          onPress={() => {
            if (measureMode !== "off") { cancelMeasure(); return; }
            if (mapCenter) {
              setMeasureA(mapCenter); setMeasureMode("needB");
              mapRef.current?.inject(
                `if(window._measMarker)map.removeLayer(window._measMarker);` +
                `window._measMarker=L.circleMarker([${mapCenter.lat},${mapCenter.lng}],` +
                `{radius:6,color:'#FF4444',fillColor:'#FF4444',fillOpacity:1}).addTo(map);`
              );
            }
          }}
          activeOpacity={0.8}
        >
          <Text style={{ fontSize: 16 }}>📏</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 6 }]}
          onPress={() => mapCenter && openSaveModal(mapCenter)}
          activeOpacity={0.8}
        >
          <Ionicons name="bookmark" size={18} color={colors.accent} />
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.centerBtn, { backgroundColor: colors.primary }]}
          onPress={handleCenterOnMe}
          activeOpacity={0.8}
        >
          <MaterialIcons name="my-location" size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* OK button menu */}
      <Modal visible={okMenuVisible} transparent animationType="fade" onRequestClose={() => setOkMenuVisible(false)}>
        <TouchableOpacity style={styles.popupBackdrop} activeOpacity={1} onPress={() => setOkMenuVisible(false)}>
          <View style={[styles.popupCard, { backgroundColor: colors.card, borderColor: colors.border }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.popupTitle, { color: colors.text }]}>مركز الخريطة</Text>
            {mapCenter && (
              <>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLatDM(mapCenter.lat)}</Text>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLonDM(mapCenter.lng)}</Text>
              </>
            )}
            <View style={[styles.popupBtns, { flexDirection: "column", gap: 8 }]}>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.primary }]}
                onPress={handleSetDestFromOk}
                activeOpacity={0.85}
              >
                <Ionicons name="navigate" size={16} color="#FFF" />
                <Text style={styles.popupBtnText}>تعيين وجهة</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.accent + "22", borderColor: colors.accent, borderWidth: 1 }]}
                onPress={() => { setOkMenuVisible(false); if (mapCenter) openSaveModal(mapCenter); }}
                activeOpacity={0.85}
              >
                <Ionicons name="bookmark" size={16} color={colors.accent} />
                <Text style={[styles.popupBtnText, { color: colors.accent }]}>حفظ إحداثية</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.popupBtn, { backgroundColor: colors.muted }]}
                onPress={() => setOkMenuVisible(false)}
                activeOpacity={0.85}
              >
                <Text style={[styles.popupBtnText, { color: colors.mutedForeground }]}>إلغاء</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Long-press modal */}
      <Modal visible={!!longPress} transparent animationType="fade" onRequestClose={() => setLongPress(null)}>
        <TouchableOpacity style={styles.popupBackdrop} activeOpacity={1} onPress={() => setLongPress(null)}>
          <View style={[styles.popupCard, { backgroundColor: colors.card, borderColor: colors.border }]} onStartShouldSetResponder={() => true}>
            <Text style={[styles.popupTitle, { color: colors.text }]}>نقطة محددة</Text>
            {longPress && (
              <>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLatDM(longPress.lat)}</Text>
                <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>{formatLonDM(longPress.lng)}</Text>
              </>
            )}
            <View style={styles.popupBtns}>
              <TouchableOpacity style={[styles.popupBtn, { backgroundColor: colors.primary }]} onPress={handleSetDestFromLongPress} activeOpacity={0.85}>
                <Ionicons name="navigate" size={16} color="#FFF" />
                <Text style={styles.popupBtnText}>تعيين كوجهة</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.popupBtn, { backgroundColor: colors.accent + "22", borderColor: colors.accent, borderWidth: 1 }]} onPress={() => longPress && openSaveModal(longPress)} activeOpacity={0.85}>
                <Ionicons name="bookmark" size={16} color={colors.accent} />
                <Text style={[styles.popupBtnText, { color: colors.accent }]}>حفظ الإحداثية</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Save waypoint sheet */}
      <Modal visible={savingActive} transparent animationType="slide" onRequestClose={() => setSavingActive(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setSavingActive(false)} />
          <View style={[styles.saveSheet, { backgroundColor: colors.card, paddingBottom: 16 }]} onStartShouldSetResponder={() => true}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.popupTitle, { color: colors.text }]}>حفظ إحداثية</Text>
            {pendingCoords && (
              <Text style={[styles.popupCoord, { color: colors.mutedForeground }]}>
                {formatLatDM(pendingCoords.lat)} · {formatLonDM(pendingCoords.lng)}
              </Text>
            )}
            <TextInput
              style={[styles.nameInput, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="اسم الإحداثية" placeholderTextColor={colors.mutedForeground}
              value={saveNameInput} onChangeText={setSaveNameInput}
              textAlign="right" autoFocus returnKeyType="done"
            />
            <Text style={[styles.iconLabel, { color: colors.mutedForeground }]}>رمز (اختياري)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScrollRow}>
              <TouchableOpacity style={[styles.iconCell, { borderColor: !selectedIcon ? colors.primary : colors.border, backgroundColor: !selectedIcon ? colors.primary + "22" : "transparent" }]} onPress={() => setSelectedIcon("")}>
                <Text style={{ fontSize: 18, color: colors.mutedForeground }}>—</Text>
              </TouchableOpacity>
              {WAYPOINT_ICONS.map((emoji) => (
                <TouchableOpacity key={emoji} style={[styles.iconCell, { borderColor: selectedIcon === emoji ? colors.primary : colors.border, backgroundColor: selectedIcon === emoji ? colors.primary + "22" : "transparent" }]} onPress={() => setSelectedIcon(emoji)}>
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.popupBtns}>
              <TouchableOpacity style={[styles.popupBtn, { backgroundColor: colors.muted, flex: 1 }]} onPress={() => setSavingActive(false)} activeOpacity={0.8}>
                <Text style={[styles.popupBtnText, { color: colors.mutedForeground }]}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.popupBtn, { backgroundColor: colors.primary, flex: 1 }]} onPress={handleSaveWaypoint} activeOpacity={0.85}>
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
  noMapCard: { padding: 20, borderRadius: 14, alignItems: "center", gap: 8, maxWidth: 220 },
  noMapText: { fontSize: 14, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" },
  loadingCard: { padding: 20, borderRadius: 14, alignItems: "center", gap: 10, minWidth: 160 },
  loadingText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  headingBadge: {
    position: "absolute", alignSelf: "center",
    flexDirection: "row", alignItems: "baseline", gap: 4,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1,
  },
  headingDeg: { fontSize: 16, fontFamily: "Inter_700Bold" },
  headingCard: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  crosshairContainer: { position: "absolute", top: "50%", left: "50%", alignItems: "center", justifyContent: "center" },
  crosshairV: { position: "absolute", width: 2, height: 20, opacity: 0.9 },
  crosshairH: { position: "absolute", height: 2, width: 20, opacity: 0.9 },
  crosshairDot: { position: "absolute", width: 5, height: 5, borderRadius: 3 },
  centerInfoBadge: {
    position: "absolute", alignSelf: "center", top: "50%", marginTop: 26,
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1,
  },
  centerInfoText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  measureBanner: {
    position: "absolute", bottom: 56, left: 8, right: 8,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1,
  },
  measureText: { color: "#FFF", fontSize: 10, flex: 1, fontFamily: "Inter_500Medium" },
  measureCancel: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: "rgba(255,255,255,0.2)", borderRadius: 6, marginLeft: 8 },
  rightButtons: { position: "absolute", right: 8, alignItems: "center" },
  mapBtn: { width: 38, height: 38, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, elevation: 4, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3 },
  northArrowBtn: { width: 38, height: 44, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, paddingVertical: 2, elevation: 4, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3 },
  arrowNorth: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 10, borderLeftColor: "transparent", borderRightColor: "transparent" },
  arrowSouth: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 10, borderLeftColor: "transparent", borderRightColor: "transparent" },
  northLabel: { fontSize: 8, fontFamily: "Inter_700Bold", marginTop: 1 },
  bottomButtons: { position: "absolute", right: 8, alignItems: "center" },
  saveBtn: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, elevation: 3 },
  centerBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", elevation: 5, shadowColor: "#1E90FF", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.5, shadowRadius: 5 },
  popupBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  popupCard: { width: 270, borderRadius: 16, borderWidth: 1, padding: 18, gap: 8, alignItems: "center", elevation: 10 },
  popupTitle: { fontSize: 15, fontFamily: "Inter_700Bold" },
  popupCoord: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },
  popupBtns: { flexDirection: "row", gap: 8, marginTop: 4, width: "100%" },
  popupBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 10, borderRadius: 10 },
  popupBtnText: { color: "#FFF", fontSize: 12, fontFamily: "Inter_600SemiBold" },
  saveSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 10, paddingHorizontal: 16, gap: 10 },
  sheetHandle: { width: 32, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 2 },
  nameInput: { borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, width: "100%" },
  iconLabel: { fontSize: 11, textAlign: "right" },
  iconScrollRow: { maxHeight: 54 },
  iconCell: { width: 44, height: 44, borderRadius: 8, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginRight: 5 },
});
