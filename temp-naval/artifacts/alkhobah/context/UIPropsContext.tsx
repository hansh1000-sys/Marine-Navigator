import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext, useContext, useEffect, useState,
} from "react";

const STORAGE_KEY = "device_calibration_v1";

export type BtnKey =
  | "ZOOM_IN" | "ZOOM_OUT" | "NAVIGATE"
  | "D_UP" | "D_DOWN" | "D_LEFT" | "D_RIGHT"
  | "OK" | "MENU" | "LIGHT";

export const BTN_LABELS: Record<BtnKey, string> = {
  ZOOM_IN: "كبّر", ZOOM_OUT: "صغّر", NAVIGATE: "تنقل",
  D_UP: "▲", D_DOWN: "▼", D_LEFT: "◀", D_RIGHT: "▶",
  OK: "OK", MENU: "Menu", LIGHT: "Light",
};

// Default screen rect (ratios of window W/H)
export const DEF_SCREEN = { l: 0.109, t: 0.375, w: 0.782, h: 0.455 };

// Default button centres [cx_ratio, cy_ratio]
export const DEF_BTNS: Record<BtnKey, [number, number]> = {
  ZOOM_IN:  [0.028 + 0.115 / 2, 0.065 + 0.115 / 2],
  ZOOM_OUT: [0.028 + 0.115 / 2, 0.162 + 0.115 / 2],
  NAVIGATE: [1 - 0.038 - 0.095 / 2, 0.062 + 0.095 / 2],
  D_UP:     [0.672, 0.155],
  D_DOWN:   [0.672, 0.298],
  D_LEFT:   [0.590, 0.226],
  D_RIGHT:  [0.754, 0.226],
  OK:       [0.618 + 0.110 / 2, 0.183 + 0.110 / 2],
  MENU:     [0.04, 0.48 + 0.14 / 2],
  LIGHT:    [0.96, 0.48 + 0.14 / 2],
};

export interface CalibData {
  screen: { dl: number; dt: number; dw: number; dh: number };
  btns: Record<BtnKey, [number, number]>;
}

export const DEF_CALIB: CalibData = {
  screen: { dl: 0, dt: 0, dw: 0, dh: 0 },
  btns: { ...DEF_BTNS },
};

export const CALIB_STEP = 0.004;

interface UIPropsCtx {
  calib: CalibData;
  calMode: boolean;
  setCalMode: (v: boolean) => void;
  loaded: boolean;
  updateScreen: (key: keyof CalibData["screen"], delta: number) => void;
  updateBtn: (key: BtnKey, axis: 0 | 1, delta: number) => void;
  resetCalib: () => void;
  saveCalib: () => Promise<void>;
}

const Ctx = createContext<UIPropsCtx | null>(null);

export function UIPropsProvider({ children }: { children: React.ReactNode }) {
  const [calib, setCalib] = useState<CalibData>(DEF_CALIB);
  const [calMode, setCalMode] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            setCalib({
              screen: { ...DEF_CALIB.screen, ...parsed.screen },
              btns: { ...DEF_CALIB.btns, ...parsed.btns },
            });
          } catch {}
        }
      })
      .finally(() => setLoaded(true));
  }, []);

  function updateScreen(key: keyof CalibData["screen"], delta: number) {
    setCalib((prev) => ({ ...prev, screen: { ...prev.screen, [key]: prev.screen[key] + delta } }));
  }

  function updateBtn(key: BtnKey, axis: 0 | 1, delta: number) {
    setCalib((prev) => {
      const pos = [...prev.btns[key]] as [number, number];
      pos[axis] = pos[axis] + delta;
      return { ...prev, btns: { ...prev.btns, [key]: pos } };
    });
  }

  function resetCalib() {
    setCalib(DEF_CALIB);
  }

  async function saveCalib() {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(calib));
  }

  return (
    <Ctx.Provider value={{ calib, calMode, setCalMode, loaded, updateScreen, updateBtn, resetCalib, saveCalib }}>
      {children}
    </Ctx.Provider>
  );
}

export function useUIProps() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useUIProps: missing UIPropsProvider");
  return ctx;
}
