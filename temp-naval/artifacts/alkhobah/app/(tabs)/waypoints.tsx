import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { useDeviceButtons } from "@/context/DeviceContext";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Waypoint, useNavigation } from "@/context/NavigationContext";
import { useColors } from "@/hooks/useColors";
import {
  bearing, formatBearing, formatCoordDM, formatDistance,
  formatLatDM, formatLonDM, haversineNM, parseCompactDM, previewCompactDM,
} from "@/utils/geo";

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

type LatHemi = "N" | "S";
type LonHemi = "E" | "W";

const CARD_HEIGHT = 74;
const GPX_IMPORT_LIMIT = 1000;

function sanitizeName(raw: string, fallback: string): string {
  const decoded = raw
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .trim();
  if (!decoded || decoded.replace(/[#$&?!*]/g, "").trim() === "") return fallback;
  return decoded.slice(0, 60);
}

function parseGPX(content: string): { name: string; lat: number; lon: number }[] {
  const results: { name: string; lat: number; lon: number }[] = [];
  const re = /<wpt\b[^>]*\blat="([^"]+)"[^>]*\blon="([^"]+)"[^>]*>([\s\S]*?)<\/wpt>/gi;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = re.exec(content)) !== null && results.length < GPX_IMPORT_LIMIT) {
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (isNaN(lat) || isNaN(lon)) continue;
    const body = m[3];
    let raw = "";
    const cdataM = body.match(/<name[^>]*><!\[CDATA\[([\s\S]*?)\]\]><\/name>/i);
    const nameM = body.match(/<name[^>]*>([\s\S]*?)<\/name>/i);
    if (cdataM) raw = cdataM[1];
    else if (nameM) raw = nameM[1];
    const name = sanitizeName(raw, `WPT ${idx + 1}`);
    results.push({ name, lat, lon });
    idx++;
  }
  return results;
}

export default function WaypointsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    waypoints, removeWaypoint, addWaypoint, addWaypoints, updateWaypoint,
    setDestination, currentLocation, gotoMapWaypoint,
  } = useNavigation();

  const [addModal, setAddModal] = useState(false);
  const [actionWp, setActionWp] = useState<Waypoint | null>(null);
  const [editModal, setEditModal] = useState(false);
  const [editWp, setEditWp] = useState<Waypoint | null>(null);

  const [name, setName] = useState("");
  const [latDigits, setLatDigits] = useState("");
  const [lonDigits, setLonDigits] = useState("");
  const [latHemi, setLatHemi] = useState<LatHemi>("N");
  const [lonHemi, setLonHemi] = useState<LonHemi>("E");
  const [selectedIcon, setSelectedIcon] = useState("");

  const [editName, setEditName] = useState("");
  const [editIcon, setEditIcon] = useState("");

  const [measuringFrom, setMeasuringFrom] = useState<Waypoint | null>(null);
  const [measureResult, setMeasureResult] = useState<{ dist: number; brng: number; to: Waypoint } | null>(null);

  const [gpxImporting, setGpxImporting] = useState(false);

  // Search & select
  const [searchQuery, setSearchQuery] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // D-pad navigation
  const flatListRef = useRef<any>(null);
  const dpadIdxRef  = useRef(0);
  const [dpadIdx, setDpadIdx] = useState(0);

  const lat = currentLocation?.coords.latitude;
  const lon = currentLocation?.coords.longitude;

  const latPreview = previewCompactDM(latDigits, false, latHemi);
  const lonPreview = previewCompactDM(lonDigits, true, lonHemi);

  const sorted = useMemo(() => {
    if (lat == null || lon == null) return waypoints;
    return [...waypoints].sort((a, b) =>
      haversineNM(lat, lon, a.latitude, a.longitude) - haversineNM(lat, lon, b.latitude, b.longitude)
    );
  }, [waypoints, lat, lon]);

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return sorted;
    const q = searchQuery.trim().toLowerCase();
    return sorted.filter(w => w.name.toLowerCase().includes(q));
  }, [sorted, searchQuery]);

  // ── Reset state when leaving this screen ────────────────────────────────────
  useFocusEffect(
    useCallback(() => {
      return () => {
        // عند مغادرة شاشة الإحداثيات: تصفير أي نقطة محددة
        // حتى لا تؤثر على زر OK في شاشة الخريطة
        setActionWp(null);
        setMeasuringFrom(null);
        setMeasureResult(null);
        setSelectMode(false);
        setSelectedIds(new Set());
      };
    }, [])
  );

  // ── D-pad navigation through waypoint list ──────────────────────────────────
  useDeviceButtons((btn) => {
    if (filtered.length === 0) return;
    if (btn === "D_UP") {
      const next = Math.max(0, dpadIdxRef.current - 1);
      dpadIdxRef.current = next; setDpadIdx(next);
      flatListRef.current?.scrollToIndex({ index: next, animated: true, viewOffset: 4 });
      return true;
    }
    if (btn === "D_DOWN") {
      const next = Math.min(filtered.length - 1, dpadIdxRef.current + 1);
      dpadIdxRef.current = next; setDpadIdx(next);
      flatListRef.current?.scrollToIndex({ index: next, animated: true, viewOffset: 4 });
      return true;
    }
    if (btn === "OK") {
      const wp = filtered[dpadIdxRef.current];
      if (wp) setActionWp(wp);
      return true;
    }
  }, [filtered]);

  function openAddModal() {
    setName((waypoints.length + 1).toString());
    setLatDigits(""); setLonDigits("");
    setLatHemi("N"); setLonHemi("E");
    setSelectedIcon(""); setAddModal(true);
  }

  function handleAddWaypoint() {
    if (!name.trim()) { Alert.alert("خطأ", "يرجى إدخال اسم الإحداثية"); return; }
    const parsedLat = parseCompactDM(latDigits, false, latHemi);
    const parsedLon = parseCompactDM(lonDigits, true, lonHemi);
    if (parsedLat === null || parsedLat < -90 || parsedLat > 90) {
      Alert.alert("خطأ", "خط العرض غير صحيح\n7 أرقام — مثال: 1531986 → N15°31.986'"); return;
    }
    if (parsedLon === null || parsedLon < -180 || parsedLon > 180) {
      Alert.alert("خطأ", "خط الطول غير صحيح\n7-8 أرقام — مثال: 4244790 → E42°44.790'"); return;
    }
    addWaypoint({ name: name.trim(), latitude: parsedLat, longitude: parsedLon, icon: selectedIcon || undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setAddModal(false);
  }

  function handleAddCurrentLocation() {
    if (!currentLocation) { Alert.alert("خطأ", "لم يتم تحديد موقعك الحالي بعد"); return; }
    const la = currentLocation.coords.latitude;
    const lo = currentLocation.coords.longitude;
    setLatHemi(la >= 0 ? "N" : "S"); setLonHemi(lo >= 0 ? "E" : "W");
    const absLat = Math.abs(la);
    const latDeg = Math.floor(absLat); const latMin = (absLat - latDeg) * 60;
    const latMinInt = Math.floor(latMin); const latMinDec = Math.round((latMin - latMinInt) * 1000);
    setLatDigits(`${String(latDeg).padStart(2,"0")}${String(latMinInt).padStart(2,"0")}${String(latMinDec).padStart(3,"0")}`);
    const absLon = Math.abs(lo);
    const lonDeg = Math.floor(absLon); const lonMin = (absLon - lonDeg) * 60;
    const lonMinInt = Math.floor(lonMin); const lonMinDec = Math.round((lonMin - lonMinInt) * 1000);
    const lonDegStr = lonDeg >= 100 ? String(lonDeg) : String(lonDeg).padStart(2,"0");
    setLonDigits(`${lonDegStr}${String(lonMinInt).padStart(2,"0")}${String(lonMinDec).padStart(3,"0")}`);
  }

  function openEditModal(wp: Waypoint) {
    setEditWp(wp); setEditName(wp.name); setEditIcon(wp.icon ?? "");
    setActionWp(null); setEditModal(true);
  }

  function handleSaveEdit() {
    if (!editWp) return;
    if (!editName.trim()) { Alert.alert("خطأ", "يرجى إدخال اسم الإحداثية"); return; }
    updateWaypoint(editWp.id, { name: editName.trim(), icon: editIcon || undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditModal(false); setEditWp(null);
  }

  async function handleShare(wp: Waypoint) {
    setActionWp(null);
    const msg = `📍 ${wp.name}\n${formatCoordDM(wp.latitude, wp.longitude)}\nhttps://maps.google.com/?q=${wp.latitude},${wp.longitude}`;
    try { await Share.share({ message: msg, title: wp.name }); } catch {}
  }

  async function handleShareWhatsApp(wp: Waypoint) {
    setActionWp(null);
    const msg = `📍 *${wp.name}*\n${formatCoordDM(wp.latitude, wp.longitude)}\nhttps://maps.google.com/?q=${wp.latitude},${wp.longitude}`;
    const url = `whatsapp://send?text=${encodeURIComponent(msg)}`;
    const canOpen = await Linking.canOpenURL(url).catch(() => false);
    if (canOpen) await Linking.openURL(url).catch(() => Share.share({ message: msg }));
    else await Share.share({ message: msg });
  }

  async function handleImportGPX() {
    try {
      setGpxImporting(true);
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/gpx+xml", "text/xml", "application/xml", "*/*"],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) { setGpxImporting(false); return; }
      const uri = result.assets[0].uri;
      const content = await FileSystem.readAsStringAsync(uri);
      const parsed = parseGPX(content);
      setGpxImporting(false);
      if (parsed.length === 0) { Alert.alert("لا توجد إحداثيات", "لم يتم العثور على نقاط waypoints في الملف."); return; }
      const msg = parsed.length >= GPX_IMPORT_LIMIT
        ? `العثور على أكثر من ${GPX_IMPORT_LIMIT} إحداثية — سيتم استيراد أول ${GPX_IMPORT_LIMIT} منها.`
        : `تم العثور على ${parsed.length} إحداثية. هل تريد الاستيراد؟`;
      Alert.alert("استيراد GPX", msg, [
        { text: "إلغاء", style: "cancel" },
        {
          text: "استيراد",
          onPress: () => {
            addWaypoints(parsed.map(p => ({ name: p.name, latitude: p.lat, longitude: p.lon })));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert("تم الاستيراد ✅", `تم استيراد ${parsed.length} إحداثية بنجاح`);
          },
        },
      ]);
    } catch (e: any) {
      setGpxImporting(false);
      Alert.alert("خطأ في الاستيراد", e?.message ?? "تعذّر قراءة الملف");
    }
  }

  function toggleSelectMode() {
    setSelectMode(v => !v);
    setSelectedIds(new Set());
  }

  function toggleSelect(id: string) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setSelectedIds(new Set(filtered.map(w => w.id)));
  }

  function handleBulkDelete() {
    if (selectedIds.size === 0) return;
    Alert.alert("حذف المحدد", `هل تريد حذف ${selectedIds.size} إحداثية؟`, [
      { text: "إلغاء", style: "cancel" },
      {
        text: "حذف", style: "destructive",
        onPress: () => {
          selectedIds.forEach(id => removeWaypoint(id));
          setSelectedIds(new Set());
          setSelectMode(false);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
      },
    ]);
  }

  function handleMeasureTo(target: Waypoint) {
    if (!measuringFrom) return;
    const dist = haversineNM(measuringFrom.latitude, measuringFrom.longitude, target.latitude, target.longitude);
    const brng = bearing(measuringFrom.latitude, measuringFrom.longitude, target.latitude, target.longitude);
    setMeasureResult({ dist, brng, to: target });
  }

  function handleWpAction(wp: Waypoint, action: string) {
    if (action === "destination") {
      setActionWp(null); setDestination(wp);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      router.navigate("/(tabs)/destination");
    } else if (action === "map") {
      setActionWp(null);
      gotoMapWaypoint(wp.latitude, wp.longitude);
      router.navigate("/(tabs)");
    } else if (action === "edit") {
      openEditModal(wp);
    } else if (action === "measure") {
      setActionWp(null); setMeasuringFrom(wp); setMeasureResult(null);
    } else if (action === "share") {
      handleShare(wp);
    } else if (action === "whatsapp") {
      handleShareWhatsApp(wp);
    } else if (action === "delete") {
      setActionWp(null);
      Alert.alert("حذف الإحداثية", `هل تريد حذف "${wp.name}"؟`, [
        { text: "إلغاء", style: "cancel" },
        { text: "حذف", style: "destructive", onPress: () => { removeWaypoint(wp.id); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } },
      ]);
    }
  }

  const getItemLayout = useCallback((_: any, index: number) => ({
    length: CARD_HEIGHT + 10,
    offset: (CARD_HEIGHT + 10) * index,
    index,
  }), []);

  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);

  const actionOptions = [
    { label: "تعيين وجهة", icon: "navigate", action: "destination" },
    { label: "الذهاب إلى الخريطة", icon: "map", action: "map" },
    { label: "قياس المسافة من هنا", icon: "analytics-outline", action: "measure" },
    { label: "تعديل الاسم والرمز", icon: "pencil", action: "edit" },
    { label: "مشاركة (عام)", icon: "share-social", action: "share" },
    { label: "مشاركة عبر واتساب", icon: "logo-whatsapp", action: "whatsapp" },
    { label: "حذف الإحداثية", icon: "trash", action: "delete", danger: true },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: 10 }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: colors.text }]}>الإحداثيات</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[styles.headerBtn, { backgroundColor: selectMode ? colors.primary + "22" : colors.card, borderColor: selectMode ? colors.primary : colors.border }]}
              onPress={toggleSelectMode}
              activeOpacity={0.8}
            >
              <Ionicons name={selectMode ? "checkmark-done" : "checkbox-outline"} size={16} color={selectMode ? colors.primary : colors.mutedForeground} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.gpxBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={handleImportGPX}
              disabled={gpxImporting}
              activeOpacity={0.8}
            >
              {gpxImporting
                ? <ActivityIndicator size={14} color={colors.accent} />
                : <Ionicons name="download-outline" size={15} color={colors.accent} />}
              <Text style={[styles.gpxBtnText, { color: colors.accent }]}>GPX</Text>
            </TouchableOpacity>
          </View>
        </View>
        <Text style={[styles.count, { color: colors.mutedForeground }]}>{waypoints.length} إحداثية</Text>

        {/* Search Bar */}
        <View style={[styles.searchBar, { backgroundColor: colors.input, borderColor: colors.border }]}>
          <Ionicons name="search" size={16} color={colors.mutedForeground} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="بحث عن إحداثية..."
            placeholderTextColor={colors.mutedForeground}
            value={searchQuery}
            onChangeText={setSearchQuery}
            textAlign="right"
            returnKeyType="search"
          />
          {!!searchQuery && (
            <TouchableOpacity onPress={() => setSearchQuery("")} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        ref={flatListRef}
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 90, paddingHorizontal: 16 }]}
        removeClippedSubviews
        windowSize={10}
        maxToRenderPerBatch={20}
        initialNumToRender={20}
        updateCellsBatchingPeriod={50}
        getItemLayout={getItemLayout}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="location-outline" size={52} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {searchQuery ? "لا توجد نتائج" : "لا توجد إحداثيات"}
            </Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground + "80" }]}>
              {searchQuery ? "جرّب كلمة بحث مختلفة" : "اضغط + لإضافة أو استيراد GPX"}
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const d = lat != null && lon != null ? haversineNM(lat, lon, item.latitude, item.longitude) : null;
          const b = lat != null && lon != null ? bearing(lat, lon, item.latitude, item.longitude) : null;
          const isSelected = selectedIds.has(item.id);
          const isDpadFocus = index === dpadIdx;
          return (
            <TouchableOpacity
              style={[
                styles.wpCard,
                { backgroundColor: isSelected ? colors.primary + "18" : colors.card, borderColor: isSelected ? colors.primary : isDpadFocus ? colors.accent : colors.border },
                isDpadFocus && { borderWidth: 1.5 },
              ]}
              onPress={() => selectMode ? toggleSelect(item.id) : setActionWp(item)}
              onLongPress={() => { if (!selectMode) { setSelectMode(true); toggleSelect(item.id); } }}
              activeOpacity={0.75}
            >
              {selectMode && (
                <Ionicons name={isSelected ? "checkbox" : "square-outline"} size={22} color={isSelected ? colors.primary : colors.mutedForeground} />
              )}
              <View style={[styles.wpIconBox, { backgroundColor: colors.accent + "22" }]}>
                {item.icon ? <Text style={{ fontSize: 18 }}>{item.icon}</Text> : <Text style={[styles.wpNum, { color: colors.accent }]}>{index + 1}</Text>}
              </View>
              <View style={styles.wpInfo}>
                <Text style={[styles.wpName, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
                <Text style={[styles.wpCoords, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {formatLatDM(item.latitude)} · {formatLonDM(item.longitude)}
                </Text>
              </View>
              <View style={styles.wpRight}>
                {d != null && <Text style={[styles.wpDist, { color: colors.primary }]}>{d < 0.1 ? `${(d * 1852).toFixed(0)}م` : `${d.toFixed(2)}م.ب`}</Text>}
                {b != null && <Text style={[styles.wpBearing, { color: colors.mutedForeground }]}>{formatBearing(b)}</Text>}
              </View>
              {!selectMode && <Ionicons name="chevron-forward" size={15} color={colors.mutedForeground} />}
            </TouchableOpacity>
          );
        }}
      />

      {/* FAB */}
      {!selectMode && (
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary, bottom: insets.bottom + 74 }]}
          onPress={openAddModal}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={28} color="#FFF" />
        </TouchableOpacity>
      )}

      {/* Select Mode Toolbar */}
      {selectMode && (
        <View style={[styles.selectBar, { bottom: insets.bottom + 60, backgroundColor: colors.card, borderColor: colors.border }]}>
          <TouchableOpacity style={[styles.selectBarBtn, { borderColor: colors.border }]} onPress={selectAll} activeOpacity={0.8}>
            <Text style={[styles.selectBarBtnText, { color: colors.text }]}>تحديد الكل</Text>
          </TouchableOpacity>
          <Text style={[styles.selectCount, { color: colors.mutedForeground }]}>{selectedIds.size} محدد</Text>
          <TouchableOpacity
            style={[styles.selectBarBtn, { borderColor: colors.destructive, backgroundColor: selectedIds.size > 0 ? colors.destructive + "18" : "transparent" }]}
            onPress={handleBulkDelete}
            disabled={selectedIds.size === 0}
            activeOpacity={0.8}
          >
            <Ionicons name="trash" size={16} color={colors.destructive} />
            <Text style={[styles.selectBarBtnText, { color: colors.destructive }]}>حذف</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Action Sheet */}
      <Modal visible={!!actionWp} transparent animationType="slide" onRequestClose={() => setActionWp(null)}>
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setActionWp(null)}>
          <View style={[styles.actionSheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 8 }]}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <View style={styles.sheetTitleRow}>
              {actionWp?.icon && <Text style={{ fontSize: 22 }}>{actionWp.icon}</Text>}
              <Text style={[styles.sheetTitle, { color: colors.text }]}>{actionWp?.name}</Text>
            </View>
            {actionWp && (
              <Text style={[styles.sheetSub, { color: colors.mutedForeground }]}>
                {formatLatDM(actionWp.latitude)} · {formatLonDM(actionWp.longitude)}
              </Text>
            )}
            {actionOptions.map((opt) => (
              <TouchableOpacity
                key={opt.action}
                style={[styles.sheetOption, { borderTopColor: colors.border }]}
                onPress={() => actionWp && handleWpAction(actionWp, opt.action)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={opt.icon as any} size={20}
                  color={opt.danger ? colors.destructive : opt.action === "whatsapp" ? "#25D366" : opt.action === "measure" ? colors.accent : colors.text}
                />
                <Text style={[styles.sheetOptionText, { color: opt.danger ? colors.destructive : opt.action === "whatsapp" ? "#25D366" : opt.action === "measure" ? colors.accent : colors.text }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Measurement Modal */}
      <Modal visible={!!measuringFrom} transparent animationType="slide" onRequestClose={() => { setMeasuringFrom(null); setMeasureResult(null); }}>
        <View style={[styles.measureModal, { backgroundColor: colors.background }]}>
          <View style={[styles.measureHeader, { paddingTop: insets.top + 12, backgroundColor: colors.card, borderBottomColor: colors.border }]}>
            <TouchableOpacity onPress={() => { setMeasuringFrom(null); setMeasureResult(null); }}>
              <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
            <View style={{ flex: 1, alignItems: "center" }}>
              <Text style={[styles.measureTitle, { color: colors.text }]}>قياس المسافة</Text>
              <Text style={[styles.measureSub, { color: colors.accent }]} numberOfLines={1}>من: {measuringFrom?.name}</Text>
            </View>
            <View style={{ width: 24 }} />
          </View>

          {measureResult && (
            <View style={[styles.measureResult, { backgroundColor: colors.primary + "18", borderColor: colors.primary }]}>
              <Text style={[styles.measureResultTitle, { color: colors.text }]}>نتيجة القياس</Text>
              <View style={styles.measureResultRow}>
                <View style={styles.measureResultItem}>
                  <Text style={[styles.measureResultLabel, { color: colors.mutedForeground }]}>المسافة</Text>
                  <Text style={[styles.measureResultValue, { color: colors.primary }]}>{formatDistance(measureResult.dist)}</Text>
                </View>
                <View style={[styles.measureResultDiv, { backgroundColor: colors.border }]} />
                <View style={styles.measureResultItem}>
                  <Text style={[styles.measureResultLabel, { color: colors.mutedForeground }]}>الاتجاه</Text>
                  <Text style={[styles.measureResultValue, { color: colors.accent }]}>{Math.round(measureResult.brng)}°</Text>
                </View>
              </View>
              <Text style={[styles.measureResultTo, { color: colors.mutedForeground }]}>إلى: {measureResult.to.name}</Text>
            </View>
          )}

          <Text style={[styles.measureInstr, { color: colors.mutedForeground }]}>اختر الإحداثية الثانية:</Text>

          <FlatList
            data={waypoints.filter(w => w.id !== measuringFrom?.id)}
            keyExtractor={item => item.id}
            contentContainerStyle={{ padding: 16, gap: 8, paddingBottom: insets.bottom + 16 }}
            removeClippedSubviews windowSize={8} maxToRenderPerBatch={20} initialNumToRender={20}
            renderItem={({ item }) => {
              const isSelected = measureResult?.to.id === item.id;
              return (
                <TouchableOpacity
                  style={[styles.measureWpItem, { backgroundColor: colors.card, borderColor: isSelected ? colors.primary : colors.border }]}
                  onPress={() => handleMeasureTo(item)}
                  activeOpacity={0.75}
                >
                  <View style={[styles.wpIconBox, { backgroundColor: colors.accent + "22" }]}>
                    {item.icon ? <Text style={{ fontSize: 18 }}>{item.icon}</Text> : <Ionicons name="location" size={18} color={colors.accent} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.wpName, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
                    <Text style={[styles.wpCoords, { color: colors.mutedForeground }]} numberOfLines={1}>{formatLatDM(item.latitude)} · {formatLonDM(item.longitude)}</Text>
                  </View>
                  {isSelected && <Ionicons name="checkmark-circle" size={22} color={colors.primary} />}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>

      {/* Edit Modal */}
      <Modal visible={editModal} transparent animationType="slide" onRequestClose={() => setEditModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setEditModal(false)} />
          <View style={[styles.addSheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 16 }]} onStartShouldSetResponder={() => true}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>تعديل الإحداثية</Text>
            {editWp && <Text style={[styles.sheetSub, { color: colors.mutedForeground }]}>{formatLatDM(editWp.latitude)} · {formatLonDM(editWp.longitude)}</Text>}
            <TextInput
              style={[styles.input, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="اسم الإحداثية" placeholderTextColor={colors.mutedForeground}
              value={editName} onChangeText={setEditName} textAlign="right" autoFocus returnKeyType="done"
            />
            <Text style={[styles.iconLabel, { color: colors.mutedForeground }]}>رمز</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScrollRow}>
              <TouchableOpacity style={[styles.iconCell, { borderColor: !editIcon ? colors.primary : colors.border, backgroundColor: !editIcon ? colors.primary + "22" : "transparent" }]} onPress={() => setEditIcon("")}>
                <Text style={{ fontSize: 16, color: colors.mutedForeground }}>—</Text>
              </TouchableOpacity>
              {WAYPOINT_ICONS.map((emoji) => (
                <TouchableOpacity key={emoji} style={[styles.iconCell, { borderColor: editIcon === emoji ? colors.primary : colors.border, backgroundColor: editIcon === emoji ? colors.primary + "22" : "transparent" }]} onPress={() => setEditIcon(emoji)}>
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.addBtns}>
              <TouchableOpacity style={[styles.cancelBtn, { borderColor: colors.border }]} onPress={() => setEditModal(false)} activeOpacity={0.8}>
                <Text style={[styles.cancelText, { color: colors.mutedForeground }]}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: colors.primary }]} onPress={handleSaveEdit} activeOpacity={0.8}>
                <Text style={styles.confirmText}>حفظ التعديل</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Add Modal */}
      <Modal visible={addModal} transparent animationType="slide" onRequestClose={() => setAddModal(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setAddModal(false)} />
          <View style={[styles.addSheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 16 }]} onStartShouldSetResponder={() => true}>
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>إضافة إحداثية</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="اسم الإحداثية" placeholderTextColor={colors.mutedForeground}
              value={name} onChangeText={setName} textAlign="right" returnKeyType="next"
            />
            <View>
              <View style={styles.coordRow}>
                <TouchableOpacity style={[styles.hemiBtn, { backgroundColor: latHemi === "N" ? "#00897B" : "#C62828", borderColor: colors.border }]} onPress={() => setLatHemi(h => h === "N" ? "S" : "N")}>
                  <Text style={styles.hemiText}>{latHemi}</Text>
                </TouchableOpacity>
                <TextInput
                  style={[styles.coordInput, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
                  placeholder="خط العرض — مثال: 1531986" placeholderTextColor={colors.mutedForeground}
                  value={latDigits} onChangeText={t => setLatDigits(t.replace(/\D/g, "").slice(0, 7))}
                  keyboardType="number-pad" textAlign="left" returnKeyType="next" maxLength={7}
                />
              </View>
              {latPreview !== "" && <Text style={[styles.coordPreview, { color: colors.accent }]}>{latPreview}</Text>}
            </View>
            <View>
              <View style={styles.coordRow}>
                <TouchableOpacity style={[styles.hemiBtn, { backgroundColor: lonHemi === "E" ? "#1565C0" : "#6A1B9A", borderColor: colors.border }]} onPress={() => setLonHemi(h => h === "E" ? "W" : "E")}>
                  <Text style={styles.hemiText}>{lonHemi}</Text>
                </TouchableOpacity>
                <TextInput
                  style={[styles.coordInput, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
                  placeholder="خط الطول — مثال: 4244790" placeholderTextColor={colors.mutedForeground}
                  value={lonDigits} onChangeText={t => setLonDigits(t.replace(/\D/g, "").slice(0, 8))}
                  keyboardType="number-pad" textAlign="left" returnKeyType="done" maxLength={8}
                  onSubmitEditing={handleAddWaypoint}
                />
              </View>
              {lonPreview !== "" && <Text style={[styles.coordPreview, { color: colors.accent }]}>{lonPreview}</Text>}
            </View>
            <TouchableOpacity style={[styles.currentLocBtn, { borderColor: colors.border }]} onPress={handleAddCurrentLocation} activeOpacity={0.8}>
              <Ionicons name="locate" size={16} color={colors.accent} />
              <Text style={[styles.currentLocText, { color: colors.accent }]}>استخدم موقعي الحالي</Text>
            </TouchableOpacity>
            <Text style={[styles.iconLabel, { color: colors.mutedForeground }]}>رمز (اختياري)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScrollRow}>
              <TouchableOpacity style={[styles.iconCell, { borderColor: !selectedIcon ? colors.primary : colors.border, backgroundColor: !selectedIcon ? colors.primary + "22" : "transparent" }]} onPress={() => setSelectedIcon("")}>
                <Text style={{ fontSize: 16, color: colors.mutedForeground }}>—</Text>
              </TouchableOpacity>
              {WAYPOINT_ICONS.map((emoji) => (
                <TouchableOpacity key={emoji} style={[styles.iconCell, { borderColor: selectedIcon === emoji ? colors.primary : colors.border, backgroundColor: selectedIcon === emoji ? colors.primary + "22" : "transparent" }]} onPress={() => setSelectedIcon(emoji)}>
                  <Text style={{ fontSize: 22 }}>{emoji}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.addBtns}>
              <TouchableOpacity style={[styles.cancelBtn, { borderColor: colors.border }]} onPress={() => setAddModal(false)} activeOpacity={0.8}>
                <Text style={[styles.cancelText, { color: colors.mutedForeground }]}>إلغاء</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: colors.primary }]} onPress={handleAddWaypoint} activeOpacity={0.8}>
                <Text style={styles.confirmText}>إضافة</Text>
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
  header: { paddingHorizontal: 16, paddingBottom: 10, gap: 6 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 21, fontFamily: "Inter_700Bold" },
  headerActions: { flexDirection: "row", gap: 8, alignItems: "center" },
  headerBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  gpxBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  gpxBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  count: { fontSize: 12, textAlign: "center", fontFamily: "Inter_400Regular" },
  searchBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, gap: 8 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", padding: 0 },
  list: { gap: 10, paddingTop: 6 },
  emptyState: { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyText: { fontSize: 17, fontFamily: "Inter_500Medium" },
  emptySub: { fontSize: 13, textAlign: "center", maxWidth: 220 },
  wpCard: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 14, borderWidth: 1, gap: 10, height: CARD_HEIGHT },
  wpIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  wpNum: { fontSize: 14, fontFamily: "Inter_700Bold" },
  wpInfo: { flex: 1, minWidth: 0 },
  wpName: { fontSize: 14, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  wpCoords: { fontSize: 10, fontFamily: "Inter_400Regular", textAlign: "right", marginTop: 2 },
  wpRight: { alignItems: "flex-end", flexShrink: 0 },
  wpDist: { fontSize: 13, fontFamily: "Inter_700Bold" },
  wpBearing: { fontSize: 10, fontFamily: "Inter_400Regular" },
  fab: { position: "absolute", right: 20, width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center", shadowColor: "#1E90FF", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 8 },
  selectBar: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, borderWidth: 1, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8 },
  selectBarBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  selectBarBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  selectCount: { fontSize: 14, fontFamily: "Inter_700Bold" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  actionSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 14 },
  sheetTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold", textAlign: "center" },
  sheetSub: { fontSize: 12, textAlign: "center", marginBottom: 12, fontFamily: "Inter_400Regular" },
  sheetOption: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 15, borderTopWidth: StyleSheet.hairlineWidth },
  sheetOptionText: { fontSize: 16, fontFamily: "Inter_500Medium" },
  measureModal: { flex: 1 },
  measureHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingBottom: 14, borderBottomWidth: 1 },
  measureTitle: { fontSize: 17, fontFamily: "Inter_700Bold" },
  measureSub: { fontSize: 13, fontFamily: "Inter_500Medium", marginTop: 2 },
  measureResult: { margin: 16, borderRadius: 14, borderWidth: 1, padding: 16, gap: 8 },
  measureResultTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  measureResultRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  measureResultItem: { alignItems: "center", gap: 4, flex: 1 },
  measureResultDiv: { width: 1, height: 40 },
  measureResultLabel: { fontSize: 12, fontFamily: "Inter_400Regular" },
  measureResultValue: { fontSize: 22, fontFamily: "Inter_700Bold" },
  measureResultTo: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center" },
  measureInstr: { fontSize: 13, fontFamily: "Inter_500Medium", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  measureWpItem: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 12, borderWidth: 1, gap: 10 },
  addSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20, gap: 10 },
  input: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontFamily: "Inter_400Regular" },
  coordRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  hemiBtn: { width: 44, height: 48, borderRadius: 10, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  hemiText: { color: "#FFF", fontSize: 16, fontFamily: "Inter_700Bold" },
  coordInput: { flex: 1, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: "Inter_400Regular", letterSpacing: 1 },
  coordPreview: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginTop: 4, marginLeft: 52 },
  currentLocBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 10, borderRadius: 10, borderWidth: 1 },
  currentLocText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  iconLabel: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "right" },
  iconScrollRow: { maxHeight: 56 },
  iconCell: { width: 46, height: 46, borderRadius: 10, borderWidth: 1.5, alignItems: "center", justifyContent: "center", marginRight: 6 },
  addBtns: { flexDirection: "row", gap: 12, marginTop: 4 },
  cancelBtn: { flex: 1, padding: 14, borderRadius: 12, borderWidth: 1, alignItems: "center" },
  cancelText: { fontSize: 15, fontFamily: "Inter_500Medium" },
  confirmBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: "center" },
  confirmText: { color: "#FFF", fontSize: 15, fontFamily: "Inter_600SemiBold" },
});
