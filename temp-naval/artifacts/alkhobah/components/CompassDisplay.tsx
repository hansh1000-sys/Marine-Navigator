import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path, Polygon, Text as SvgText } from "react-native-svg";
import { useColors } from "@/hooks/useColors";

interface Props {
  deviceHeading: number;
  destinationBearing?: number | null;
  size?: number;
}

export default function CompassDisplay({ deviceHeading, destinationBearing, size = 240 }: Props) {
  const colors = useColors();
  const rotAnim = useRef(new Animated.Value(0)).current;
  const prevHeading = useRef(deviceHeading);

  useEffect(() => {
    let diff = deviceHeading - prevHeading.current;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    const next = (rotAnim as any)._value + diff;
    prevHeading.current = deviceHeading;
    Animated.timing(rotAnim, {
      toValue: next,
      duration: 120,
      useNativeDriver: true,
    }).start();
  }, [deviceHeading]);

  const r = size / 2;
  const arrowBearing = destinationBearing != null ? destinationBearing - deviceHeading : null;

  const cardinals = [
    { label: "ش", angle: 0 },
    { label: "ج", angle: 180 },
    { label: "غ", angle: 270 },
    { label: "ش.غ", angle: 315 },
  ];

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.compassOuter,
          { width: size, height: size, borderRadius: r },
          {
            transform: [
              {
                rotate: rotAnim.interpolate({
                  inputRange: [-360, 360],
                  outputRange: ["-360deg", "360deg"],
                }),
              },
            ],
          },
        ]}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle cx={r} cy={r} r={r - 2} fill={colors.surface} stroke={colors.border} strokeWidth={2} />
          <Circle cx={r} cy={r} r={r - 14} fill="none" stroke={colors.border} strokeWidth={1} opacity={0.4} />

          {Array.from({ length: 72 }).map((_, i) => {
            const a = (i * 5 * Math.PI) / 180;
            const isMajor = i % 9 === 0;
            const inner = isMajor ? r - 22 : r - 16;
            const x1 = r + (r - 6) * Math.sin(a);
            const y1 = r - (r - 6) * Math.cos(a);
            const x2 = r + inner * Math.sin(a);
            const y2 = r - inner * Math.cos(a);
            return (
              <Line
                key={i}
                x1={x1} y1={y1} x2={x2} y2={y2}
                stroke={colors.mutedForeground}
                strokeWidth={isMajor ? 1.5 : 0.7}
                opacity={isMajor ? 1 : 0.5}
              />
            );
          })}

          {[
            { label: "ش", angle: 0, color: "#FF4444" },
            { label: "ج", angle: 180, color: colors.mutedForeground },
            { label: "ش", angle: 90, color: colors.mutedForeground },
            { label: "غ", angle: 270, color: colors.mutedForeground },
          ].map(({ label, angle, color }) => {
            const a = (angle * Math.PI) / 180;
            const tx = r + (r - 34) * Math.sin(a);
            const ty = r - (r - 34) * Math.cos(a) + 5;
            return (
              <SvgText
                key={angle}
                x={tx} y={ty}
                textAnchor="middle"
                fill={color}
                fontSize={angle === 0 ? 14 : 11}
                fontWeight="bold"
              >
                {label}
              </SvgText>
            );
          })}

          <Polygon
            points={`${r},${r - 50} ${r - 8},${r} ${r},${r + 20} ${r + 8},${r}`}
            fill="#FF4444"
            opacity={0.95}
          />
          <Polygon
            points={`${r},${r + 50} ${r - 8},${r} ${r},${r - 20} ${r + 8},${r}`}
            fill={colors.mutedForeground}
            opacity={0.7}
          />
          <Circle cx={r} cy={r} r={8} fill={colors.surface} stroke={colors.border} strokeWidth={2} />

          {arrowBearing != null && (
            (() => {
              const ba = (arrowBearing * Math.PI) / 180;
              const ax = r + (r - 60) * Math.sin(ba);
              const ay = r - (r - 60) * Math.cos(ba);
              const tailX = r - 24 * Math.sin(ba);
              const tailY = r + 24 * Math.cos(ba);
              return (
                <>
                  <Line
                    x1={tailX} y1={tailY} x2={ax} y2={ay}
                    stroke={colors.accent}
                    strokeWidth={2.5}
                    strokeDasharray="6,4"
                  />
                  <Polygon
                    points={`${ax},${ay} ${ax - 7 * Math.cos(ba) - 7 * Math.sin(ba)},${ay + 7 * Math.sin(ba) - 7 * Math.cos(ba)} ${ax - 7 * Math.cos(ba) + 7 * Math.sin(ba)},${ay + 7 * Math.sin(ba) + 7 * Math.cos(ba)}`}
                    fill={colors.accent}
                  />
                </>
              );
            })()
          )}
        </Svg>
      </Animated.View>

      <View style={styles.northMark}>
        <View style={[styles.northDot, { backgroundColor: "#FF4444" }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  compassOuter: {
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
  },
  northMark: {
    position: "absolute",
    top: -6,
    alignItems: "center",
  },
  northDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
