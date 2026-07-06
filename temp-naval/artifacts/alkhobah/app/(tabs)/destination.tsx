import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated, ScrollView, StyleSheet, Text,
  TouchableOpacity, View, useWindowDimensions,
} from "react-native";
import Svg, {
  Circle, Defs, Line, Polygon, RadialGradient,
  Stop, Text as SvgText,
} from "react-native-svg";
import { useNavigation } from "@/context/NavigationContext";
import { useColors } from "@/hooks/useColors";
import { useCompass } from "@/hooks/useCompass";
import { bearing, formatBearing, formatETA, haversineNM } from "@/utils/geo";

export default function DestinationScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width: W } = useWindowDimensions();
  const { destination, currentLocation, setDestination } = useNavigation();
  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      return () => setIsFocused(false);
    }, [])
  );
  const { heading, hasMagnetometer } = useCompass(isFocused);

  const lat = currentLocation?.coords.latitude;
  const lon = currentLocation?.coords.longitude;
  const speed = currentLocation?.coords.speed ?? 0;
  const speedNM = speed * 1.94384;

  let distanceNM: number | null = null;
  let destBearing: number | null = null;
  let eta = "--:--";

  if (destination && lat != null && lon != null) {
    distanceNM = haversineNM(lat, lon, destination.latitude, destination.longitude);
    destBearing = bearing(lat, lon, destination.latitude, destination.longitude);
    eta = formatETA(distanceNM, speedNM);
  }

  function handleClearDestination() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDestination(null);
  }

  if (!destination) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: colors.background }]}
        contentContainerStyle={styles.noDestContent}
      >
        <View style={[styles.noDestCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="navigate-outline" size={36} color={colors.mutedForeground} />
          <Text style={[styles.noDestText, { color: colors.mutedForeground }]}>لم يتم تحديد وجهة</Text>
          <Text style={[styles.noDestSub, { color: colors.mutedForeground + "80" }]}>
            اختر إحداثية من صفحة الإحداثيات وعيّنها كوجهة
          </Text>
          <TouchableOpacity
            style={[styles.goBtn, { backgroundColor: colors.primary }]}
            onPress={() => router.navigate("/(tabs)/waypoints")}
            activeOpacity={0.8}
          >
            <Text style={styles.goBtnText}>اختر وجهة</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  // Compass size responsive to screen width (smaller for device-frame mode)
  const COMPASS_SIZE = Math.min(Math.round(W * 0.58), 210);

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Destination name bar */}
      <View style={[styles.destBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Ionicons name="location" size={14} color={colors.accent} />
        <Text style={[styles.destName, { color: colors.text }]} numberOfLines={1}>
          {destination.name}
        </Text>
        <TouchableOpacity onPress={handleClearDestination} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {/* Data grid — 2×2 */}
      <View style={styles.dataGrid}>
        <DataBox label="السرعة"    value={speedNM.toFixed(1)}                            unit="م.ب/س"  colors={colors} />
        <DataBox label="المسافة"   value={distanceNM != null ? distanceNM.toFixed(2) : "--"} unit="م.بحري" colors={colors} />
        <DataBox label="الاتجاه"   value={destBearing != null ? formatBearing(destBearing) : "--"}      unit="°"      colors={colors} />
        <DataBox label="الوقت"     value={eta}                                            unit="س:د"   colors={colors} />
      </View>

      {/* Compass */}
      <View style={styles.compassContainer}>
        <BigCompass
          deviceHeading={heading}
          destinationBearing={destBearing}
          colors={colors}
          hasMagnetometer={hasMagnetometer}
          size={COMPASS_SIZE}
        />
      </View>
    </ScrollView>
  );
}

// ── DataBox ──────────────────────────────────────────────────────────────────
function DataBox({ label, value, unit, colors }: { label: string; value: string; unit: string; colors: any }) {
  return (
    <View style={[styles.dataBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.dataLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.dataValue, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={[styles.dataUnit, { color: colors.accent }]}>{unit}</Text>
    </View>
  );
}

// ── BigCompass ────────────────────────────────────────────────────────────────
function BigCompass({
  deviceHeading, destinationBearing, colors, hasMagnetometer, size,
}: {
  deviceHeading: number; destinationBearing: number | null;
  colors: any; hasMagnetometer: boolean; size: number;
}) {
  const rotAnim = useRef(new Animated.Value(0)).current;
  const prevHeading = useRef(deviceHeading);

  useEffect(() => {
    let diff = deviceHeading - prevHeading.current;
    if (diff > 180)  diff -= 360;
    if (diff < -180) diff += 360;
    const next = (rotAnim as any)._value + diff;
    prevHeading.current = deviceHeading;
    Animated.timing(rotAnim, { toValue: next, duration: 120, useNativeDriver: true }).start();
  }, [deviceHeading]);

  const r = size / 2;
  const innerR = r - 10;

  const arrowAngleDeg = destinationBearing != null
    ? ((destinationBearing - deviceHeading) % 360 + 360) % 360
    : null;

  const cardinalLabels = [
    { label: "ش", angle: 0,   color: "#FF3B3B" },
    { label: "ق", angle: 90,  color: colors.mutedForeground },
    { label: "ج", angle: 180, color: colors.mutedForeground },
    { label: "غ", angle: 270, color: colors.mutedForeground },
  ];

  return (
    <View style={styles.bigCompassWrapper}>
      <View style={[styles.northIndicator, { borderBottomColor: "#FF3B3B" }]} />
      <View style={[styles.compassRing, { width: size, height: size }]}>
        <Animated.View
          style={{
            transform: [{
              rotate: rotAnim.interpolate({ inputRange: [-3600, 3600], outputRange: ["-3600deg", "3600deg"] }),
            }],
          }}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            <Defs>
              <RadialGradient id="rg" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={colors.surface} stopOpacity="1" />
                <Stop offset="100%" stopColor={colors.background} stopOpacity="1" />
              </RadialGradient>
            </Defs>
            <Circle cx={r} cy={r} r={r-1} fill="url(#rg)" stroke={colors.border} strokeWidth={2} />

            {Array.from({ length: 72 }).map((_, i) => {
              const angle = i * 5;
              const rad = (angle * Math.PI) / 180;
              const isQ = i % 18 === 0;
              const isM = i % 9 === 0;
              const outerR2 = r - 3;
              const innerR2 = isQ ? r-20 : isM ? r-15 : r-10;
              return (
                <Line key={i}
                  x1={r + outerR2 * Math.sin(rad)} y1={r - outerR2 * Math.cos(rad)}
                  x2={r + innerR2 * Math.sin(rad)} y2={r - innerR2 * Math.cos(rad)}
                  stroke={isQ ? colors.text : colors.mutedForeground}
                  strokeWidth={isQ ? 2 : isM ? 1 : 0.5}
                  opacity={isQ ? 1 : isM ? 0.7 : 0.4}
                />
              );
            })}

            {cardinalLabels.map(({ label, angle, color }) => {
              const rad = (angle * Math.PI) / 180;
              return (
                <SvgText key={angle}
                  x={r + (r-28) * Math.sin(rad)}
                  y={r - (r-28) * Math.cos(rad) + 5}
                  textAnchor="middle"
                  fill={color} fontSize={12} fontWeight="bold"
                >
                  {label}
                </SvgText>
              );
            })}

            <Circle cx={r} cy={r} r={innerR-20} fill={colors.background + "CC"} />
          </Svg>
        </Animated.View>

        <View style={[styles.compassCenter, { width: size, height: size }]}>
          {arrowAngleDeg != null ? (
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
              {(() => {
                const ba = (arrowAngleDeg * Math.PI) / 180;
                const tipR  = innerR - 22;
                const tipX  = r + tipR * Math.sin(ba);
                const tipY  = r - tipR * Math.cos(ba);
                const baseR = tipR - 42;
                const bCX   = r + baseR * Math.sin(ba);
                const bCY   = r - baseR * Math.cos(ba);
                const hw    = 15;
                return (
                  <Polygon
                    points={`${tipX},${tipY} ${bCX + hw*Math.cos(ba)},${bCY + hw*Math.sin(ba)} ${bCX - hw*Math.cos(ba)},${bCY - hw*Math.sin(ba)}`}
                    fill={colors.accent} stroke={colors.background} strokeWidth={2} strokeLinejoin="round" opacity={0.97}
                  />
                );
              })()}
              <Circle cx={r} cy={r} r={8} fill={colors.card} stroke={colors.border} strokeWidth={2} />
            </Svg>
          ) : (
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={StyleSheet.absoluteFill}>
              <Circle cx={r} cy={r} r={8} fill={colors.mutedForeground} opacity={0.4} />
            </Svg>
          )}

          <View style={styles.headingDisplay}>
            <Text style={[styles.headingDeg, { color: colors.text }]}>{Math.round(deviceHeading)}°</Text>
            <Text style={[styles.headingSource, { color: colors.mutedForeground }]}>
              {hasMagnetometer ? "بوصلة" : "GPS"}
            </Text>
            {destinationBearing != null && (
              <Text style={[styles.destBearingText, { color: colors.accent }]}>
                ↑ {Math.round(destinationBearing)}°
              </Text>
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  noDestContent: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  scrollContent: { flexGrow: 1, paddingBottom: 8 },
  noDestCard: { borderRadius: 14, borderWidth: 1, padding: 24, alignItems: "center", gap: 10, maxWidth: 280 },
  noDestText: { fontSize: 15, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  noDestSub: { fontSize: 12, textAlign: "center", lineHeight: 18, maxWidth: 220 },
  goBtn: { paddingHorizontal: 22, paddingVertical: 10, borderRadius: 8, marginTop: 6 },
  goBtnText: { color: "#FFF", fontFamily: "Inter_600SemiBold", fontSize: 14 },
  destBar: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginHorizontal: 8, marginTop: 6, marginBottom: 4,
    paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, borderWidth: 1,
  },
  destName: { flex: 1, fontSize: 13, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  dataGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, gap: 6 },
  dataBox: { width: "47.5%", borderRadius: 10, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 8, alignItems: "center", gap: 1 },
  dataLabel: { fontSize: 9, fontFamily: "Inter_400Regular", textAlign: "center" },
  dataValue: { fontSize: 24, fontFamily: "Inter_700Bold", textAlign: "center" },
  dataUnit: { fontSize: 9, fontFamily: "Inter_500Medium", textAlign: "center" },
  compassContainer: { alignItems: "center", justifyContent: "center", paddingVertical: 8 },
  bigCompassWrapper: { alignItems: "center", justifyContent: "center", position: "relative" },
  northIndicator: {
    position: "absolute", top: -8, width: 0, height: 0,
    borderLeftWidth: 6, borderRightWidth: 6, borderBottomWidth: 12,
    borderLeftColor: "transparent", borderRightColor: "transparent", zIndex: 10,
  },
  compassRing: { position: "relative" },
  compassCenter: { position: "absolute", top: 0, left: 0, alignItems: "center", justifyContent: "center" },
  headingDisplay: { alignItems: "center", position: "absolute", bottom: 55 },
  headingDeg: { fontSize: 18, fontFamily: "Inter_700Bold", textAlign: "center" },
  headingSource: { fontSize: 9, fontFamily: "Inter_400Regular", textAlign: "center" },
  destBearingText: { fontSize: 11, fontFamily: "Inter_600SemiBold", textAlign: "center", marginTop: 2 },
});
