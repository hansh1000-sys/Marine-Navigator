import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import { AppState, AppStateStatus, Platform, ToastAndroid } from "react-native";
import { VolumeManager } from "react-native-volume-manager";
import { formatLatDM, formatLonDM } from "@/utils/geo";

interface Options {
  currentLocation: { coords: { latitude: number; longitude: number } } | null;
  addWaypoint: (wp: { name: string; latitude: number; longitude: number }) => void;
  waypointsCount: number;
  onNavigate: () => void;
}

/**
 * useVolumeButtons
 * ─────────────────
 * Volume Up   → حفظ الموقع الحالي فوراً كإحداثية جديدة (بدون فتح قوائم)
 * Volume Down → الانتقال للصفحة التالية تماماً كزر "تنقل"
 *
 * يمنع ظهور مؤشر الصوت الافتراضي للنظام.
 * يعمل على أندرويد فقط. يُنظَّف تلقائياً عند إغلاق التطبيق.
 */
export function useVolumeButtons({
  currentLocation,
  addWaypoint,
  waypointsCount,
  onNavigate,
}: Options) {
  // مراجع حديثة دائماً — تتجنب stale closures داخل المستمع
  const locationRef    = useRef(currentLocation);
  const addWpRef       = useRef(addWaypoint);
  const countRef       = useRef(waypointsCount);
  const navigateRef    = useRef(onNavigate);
  const prevVolRef     = useRef<number | null>(null);  // آخر مستوى صوت معروف
  const appStateRef    = useRef<AppStateStatus>(AppState.currentState);
  // حماية من التكرار السريع (debounce ~600ms)
  const lastFiredRef   = useRef<number>(0);

  useEffect(() => { locationRef.current  = currentLocation;  }, [currentLocation]);
  useEffect(() => { addWpRef.current     = addWaypoint;      }, [addWaypoint]);
  useEffect(() => { countRef.current     = waypointsCount;   }, [waypointsCount]);
  useEffect(() => { navigateRef.current  = onNavigate;       }, [onNavigate]);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    // ── 1. كتم واجهة الصوت الافتراضية ───────────────────────────────────────
    VolumeManager.showNativeVolumeUI({ enabled: false });

    // ── 2. قراءة مستوى الصوت الحالي كنقطة مرجعية ────────────────────────────
    VolumeManager.getVolume().then((result) => {
      prevVolRef.current = result.volume;
    }).catch(() => {});

    // ── 3. مراقبة AppState — عند العودة للمقدمة نُعيد كتم الواجهة ────────────
    const appStateSub = AppState.addEventListener("change", (state: AppStateStatus) => {
      appStateRef.current = state;
      if (state === "active") {
        VolumeManager.showNativeVolumeUI({ enabled: false });
      }
    });

    // ── 4. الاستماع لتغييرات الصوت وتحديد الاتجاه ───────────────────────────
    const volSub = VolumeManager.addVolumeListener((result) => {
      // تجاهل إذا التطبيق في الخلفية
      if (appStateRef.current !== "active") return;

      const now = Date.now();
      if (now - lastFiredRef.current < 600) return; // debounce

      const newVol = result.volume;
      const prevVol = prevVolRef.current;

      if (prevVol === null) {
        prevVolRef.current = newVol;
        return;
      }

      if (newVol > prevVol) {
        // ▲ رفع الصوت → حفظ الموقع الحالي
        lastFiredRef.current = now;
        prevVolRef.current = newVol;
        handleVolumeUp();
      } else if (newVol < prevVol) {
        // ▼ خفض الصوت → تنقل للصفحة التالية
        lastFiredRef.current = now;
        prevVolRef.current = newVol;
        handleVolumeDown();
      }
      // newVol === prevVol → لا شيء (أحياناً يُرسل حدث دون تغيير)
    });

    return () => {
      // إعادة تفعيل واجهة الصوت الطبيعية عند إغلاق التطبيق
      VolumeManager.showNativeVolumeUI({ enabled: true });
      volSub.remove();
      appStateSub.remove();
    };
  }, []); // مرة واحدة فقط — المراجع تتحدث دائماً

  function handleVolumeUp() {
    const loc = locationRef.current;
    if (!loc) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      ToastAndroid.show("⚠️ لم يتم تحديد الموقع بعد", ToastAndroid.SHORT);
      return;
    }
    const { latitude, longitude } = loc.coords;
    const name = `موقع ${countRef.current + 1}`;
    addWpRef.current({ name, latitude, longitude });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    ToastAndroid.show(
      `📍 تم حفظ: ${name}  ${formatLatDM(latitude)} · ${formatLonDM(longitude)}`,
      ToastAndroid.SHORT
    );
  }

  function handleVolumeDown() {
    navigateRef.current();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
}
