import React, { useEffect, useRef, useState } from "react";
import {
  Alert, BackHandler, ImageBackground, Platform, Pressable,
  ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import { DeviceButton, useDeviceButtons, useDeviceContext } from "@/context/DeviceContext";
import { useTheme } from "@/context/ThemeContext";
import {
  BTN_LABELS, BtnKey, CALIB_STEP, DEF_CALIB, DEF_SCREEN, useUIProps,
} from "@/context/UIPropsContext";

const DEVICE_IMG = require("../assets/images/device-frame.jpg");

// ── Tab cycle: map → waypoints → destination → satellites → map ──────────────
const TABS = [
  { route: "/(tabs)",             label: "خريطة",    icon: "🗺️" },
  { route: "/(tabs)/waypoints",   label: "إحداثيات", icon: "📍" },
  { route: "/(tabs)/destination", label: "وجهة",     icon: "🧭" },
  { route: "/(tabs)/satellites",  label: "أقمار",    icon: "📡" },
];

function tabIdx(path: string) {
  if (path.includes("waypoints"))   return 1;
  if (path.includes("destination")) return 2;
  if (path.includes("satellites"))  return 3;
  return 0;
}

const ZERO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const AC = "#00D4AA";

// ── Tiny +/- stepper ─────────────────────────────────────────────────────────
function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={cs.stepRow}>
      <Text style={cs.stepLabel}>{label}</Text>
      <TouchableOpacity style={cs.stepBtn} onPress={onMinus}><Text style={cs.stepTxt}>−</Text></TouchableOpacity>
      <TouchableOpacity style={cs.stepBtn} onPress={onPlus}><Text style={cs.stepTxt}>+</Text></TouchableOpacity>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function DeviceFrame({ children }: { children: React.ReactNode }) {
  const { width: W, height: H } = useWindowDimensions();
  const router   = useRouter();
  const pathname = usePathname();
  const { isDark, setMode } = useTheme();
  const { press, pressStart, pressEnd } = useDeviceContext();
  const activeTab = tabIdx(pathname);

  const {
    calib, calMode, setCalMode, updateScreen, updateBtn, resetCalib, saveCalib,
  } = useUIProps();
  const [calTab, setCalTab] = useState<"screen" | "btns">("screen");
  const [selBtn, setSelBtn] = useState<BtnKey>("ZOOM_IN");
  const longRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function goTab(idx: number) {
    router.navigate(TABS[idx].route as any);
  }

  // ── Frame-level button handlers ───────────────────────────────────────────
  useDeviceButtons((btn: DeviceButton) => {
    if (btn === "NAVIGATE") {
      goTab((activeTab + 1) % TABS.length);
      return true;
    }
    if (btn === "LIGHT") {
      setMode(isDark ? "light" : "dark");
      return true;
    }
  }, [activeTab, isDark]);

  // ── Hardware back → exit dialog (or close calibration) ───────────────────
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (calMode) { setCalMode(false); return true; }
      Alert.alert(
        "الخروج من التطبيق",
        "هل تريد الخروج من التطبيق؟",
        [
          { text: "إلغاء", style: "cancel" },
          { text: "خروج", style: "destructive", onPress: () => BackHandler.exitApp() },
        ],
        { cancelable: true }
      );
      return true;
    });
    return () => sub.remove();
  }, [calMode]);

  // ── Long-press activator (3s) on the "الخوبة للملاحة" label ───────────────
  function handlePressIn() {
    longRef.current = setTimeout(() => setCalMode(true), 3000);
  }
  function handlePressOut() {
    if (longRef.current) { clearTimeout(longRef.current); longRef.current = null; }
  }

  async function handleSave() {
    await saveCalib();
    Alert.alert("✅ تم الحفظ", "تم حفظ إعدادات الشاشة والأزرار بشكل دائم.");
    setCalMode(false);
  }

  // ── Computed screen rect (ratios + calibration offsets) ───────────────────
  const SL = W * (DEF_SCREEN.l + calib.screen.dl);
  const ST = H * (DEF_SCREEN.t + calib.screen.dt);
  const SW = W * (DEF_SCREEN.w + calib.screen.dw);
  const SH = H * (DEF_SCREEN.h + calib.screen.dh);
  const TAB_H = 26;

  // Button sizes (fixed)
  const ZB = W * 0.115;
  const DB = W * 0.100;
  const OK_S = W * 0.110;
  const NB = W * 0.095;
  const noop = () => {};

  const btnSizes: Record<BtnKey, { w: number; h: number; r: number }> = {
    ZOOM_IN:  { w: ZB, h: ZB, r: ZB / 2 },
    ZOOM_OUT: { w: ZB, h: ZB, r: ZB / 2 },
    NAVIGATE: { w: NB, h: NB, r: NB / 2 },
    D_UP:     { w: DB, h: DB, r: DB * 0.3 },
    D_DOWN:   { w: DB, h: DB, r: DB * 0.3 },
    D_LEFT:   { w: DB, h: DB, r: DB * 0.3 },
    D_RIGHT:  { w: DB, h: DB, r: DB * 0.3 },
    OK:       { w: OK_S, h: OK_S, r: OK_S / 2 },
    MENU:     { w: W * 0.08, h: H * 0.14, r: 4 },
    LIGHT:    { w: W * 0.08, h: H * 0.14, r: 4 },
  };

  function getBtnStyle(key: BtnKey) {
    const [cx, cy] = calib.btns[key];
    const { w, h, r } = btnSizes[key];
    return {
      position: "absolute" as const,
      left: W * cx - w / 2,
      top:  H * cy - h / 2,
      width: w, height: h,
      borderRadius: r,
      ...(calMode ? {
        backgroundColor: key === selBtn ? "rgba(255,0,0,0.45)" : "rgba(255,200,0,0.3)",
        borderWidth: 1.5,
        borderColor: key === selBtn ? "#FF4444" : "#FFD700",
        zIndex: 9999,
      } : {}),
    };
  }

  return (
    <View style={s.root}>
      <StatusBar hidden />

      <ImageBackground source={DEVICE_IMG} style={s.imgBg} resizeMode="stretch">

        {/* ── App screen content ── */}
        <View style={[s.screen, { left: SL, top: ST, width: SW, height: SH }, calMode && s.screenDebug]}>
          <SafeAreaInsetsContext.Provider value={ZERO_INSETS}>
            <View style={s.content}>{children}</View>
          </SafeAreaInsetsContext.Provider>

          {/* Tab indicator */}
          <View style={[s.tabBar, { height: TAB_H }]}>
            {TABS.map((tab, i) => (
              <TouchableOpacity
                key={i}
                onPress={() => goTab(i)}
                activeOpacity={0.7}
                style={[s.tabItem, i === activeTab && s.tabActive]}
              >
                <Text style={s.tabIcon}>{tab.icon}</Text>
                <Text style={[s.tabLabel, i === activeTab && s.tabLabelOn]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* ── Secret activator: brand label, long-press 3s ── */}
        <Pressable
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          delayLongPress={3000}
          onLongPress={() => setCalMode(true)}
          style={s.brandLabel}
        >
          <Text style={s.brandLabelTxt}>الخوبة للملاحة</Text>
        </Pressable>

        {/* ══════════════════════════════════════════════════════════════════
            Invisible button overlays (positioned over image buttons)
            ══════════════════════════════════════════════════════════════════ */}

        {/* Zoom + */}
        <TouchableOpacity onPress={calMode ? () => setSelBtn("ZOOM_IN") : () => press("ZOOM_IN")}
          activeOpacity={calMode ? 0.6 : 0.4} style={getBtnStyle("ZOOM_IN")} />

        {/* Zoom - */}
        <TouchableOpacity onPress={calMode ? () => setSelBtn("ZOOM_OUT") : () => press("ZOOM_OUT")}
          activeOpacity={calMode ? 0.6 : 0.4} style={getBtnStyle("ZOOM_OUT")} />

        {/* تنقل (Navigate / cycle tabs) */}
        <TouchableOpacity onPress={calMode ? () => setSelBtn("NAVIGATE") : () => press("NAVIGATE")}
          activeOpacity={calMode ? 0.6 : 0.4} style={getBtnStyle("NAVIGATE")} />

        {/* D-pad ▲ */}
        <Pressable
          onPress={calMode ? () => setSelBtn("D_UP") : noop}
          onPressIn={calMode ? undefined : () => pressStart("D_UP")}
          onPressOut={calMode ? undefined : () => pressEnd("D_UP")}
          style={getBtnStyle("D_UP")}
        />

        {/* D-pad ▼ */}
        <Pressable
          onPress={calMode ? () => setSelBtn("D_DOWN") : noop}
          onPressIn={calMode ? undefined : () => pressStart("D_DOWN")}
          onPressOut={calMode ? undefined : () => pressEnd("D_DOWN")}
          style={getBtnStyle("D_DOWN")}
        />

        {/* D-pad ◀ */}
        <Pressable
          onPress={calMode ? () => setSelBtn("D_LEFT") : noop}
          onPressIn={calMode ? undefined : () => pressStart("D_LEFT")}
          onPressOut={calMode ? undefined : () => pressEnd("D_LEFT")}
          style={getBtnStyle("D_LEFT")}
        />

        {/* D-pad ▶ */}
        <Pressable
          onPress={calMode ? () => setSelBtn("D_RIGHT") : noop}
          onPressIn={calMode ? undefined : () => pressStart("D_RIGHT")}
          onPressOut={calMode ? undefined : () => pressEnd("D_RIGHT")}
          style={getBtnStyle("D_RIGHT")}
        />

        {/* D-pad OK (tap = short, hold ~4s = long) */}
        <Pressable
          onPress={calMode ? () => setSelBtn("OK") : () => press("OK")}
          onLongPress={calMode ? undefined : () => press("OK_LONG")}
          delayLongPress={4000}
          style={getBtnStyle("OK")}
        />

        {/* menu */}
        <TouchableOpacity onPress={calMode ? () => setSelBtn("MENU") : () => press("MENU")}
          activeOpacity={calMode ? 0.6 : 0.4} style={getBtnStyle("MENU")} />

        {/* light */}
        <TouchableOpacity onPress={calMode ? () => setSelBtn("LIGHT") : () => press("LIGHT")}
          activeOpacity={calMode ? 0.6 : 0.4} style={getBtnStyle("LIGHT")} />

      </ImageBackground>

      {/* ── Calibration panel (floats above everything) ── */}
      {calMode && (
        <View style={cs.panel}>
          <View style={cs.tabSwitch}>
            <TouchableOpacity style={[cs.switchBtn, calTab === "screen" && cs.switchOn]}
              onPress={() => setCalTab("screen")}>
              <Text style={cs.switchTxt}>📺 الشاشة</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[cs.switchBtn, calTab === "btns" && cs.switchOn]}
              onPress={() => setCalTab("btns")}>
              <Text style={cs.switchTxt}>🔘 الأزرار</Text>
            </TouchableOpacity>
          </View>

          {calTab === "screen" && (
            <View style={cs.controls}>
              <Stepper label="أعلى ↕"   onMinus={() => updateScreen("dt", -CALIB_STEP)} onPlus={() => updateScreen("dt", CALIB_STEP)} />
              <Stepper label="يسار ↔"   onMinus={() => updateScreen("dl", -CALIB_STEP)} onPlus={() => updateScreen("dl", CALIB_STEP)} />
              <Stepper label="عرض ↔"    onMinus={() => updateScreen("dw", -CALIB_STEP)} onPlus={() => updateScreen("dw", CALIB_STEP)} />
              <Stepper label="ارتفاع ↕" onMinus={() => updateScreen("dh", -CALIB_STEP)} onPlus={() => updateScreen("dh", CALIB_STEP)} />
            </View>
          )}

          {calTab === "btns" && (
            <View style={{ flex: 1 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={cs.btnScroll}>
                {(Object.keys(BTN_LABELS) as BtnKey[]).map((k) => (
                  <TouchableOpacity key={k}
                    style={[cs.btnChip, selBtn === k && cs.btnChipOn]}
                    onPress={() => setSelBtn(k)}>
                    <Text style={cs.btnChipTxt}>{BTN_LABELS[k]}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={cs.controls}>
                <Stepper label="أعلى ↕ (Y)" onMinus={() => updateBtn(selBtn, 1, -CALIB_STEP)} onPlus={() => updateBtn(selBtn, 1, CALIB_STEP)} />
                <Stepper label="يسار ↔ (X)" onMinus={() => updateBtn(selBtn, 0, -CALIB_STEP)} onPlus={() => updateBtn(selBtn, 0, CALIB_STEP)} />
              </View>
            </View>
          )}

          <View style={cs.panelBtns}>
            <TouchableOpacity style={cs.btnReset} onPress={resetCalib}>
              <Text style={cs.btnResetTxt}>↺ إعادة ضبط</Text>
            </TouchableOpacity>
            <TouchableOpacity style={cs.btnCancel} onPress={() => setCalMode(false)}>
              <Text style={cs.btnCancelTxt}>إغلاق</Text>
            </TouchableOpacity>
            <TouchableOpacity style={cs.btnSave} onPress={handleSave}>
              <Text style={cs.btnSaveTxt}>💾 حفظ الكل</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  root:      { flex: 1, backgroundColor: "#7A9090" },
  imgBg:     { flex: 1 },
  screen:    { position: "absolute", overflow: "hidden", borderRadius: 7, backgroundColor: "#0B1F3A" },
  screenDebug: { borderWidth: 2, borderColor: "#FF4444" },
  content:   { flex: 1, overflow: "hidden" },
  tabBar:    { flexDirection: "row", backgroundColor: "#060F20", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#1E3D5C" },
  tabItem:   { flex: 1, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 2 },
  tabActive: { borderTopWidth: 2, borderTopColor: AC, backgroundColor: "#0A1A30" },
  tabIcon:   { fontSize: 8 },
  tabLabel:  { color: "#4A6A8A", fontSize: 7.5 },
  tabLabelOn:{ color: AC },
  brandLabel:    { position: "absolute", bottom: "4%", alignSelf: "center", paddingHorizontal: 10, paddingVertical: 4 },
  brandLabelTxt: { color: "rgba(255,255,255,0.01)", fontSize: 8 },
});

const cs = StyleSheet.create({
  panel:       { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "#1A1A2E", borderTopLeftRadius: 14, borderTopRightRadius: 14, padding: 10, maxHeight: 260, zIndex: 9999, elevation: 20 },
  tabSwitch:   { flexDirection: "row", gap: 8, marginBottom: 8 },
  switchBtn:   { flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: "#2A2A4A", alignItems: "center" },
  switchOn:    { backgroundColor: "#FF4444" },
  switchTxt:   { color: "#FFF", fontSize: 12, fontWeight: "bold" },
  controls:    { gap: 6 },
  stepRow:     { flexDirection: "row", alignItems: "center", gap: 6 },
  stepLabel:   { color: "#CCC", fontSize: 11, width: 80 },
  stepBtn:     { width: 38, height: 32, backgroundColor: "#2A2A4A", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  stepTxt:     { color: "#FFF", fontSize: 20, lineHeight: 26 },
  btnScroll:   { marginBottom: 6 },
  btnChip:     { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#2A2A4A", borderRadius: 8, marginRight: 6, alignItems: "center", justifyContent: "center" },
  btnChipOn:   { backgroundColor: "#FF4444" },
  btnChipTxt:  { color: "#FFF", fontSize: 11, fontWeight: "bold" },
  panelBtns:   { flexDirection: "row", gap: 8, marginTop: 10 },
  btnReset:    { flex: 1, paddingVertical: 9, backgroundColor: "#2A2A4A", borderRadius: 8, alignItems: "center" },
  btnResetTxt: { color: "#AAA", fontSize: 12 },
  btnCancel:   { flex: 1, paddingVertical: 9, backgroundColor: "#3A2A2A", borderRadius: 8, alignItems: "center" },
  btnCancelTxt:{ color: "#FF8888", fontSize: 12 },
  btnSave:     { flex: 1, paddingVertical: 9, backgroundColor: "#1A6A4A", borderRadius: 8, alignItems: "center" },
  btnSaveTxt:  { color: "#FFF", fontSize: 12, fontWeight: "bold" },
});
