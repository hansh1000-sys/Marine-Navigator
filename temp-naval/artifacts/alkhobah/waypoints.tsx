import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Waypoint, useNavigation } from "@/context/NavigationContext";
import { useColors } from "@/hooks/useColors";
import { bearing, formatBearing, formatLatDM, formatLonDM, haversineNM } from "@/utils/geo";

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

export default function WaypointsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { waypoints, removeWaypoint, addWaypoint, setDestination, currentLocation } = useNavigation();

  const [addModal, setAddModal] = useState(false);
  const [actionWp, setActionWp] = useState<Waypoint | null>(null);
  const [name, setName] = useState("");
  const [latStr, setLatStr] = useState("");
  const [lonStr, setLonStr] = useState("");
  const [selectedIcon, setSelectedIcon] = useState("");

  const lat = currentLocation?.coords.latitude;
  const lon = currentLocation?.coords.longitude;

  const sorted = useMemo(() => {
    if (lat == null || lon == null) return waypoints;
    return [...waypoints].sort((a, b) =>
      haversineNM(lat, lon, a.latitude, a.longitude) - haversineNM(lat, lon, b.latitude, b.longitude)
    );
  }, [waypoints, lat, lon]);

  function openAddModal() {
    setName((waypoints.length + 1).toString());
    setLatStr("");
    setLonStr("");
    setSelectedIcon("");
    setAddModal(true);
  }

  function handleAddWaypoint() {
    const parsedLat = parseFloat(latStr.replace(",", "."));
    const parsedLon = parseFloat(lonStr.replace(",", "."));
    if (!name.trim()) { Alert.alert("خطأ", "يرجى إدخال اسم الإحداثية"); return; }
    if (isNaN(parsedLat) || parsedLat < -90 || parsedLat > 90) { Alert.alert("خطأ", "خط العرض غير صحيح (بين -90 و 90)"); return; }
    if (isNaN(parsedLon) || parsedLon < -180 || parsedLon > 180) { Alert.alert("خطأ", "خط الطول غير صحيح (بين -180 و 180)"); return; }
    addWaypoint({ name: name.trim(), latitude: parsedLat, longitude: parsedLon, icon: selectedIcon || undefined });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setAddModal(false);
  }

  function handleAddCurrentLocation() {
    if (!currentLocation) { Alert.alert("خطأ", "لم يتم تحديد موقعك الحالي بعد"); return; }
    setLatStr(currentLocation.coords.latitude.toFixed(6));
    setLonStr(currentLocation.coords.longitude.toFixed(6));
  }

  function handleWpAction(wp: Waypoint, action: string) {
    setActionWp(null);
    if (action === "destination") {
      setDestination(wp);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      router.navigate("/(tabs)/destination");
    } else if (action === "map") {
      router.navigate("/(tabs)");
    } else if (action === "delete") {
      Alert.alert("حذف الإحداثية", `هل تريد حذف "${wp.name}"؟`, [
        { text: "إلغاء", style: "cancel" },
        { text: "حذف", style: "destructive", onPress: () => { removeWaypoint(wp.id); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); } },
      ]);
    }
  }

  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: topPad + 12 }]}>
        <Text style={[styles.title, { color: colors.text }]}>الإحداثيات</Text>
        <Text style={[styles.count, { color: colors.mutedForeground }]}>{waypoints.length} إحداثية</Text>
      </View>

      <FlatList
        data={sorted}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 90, paddingHorizontal: 16 }]}
        scrollEnabled={!!sorted.length}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons name="location-outline" size={52} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>لا توجد إحداثيات</Text>
            <Text style={[styles.emptySub, { color: colors.mutedForeground + "80" }]}>اضغط على + لإضافة إحداثية يدوياً</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const d = lat != null && lon != null ? haversineNM(lat, lon, item.latitude, item.longitude) : null;
          const b = lat != null && lon != null ? bearing(lat, lon, item.latitude, item.longitude) : null;
          return (
            <TouchableOpacity
              style={[styles.wpCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              onPress={() => setActionWp(item)}
              activeOpacity={0.75}
            >
              <View style={[styles.wpIconBox, { backgroundColor: colors.accent + "22" }]}>
                {item.icon
                  ? <Text style={{ fontSize: 20 }}>{item.icon}</Text>
                  : <Text style={[styles.wpNum, { color: colors.accent }]}>{index + 1}</Text>
                }
              </View>
              <View style={styles.wpInfo}>
                <Text style={[styles.wpName, { color: colors.text }]}>{item.name}</Text>
                <Text style={[styles.wpCoords, { color: colors.mutedForeground }]}>
                  {formatLatDM(item.latitude)} · {formatLonDM(item.longitude)}
                </Text>
              </View>
              <View style={styles.wpRight}>
                {d != null && <Text style={[styles.wpDist, { color: colors.primary }]}>{d < 0.1 ? `${(d * 1852).toFixed(0)}م` : `${d.toFixed(2)}م.ب`}</Text>}
                {b != null && <Text style={[styles.wpBearing, { color: colors.mutedForeground }]}>{formatBearing(b)}</Text>}
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary, bottom: insets.bottom + 74 }]}
        onPress={openAddModal}
        activeOpacity={0.85}
      >
        <Ionicons name="add" size={28} color="#FFF" />
      </TouchableOpacity>

      {/* Action sheet */}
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
            {[
              { label: "تعيين وجهة", icon: "navigate", action: "destination" },
              { label: "الذهاب إلى الخريطة", icon: "map", action: "map" },
              { label: "حذف الإحداثية", icon: "trash", action: "delete", danger: true },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.action}
                style={[styles.sheetOption, { borderTopColor: colors.border }]}
                onPress={() => actionWp && handleWpAction(actionWp, opt.action)}
                activeOpacity={0.7}
              >
                <Ionicons name={opt.icon as any} size={20} color={opt.danger ? colors.destructive : colors.text} />
                <Text style={[styles.sheetOptionText, { color: opt.danger ? colors.destructive : colors.text }]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Add Modal with KeyboardAvoidingView */}
      <Modal visible={addModal} transparent animationType="slide" onRequestClose={() => setAddModal(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1, justifyContent: "flex-end" }}
        >
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setAddModal(false)} />
          <View
            style={[styles.addSheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + 16 }]}
            onStartShouldSetResponder={() => true}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>إضافة إحداثية</Text>

            <TextInput
              style={[styles.input, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="اسم الإحداثية"
              placeholderTextColor={colors.mutedForeground}
              value={name}
              onChangeText={setName}
              textAlign="right"
              returnKeyType="next"
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="خط العرض (مثال: 27.4123)"
              placeholderTextColor={colors.mutedForeground}
              value={latStr}
              onChangeText={setLatStr}
              keyboardType="decimal-pad"
              textAlign="right"
              returnKeyType="next"
            />
            <TextInput
              style={[styles.input, { backgroundColor: colors.input, color: colors.text, borderColor: colors.border }]}
              placeholder="خط الطول (مثال: 49.9456)"
              placeholderTextColor={colors.mutedForeground}
              value={lonStr}
              onChangeText={setLonStr}
              keyboardType="decimal-pad"
              textAlign="right"
              returnKeyType="done"
              onSubmitEditing={handleAddWaypoint}
            />

            <TouchableOpacity
              style={[styles.currentLocBtn, { borderColor: colors.border }]}
              onPress={handleAddCurrentLocation}
              activeOpacity={0.8}
            >
              <Ionicons name="locate" size={16} color={colors.accent} />
              <Text style={[styles.currentLocText, { color: colors.accent }]}>استخدم موقعي الحالي</Text>
            </TouchableOpacity>

            <Text style={[styles.iconLabel, { color: colors.mutedForeground }]}>رمز (اختياري)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.iconScrollRow}>
              <TouchableOpacity
                style={[styles.iconCell, { borderColor: !selectedIcon ? colors.primary : colors.border, backgroundColor: !selectedIcon ? colors.primary + "22" : "transparent" }]}
                onPress={() => setSelectedIcon("")}
              >
                <Text style={{ fontSize: 16, color: colors.mutedForeground }}>—</Text>
              </TouchableOpacity>
              {WAYPOINT_ICONS.map((emoji) => (
                <TouchableOpacity
                  key={emoji}
                  style={[styles.iconCell, { borderColor: selectedIcon === emoji ? colors.primary : colors.border, backgroundColor: selectedIcon === emoji ? colors.primary + "22" : "transparent" }]}
                  onPress={() => setSelectedIcon(emoji)}
                >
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
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center" },
  count: { fontSize: 13, textAlign: "center", fontFamily: "Inter_400Regular", marginTop: 2 },
  list: { gap: 10, paddingTop: 8 },
  emptyState: { alignItems: "center", paddingTop: 60, gap: 12 },
  emptyText: { fontSize: 17, fontFamily: "Inter_500Medium" },
  emptySub: { fontSize: 13, textAlign: "center", maxWidth: 220 },
  wpCard: { flexDirection: "row", alignItems: "center", padding: 12, borderRadius: 14, borderWidth: 1, gap: 10 },
  wpIconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  wpNum: { fontSize: 14, fontFamily: "Inter_700Bold" },
  wpInfo: { flex: 1 },
  wpName: { fontSize: 15, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  wpCoords: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "right", marginTop: 2 },
  wpRight: { alignItems: "flex-end" },
  wpDist: { fontSize: 14, fontFamily: "Inter_700Bold" },
  wpBearing: { fontSize: 11, fontFamily: "Inter_400Regular" },
  fab: {
    position: "absolute", right: 20, width: 56, height: 56, borderRadius: 28,
    alignItems: "center", justifyContent: "center",
    shadowColor: "#1E90FF", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.5, shadowRadius: 8, elevation: 8,
  },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  actionSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 14 },
  sheetTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 4 },
  sheetTitle: { fontSize: 18, fontFamily: "Inter_700Bold", textAlign: "center" },
  sheetSub: { fontSize: 12, textAlign: "center", marginBottom: 12, fontFamily: "Inter_400Regular" },
  sheetOption: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth },
  sheetOptionText: { fontSize: 16, fontFamily: "Inter_500Medium" },
  addSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20, gap: 10 },
  input: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14, fontFamily: "Inter_400Regular" },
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
