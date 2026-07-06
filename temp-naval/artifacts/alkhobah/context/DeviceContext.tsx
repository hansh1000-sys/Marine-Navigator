import React, {
  createContext, useContext, useEffect, useRef,
} from "react";

export type DeviceButton =
  | "NAVIGATE" | "ZOOM_IN" | "ZOOM_OUT"
  | "D_UP" | "D_DOWN" | "D_LEFT" | "D_RIGHT"
  | "OK" | "OK_LONG"
  | "MENU" | "LIGHT";

type BtnFn = (btn: DeviceButton) => boolean | void;

interface Ctx {
  press:      (btn: DeviceButton) => void;
  pressStart: (btn: DeviceButton) => void;
  pressEnd:   (btn: DeviceButton) => void;
  subscribe:      (fn: BtnFn, pri: number) => () => void;
  subscribeStart: (fn: BtnFn, pri: number) => () => void;
  subscribeEnd:   (fn: BtnFn, pri: number) => () => void;
}

const DeviceContext = createContext<Ctx | null>(null);

// ── Provider ──────────────────────────────────────────────────────────────────
export function DeviceProvider({ children }: { children: React.ReactNode }) {
  const taps   = useRef<{ fn: BtnFn; pri: number }[]>([]);
  const starts = useRef<{ fn: BtnFn; pri: number }[]>([]);
  const ends   = useRef<{ fn: BtnFn; pri: number }[]>([]);

  function fire(list: typeof taps, btn: DeviceButton) {
    const sorted = [...list.current].sort((a, b) => b.pri - a.pri);
    for (const { fn } of sorted) { if (fn(btn) === true) break; }
  }

  const ctx: Ctx = {
    press:      (b) => fire(taps,   b),
    pressStart: (b) => fire(starts, b),
    pressEnd:   (b) => fire(ends,   b),
    subscribe: (fn, pri) => {
      const entry = { fn, pri };
      taps.current.push(entry);
      return () => { taps.current = taps.current.filter((e) => e !== entry); };
    },
    subscribeStart: (fn, pri) => {
      const entry = { fn, pri };
      starts.current.push(entry);
      return () => { starts.current = starts.current.filter((e) => e !== entry); };
    },
    subscribeEnd: (fn, pri) => {
      const entry = { fn, pri };
      ends.current.push(entry);
      return () => { ends.current = ends.current.filter((e) => e !== entry); };
    },
  };

  return <DeviceContext.Provider value={ctx}>{children}</DeviceContext.Provider>;
}

// ── Hooks ─────────────────────────────────────────────────────────────────────
export function useDeviceContext() {
  const ctx = useContext(DeviceContext);
  if (!ctx) throw new Error("useDeviceContext: missing DeviceProvider");
  return ctx;
}

/** Subscribe to instant button taps. Higher priority runs first. */
export function useDeviceButtons(fn: BtnFn, deps: React.DependencyList, priority = 0) {
  const ctx = useDeviceContext();
  useEffect(() => ctx.subscribe(fn, priority), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Subscribe to button press-start (held down). */
export function useDevicePressStart(fn: BtnFn, deps: React.DependencyList) {
  const ctx = useDeviceContext();
  useEffect(() => ctx.subscribeStart(fn, 0), deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Subscribe to button press-end (released). */
export function useDevicePressEnd(fn: BtnFn, deps: React.DependencyList) {
  const ctx = useDeviceContext();
  useEffect(() => ctx.subscribeEnd(fn, 0), deps); // eslint-disable-line react-hooks/exhaustive-deps
}
