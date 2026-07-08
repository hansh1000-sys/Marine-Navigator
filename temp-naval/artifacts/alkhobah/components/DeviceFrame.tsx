import React, { useEffect, useRef, useState } from "react";
import {
  Alert, BackHandler, ImageBackground, PanResponder, Platform, Pressable,
  ScrollView, StatusBar, StyleSheet, Text, TouchableOpacity, View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { usePathname, useRouter } from "expo-router";
import { DeviceButton, useDeviceButtons, useDeviceContext } from "@/context/DeviceContext";
import { useNavigation } from "@/context/NavigationContext";
import { useTheme } from "@/context/ThemeContext";
import {
  BTN_LABELS, BtnKey, CALIB_STEP, DEF_CALIB, DEF_SCREEN, useUIProps,
} from "@/context/UIPropsContext";
import { useVolumeButtons } from "@/hooks/useVolumeButtons";

const DEVICE_IMG = require("../assets/images/device-frame.jpg");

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

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={cs.stepRow}>
      <Text style={cs.stepLabel}>{label}</Text>
      <TouchableOpacity style={cs.stepBtn} onPress={onMinus}><Text style={cs.stepTxt}>−</Text></TouchableOpacity>
      <TouchableOpacity style={cs.stepBtn} onPress={onPlus}><Text style={cs.stepTxt}>+</Text></TouchableOpacity>
    </View>
  );
}

