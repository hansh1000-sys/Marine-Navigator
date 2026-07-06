import { Magnetometer } from "expo-sensors";
import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { useNavigation } from "@/context/NavigationContext";

export function useCompass() {
  const { currentLocation, setCompassHeading } = useNavigation();
  const [heading, setHeading] = useState(0);
  const [hasMagnetometer, setHasMagnetometer] = useState(false);
  const subRef = useRef<any>(null);
  const smoothHeading = useRef(0);

  useEffect(() => {
    if (Platform.OS === "web") return;

    let active = true;

    Magnetometer.isAvailableAsync().then((available) => {
      if (!active) return;
      setHasMagnetometer(available);

      if (available) {
        Magnetometer.setUpdateInterval(100);
        subRef.current = Magnetometer.addListener((data) => {
          const { x, y } = data;
          let angle = Math.atan2(y, x) * (180 / Math.PI);
          if (angle < 0) angle += 360;
          angle = (360 - angle + 90) % 360;

          const diff = ((angle - smoothHeading.current + 540) % 360) - 180;
          smoothHeading.current = (smoothHeading.current + diff * 0.15 + 360) % 360;

          setHeading(smoothHeading.current);
          setCompassHeading(smoothHeading.current);
        });
      }
    });

    return () => {
      active = false;
      if (subRef.current) {
        subRef.current.remove();
        subRef.current = null;
      }
    };
  }, [setCompassHeading]);

  useEffect(() => {
    if (!hasMagnetometer && currentLocation?.coords.heading != null) {
      const gpsH = currentLocation.coords.heading;
      if (gpsH >= 0) {
        setHeading(gpsH);
        setCompassHeading(gpsH);
      }
    }
  }, [currentLocation, hasMagnetometer, setCompassHeading]);

  return { heading, hasMagnetometer };
}
