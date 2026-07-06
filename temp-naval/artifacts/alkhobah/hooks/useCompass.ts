import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useNavigation } from "@/context/NavigationContext";

export function useCompass(isFocused: boolean = true) {
  const { currentLocation, setCompassHeading } = useNavigation();
  const [heading, setHeading] = useState(0);
  const [hasMagnetometer, setHasMagnetometer] = useState(false);
  const subRef = useRef<{ remove: () => void } | null>(null);
  const smoothRef = useRef(0);
  const hasHeadingRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === "web" || !isFocused) return;

    let active = true;

    Location.watchHeadingAsync((data) => {
      if (!active) return;
      const raw = data.magHeading >= 0 ? data.magHeading : data.trueHeading;
      if (raw >= 0) {
        const diff = ((raw - smoothRef.current + 540) % 360) - 180;
        smoothRef.current = (smoothRef.current + diff * 0.25 + 360) % 360;
        const h = smoothRef.current;
        setHeading(h);
        setCompassHeading(h);
        setHasMagnetometer(true);
        hasHeadingRef.current = true;
      }
    })
      .then((sub) => {
        if (active) subRef.current = sub;
        else sub.remove();
      })
      .catch(() => {
        setHasMagnetometer(false);
      });

    return () => {
      active = false;
      subRef.current?.remove();
      subRef.current = null;
    };
  }, [isFocused, setCompassHeading]);

  useEffect(() => {
    if (!hasHeadingRef.current && currentLocation?.coords.heading != null) {
      const gpsH = currentLocation.coords.heading;
      if (gpsH >= 0) {
        setHeading(gpsH);
        setCompassHeading(gpsH);
      }
    }
  }, [currentLocation, setCompassHeading]);

  return { heading, hasMagnetometer };
}