// ── Draggable button overlay (في وضع المعايرة) ────────────────────────────────
function DraggableBtn({
  btnKey, selBtn, setSelBtn, getBtnStyle, onDragEnd, onPress,
}: {
  btnKey: BtnKey;
  selBtn: BtnKey;
  setSelBtn: (k: BtnKey) => void;
  getBtnStyle: (k: BtnKey) => object;
  onDragEnd: (key: BtnKey, dx: number, dy: number) => void;
  onPress?: () => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const isDragging = useRef(false);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, gs) =>
        Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3,
      onPanResponderGrant: () => {
        isDragging.current = false;
        setSelBtn(btnKey);
      },
      onPanResponderMove: (_e, gs) => {
        if (Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3) {
          isDragging.current = true;
        }
      },
      onPanResponderRelease: (_e, gs) => {
        if (isDragging.current) {
          onDragEnd(btnKey, gs.dx / W, gs.dy / H);
        } else {
          onPress?.();
        }
        isDragging.current = false;
      },
    })
  ).current;

  return (
    <View
      style={[getBtnStyle(btnKey), { cursor: "grab" } as any]}
      {...panResponder.panHandlers}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
export default function DeviceFrame({ children }: { children: React.ReactNode }) {
  const { width: W, height: H } = useWindowDimensions();
  const insets   = useSafeAreaInsets();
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

  const {
    currentLocation, addWaypoint, waypoints,
  } = useNavigation();

  function goTab(idx: number) {
    router.navigate(TABS[idx].route as any);
  }

  // ── أزرار الصوت الفيزيائية ───────────────────────────────────────────────
  // Volume Up  → حفظ الموقع الحالي فوراً
  // Volume Down → التنقل للصفحة التالية
  useVolumeButtons({
    currentLocation,
    addWaypoint,
    waypointsCount: waypoints.length,
    onNavigate: () => goTab((activeTab + 1) % TABS.length),
  });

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

  // ── Computed screen rect ──────────────────────────────────────────────────
  const SL = W * (DEF_SCREEN.l + calib.screen.dl);
  const ST = H * (DEF_SCREEN.t + calib.screen.dt);
  const SW = W * (DEF_SCREEN.w + calib.screen.dw);
  const SH = H * (DEF_SCREEN.h + calib.screen.dh);
  const TAB_H = 26;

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

  // ── Drag handler: تحريك الزر بالسحب وتحديث موقعه ─────────────────────────
  function handleBtnDragEnd(key: BtnKey, dx: number, dy: number) {
    updateBtn(key, 0, dx);
    updateBtn(key, 1, dy);
  }

  // Safe bottom padding for the calibration panel
  const panelBottomPad = Math.max(insets.bottom, 16) + 8;

  return (
    <View style={s.root}>
      <StatusBar hidden />

      <ImageBackground source={DEVICE_IMG} style={s.imgBg} resizeMode="stretch">

        {/* ── App screen content ── */}
        <View style={[s.screen, { left: SL, top: ST, width: SW, height: SH }, calMode && s.screenDebug]}>
          <SafeAreaInsetsContext.Provider value={ZERO_INSETS}>
            <View style={s.content}>{children}</View>
          </SafeAreaInsetsContext.Provider>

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

        {/* ── Secret activator ── */}
        <Pressable
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          delayLongPress={3000}
          onLongPress={() => setCalMode(true)}
          style={s.brandLabel}
        >
          <Text style={s.brandLabelTxt}>الخوبة للملاحة</Text>
        </Pressable>

        {/* ══ Button overlays ══════════════════════════════════════════════════ */}

        {calMode ? (
          // وضع المعايرة: أزرار قابلة للسحب
          <>
            {(Object.keys(btnSizes) as BtnKey[]).map((key) => (
              <DraggableBtn
                key={key}
                btnKey={key}
                selBtn={selBtn}
                setSelBtn={setSelBtn}
                getBtnStyle={getBtnStyle}
                onDragEnd={handleBtnDragEnd}
                onPress={() => setSelBtn(key)}
              />
            ))}
          </>
        ) : (
          // وضع التشغيل الطبيعي
          <>
            <TouchableOpacity onPress={() => press("ZOOM_IN")} activeOpacity={0.4} style={getBtnStyle("ZOOM_IN")} />
            <TouchableOpacity onPress={() => press("ZOOM_OUT")} activeOpacity={0.4} style={getBtnStyle("ZOOM_OUT")} />
            <TouchableOpacity onPress={() => press("NAVIGATE")} activeOpacity={0.4} style={getBtnStyle("NAVIGATE")} />
            <Pressable onPressIn={() => pressStart("D_UP")}    onPressOut={() => pressEnd("D_UP")}    style={getBtnStyle("D_UP")} />
            <Pressable onPressIn={() => pressStart("D_DOWN")}  onPressOut={() => pressEnd("D_DOWN")}  style={getBtnStyle("D_DOWN")} />
            <Pressable onPressIn={() => pressStart("D_LEFT")}  onPressOut={() => pressEnd("D_LEFT")}  style={getBtnStyle("D_LEFT")} />
            <Pressable onPressIn={() => pressStart("D_RIGHT")} onPressOut={() => pressEnd("D_RIGHT")} style={getBtnStyle("D_RIGHT")} />
            <Pressable onPress={() => press("OK")} onLongPress={() => press("OK_LONG")} delayLongPress={4000} style={getBtnStyle("OK")} />
            <TouchableOpacity onPress={() => press("MENU")}  activeOpacity={0.4} style={getBtnStyle("MENU")} />
            <TouchableOpacity onPress={() => press("LIGHT")} activeOpacity={0.4} style={getBtnStyle("LIGHT")} />
          </>
        )}

      </ImageBackground>

      {/* ── لوحة المعايرة (شبه شفافة لرؤية حواف الإطار) ── */}
      {calMode && (
        <View style={[cs.panel, { paddingBottom: panelBottomPad }]}>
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
              {/* تلميح السحب */}
              <View style={cs.dragHint}>
                <Text style={cs.dragHintTxt}>👆 اسحب الزر المحدد (الأحمر) مباشرة على الشاشة لتحريكه</Text>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={cs.btnScroll}>
                {(Object.keys(BTN_LABELS) as BtnKey[]).map((k) => (
                  <TouchableOpacity key={k}
                    style={[cs.btnChip, selBtn === k && cs.btnChipOn]}
                    onPress={() => setSelBtn(k)}>
                    <Text style={cs.btnChipTxt}>{BTN_LABELS[k]}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* ضبط دقيق بعد السحب */}
              <View style={cs.controls}>
                <Stepper label="ضبط Y ↕" onMinus={() => updateBtn(selBtn, 1, -CALIB_STEP)} onPlus={() => updateBtn(selBtn, 1, CALIB_STEP)} />
                <Stepper label="ضبط X ↔" onMinus={() => updateBtn(selBtn, 0, -CALIB_STEP)} onPlus={() => updateBtn(selBtn, 0, CALIB_STEP)} />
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
  // شبه شفافة (0.5) لرؤية حواف الإطار الأبيض أثناء المعايرة
  panel:       { position: "absolute", bottom: 0, left: 0, right: 0, backgroundColor: "rgba(20, 20, 35, 0.82)", borderTopLeftRadius: 14, borderTopRightRadius: 14, padding: 10, paddingTop: 12, maxHeight: 300, zIndex: 9999, elevation: 20 },
  tabSwitch:   { flexDirection: "row", gap: 8, marginBottom: 8 },
  switchBtn:   { flex: 1, paddingVertical: 6, borderRadius: 8, backgroundColor: "rgba(42,42,74,0.85)", alignItems: "center" },
  switchOn:    { backgroundColor: "#FF4444" },
  switchTxt:   { color: "#FFF", fontSize: 12, fontWeight: "bold" },
  controls:    { gap: 6 },
  stepRow:     { flexDirection: "row", alignItems: "center", gap: 6 },
  stepLabel:   { color: "#DDD", fontSize: 11, width: 80 },
  stepBtn:     { width: 38, height: 32, backgroundColor: "rgba(42,42,74,0.9)", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  stepTxt:     { color: "#FFF", fontSize: 20, lineHeight: 26 },
  btnScroll:   { marginBottom: 6 },
  btnChip:     { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(42,42,74,0.9)", borderRadius: 8, marginRight: 6, alignItems: "center", justifyContent: "center" },
  btnChipOn:   { backgroundColor: "#FF4444" },
  btnChipTxt:  { color: "#FFF", fontSize: 11, fontWeight: "bold" },
  dragHint:    { backgroundColor: "rgba(0,212,170,0.15)", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, marginBottom: 6, borderWidth: 1, borderColor: "rgba(0,212,170,0.3)" },
  dragHintTxt: { color: "#00D4AA", fontSize: 10, textAlign: "center" },
  panelBtns:   { flexDirection: "row", gap: 8, marginTop: 10 },
  btnReset:    { flex: 1, paddingVertical: 10, backgroundColor: "rgba(42,42,74,0.9)", borderRadius: 8, alignItems: "center" },
  btnResetTxt: { color: "#AAA", fontSize: 12 },
  btnCancel:   { flex: 1, paddingVertical: 10, backgroundColor: "rgba(58,42,42,0.9)", borderRadius: 8, alignItems: "center" },
  btnCancelTxt:{ color: "#FF8888", fontSize: 12 },
  btnSave:     { flex: 1, paddingVertical: 10, backgroundColor: "#1A6A4A", borderRadius: 8, alignItems: "center" },
  btnSaveTxt:  { color: "#FFF", fontSize: 13, fontWeight: "bold" },
});
