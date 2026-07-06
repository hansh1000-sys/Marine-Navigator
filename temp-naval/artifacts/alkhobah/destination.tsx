import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, Defs, Line, Polygon, RadialGradient, Stop, Text as SvgText } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@/context/NavigationContext";
import { useColors } from "@/hooks/useColors";
import { useCompass } from "@/hooks/useCompass";
import { bearing, formatBearing, formatETA, haversineNM } from "@/utils/geo";

export default function DestinationScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { destination, currentLocation, setDestination } = useNavigation();
  const { heading, hasMagnetometer } = useCompass();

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

  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);

  if (!destination) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topPad }]}>
        <View style={[styles.noDestCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="navigate-outline" size={52} color={colors.mutedForeground} />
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
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topPad }]}>
      <View style={[styles.destBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Ionicons name="location" size={16} color={colors.accent} />
        <Text style={[styles.destName, { color: colors.text }]} numberOfLines={1}>
          {destination.name}
        </Text>
        <TouchableOpacity onPress={handleClearDestination} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close-circle" size={20} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      <View style={styles.dataGrid}>
        <DataBox label="السرعة" value={speedNM.toFixed(1)} unit="م.ب/س" colors={colors} />
        <DataBox
          label="المسافة إلى التالي"
          value={distanceNM != null ? distanceNM.toFixed(2) : "--"}
          unit="م.بحري"
          colors={colors}
        />
        <DataBox
          label="الاتجاه"
          value={destBearing != null ? formatBearing(destBearing) : "--"}
          unit="°"
          colors={colors}
        />
        <DataBox label="الوقت إلى التالي" value={eta} unit="د:س" colors={colors} />
      </View>

      <View style={styles.compassContainer}>
        <BigCompass
          deviceHeading={heading}
          destinationBearing={destBearing}
          colors={colors}
          hasMagnetometer={hasMagnetometer}
        />
      </View>
    </View>
  );
}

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

function BigCompass({
  deviceHeading,
  destinationBearing,
  colors,
  hasMagnetometer,
}: {
  deviceHeading: number;
  destinationBearing: number | null;
  colors: any;
  hasMagnetometer: boolean;
}) {
  const rotAnim = useRef(new Animated.Value(0)).current;
  const prevHeading = useRef(deviceHeading);

  useEffect(() => {
    let diff = deviceHeading - prevHeading.current;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    const next = (rotAnim as any)._value + diff;
    prevHeading.current = deviceHeading;
    Animated.timing(rotAnim, { toValue: next, duration: 150, useNativeDriver: true }).start();
  }, [deviceHeading]);

  const SIZE = 300;
  const r = SIZE / 2;
  const innerR = r - 12;

  const arrowBearing = destinationBearing != null
    ? destinationBearing - deviceHeading
    : null;

  const cardinalLabels = [
    { label: "ش", angle: 0, color: "#FF3B3B" },
    { label: "ق", angle: 90, color: colors.mutedForeground },
    { label: "ج", angle: 180, color: colors.mutedForeground },
    { label: "غ", angle: 270, color: colors.mutedForeground },
  ];

  return (
    <View style={styles.bigCompassWrapper}>
      <View style={[styles.northIndicator, { borderBottomColor: "#FF3B3B" }]} />

      <View style={styles.compassRing}>
        <Animated.View
          style={{
            transform: [{
              rotate: rotAnim.interpolate({
                inputRange: [-1800, 1800],
                outputRange: ["-1800deg", "1800deg"],
              }),
            }],
          }}
        >
          <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <Defs>
              <RadialGradient id="ringGrad" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={colors.surface} stopOpacity="1" />
                <Stop offset="100%" stopColor={colors.background} stopOpacity="1" />
              </RadialGradient>
            </Defs>
            <Circle cx={r} cy={r} r={r - 1} fill="url(#ringGrad)" stroke={colors.border} strokeWidth={2} />
            <Circle cx={r} cy={r} r={innerR - 28} fill="none" stroke={colors.border} strokeWidth={0.8} opacity={0.3} />

            {Array.from({ length: 72 }).map((_, i) => {
              const angle = i * 5;
              const rad = (angle * Math.PI) / 180;
              const isMajor = i % 9 === 0;
              const isQuarter = i % 18 === 0;
              const outerR2 = r - 4;
              const innerR2 = isQuarter ? r - 26 : isMajor ? r - 20 : r - 14;
              return (
                <Line
                  key={i}
                  x1={r + outerR2 * Math.sin(rad)} y1={r - outerR2 * Math.cos(rad)}
                  x2={r + innerR2 * Math.sin(rad)} y2={r - innerR2 * Math.cos(rad)}
                  stroke={isQuarter ? colors.text : colors.mutedForeground}
                  strokeWidth={isQuarter ? 2 : isMajor ? 1.2 : 0.6}
                  opacity={isQuarter ? 1 : isMajor ? 0.8 : 0.4}
                />
              );
            })}

            {[18, 36, 54, 72, 108, 126, 144, 162, 198, 216, 234, 252, 288, 306, 324, 342].map((angle) => {
              const rad = (angle * Math.PI) / 180;
              return (
                <SvgText
                  key={angle}
                  x={r + (r - 36) * Math.sin(rad)}
                  y={r - (r - 36) * Math.cos(rad) + 5}
                  textAnchor="middle"
                  fill={colors.mutedForeground}
                  fontSize={9}
                  opacity={0.6}
                >
                  {angle}
                </SvgText>
              );
            })}

            {cardinalLabels.map(({ label, angle, color }) => {
              const rad = (angle * Math.PI) / 180;
              return (
                <SvgText
                  key={angle}
                  x={r + (r - 38) * Math.sin(rad)}
                  y={r - (r - 38) * Math.cos(rad) + 6}
                  textAnchor="middle"
                  fill={color}
                  fontSize={15}
                  fontWeight="bold"
                >
                  {label}
                </SvgText>
              );
            })}

            <Circle cx={r} cy={r} r={innerR - 28} fill={colors.background + "CC"} />
          </Svg>
        </Animated.View>

        <View style={[styles.compassCenter, { width: SIZE, height: SIZE }]}>
          {arrowBearing != null ? (
            <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={StyleSheet.absoluteFill}>
              {(() => {
                const ba = (arrowBearing * Math.PI) / 180;
                const tipR = innerR - 28;
                const tipX = r + tipR * Math.sin(ba);
                const tipY = r - tipR * Math.cos(ba);
                const baseR = tipR - 50;
                const baseCX = r + baseR * Math.sin(ba);
                const baseCY = r - baseR * Math.cos(ba);
                const halfW = 22;
                const leftX = baseCX + halfW * Math.cos(ba);
                const leftY = baseCY + halfW * Math.sin(ba);
                const rightX = baseCX - halfW * Math.cos(ba);
                const rightY = baseCY - halfW * Math.sin(ba);
                return (
                  <Polygon
                    points={`${tipX},${tipY} ${leftX},${leftY} ${rightX},${rightY}`}
                    fill={colors.accent}
                    stroke={colors.accent}
                    strokeWidth={1}
                    strokeLinejoin="round"
                    opacity={0.95}
                  />
                );
              })()}
              <Circle cx={r} cy={r} r={10} fill={colors.card} stroke={colors.border} strokeWidth={2} />
            </Svg>
          ) : (
            <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={StyleSheet.absoluteFill}>
              <Circle cx={r} cy={r} r={10} fill={colors.mutedForeground} opacity={0.4} />
            </Svg>
          )}

          <View style={styles.headingDisplay}>
            <Text style={[styles.headingDeg, { color: colors.text }]}>{Math.round(deviceHeading)}°</Text>
            <Text style={[styles.headingSource, { color: colors.mutedForeground }]}>
              {hasMagnetometer ? "مغناطيس" : "GPS"}
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  noDestCard: { margin: 24, borderRadius: 16, borderWidth: 1, padding: 36, alignItems: "center", gap: 14, marginTop: 60 },
  noDestText: { fontSize: 18, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  noDestSub: { fontSize: 13, textAlign: "center", lineHeight: 20, maxWidth: 240 },
  goBtn: { paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, marginTop: 8 },
  goBtnText: { color: "#FFF", fontFamily: "Inter_600SemiBold", fontSize: 15 },
  destBar: {
    flexDirection: "row", alignItems: "center", gap: 8,
    marginHorizontal: 12, marginTop: 8, marginBottom: 4,
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1,
  },
  destName: { flex: 1, fontSize: 15, fontFamily: "Inter_600SemiBold", textAlign: "right" },
  dataGrid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 10, gap: 8, marginTop: 4 },
  dataBox: { width: "47.5%", borderRadius: 12, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 10, alignItems: "center", gap: 2 },
  dataLabel: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center", marginBottom: 2 },
  dataValue: { fontSize: 32, fontFamily: "Inter_700Bold", textAlign: "center" },
  dataUnit: { fontSize: 11, fontFamily: "Inter_500Medium", textAlign: "center", marginTop: 1 },
  compassContainer: { flex: 1, alignItems: "center", justifyContent: "center", paddingBottom: 16 },
  bigCompassWrapper: { alignItems: "center", justifyContent: "center", position: "relative" },
  northIndicator: {
    position: "absolute", top: -10, width: 0, height: 0,
    borderLeftWidth: 8, borderRightWidth: 8, borderBottomWidth: 16,
    borderLeftColor: "transparent", borderRightColor: "transparent", zIndex: 10,
  },
  compassRing: { position: "relative", width: 300, height: 300 },
  compassCenter: { position: "absolute", top: 0, left: 0, alignItems: "center", justifyContent: "center" },
  headingDisplay: { alignItems: "center", position: "absolute", bottom: 88 },
  headingDeg: { fontSize: 22, fontFamily: "Inter_700Bold", textAlign: "center" },
  headingSource: { fontSize: 10, fontFamily: "Inter_400Regular", textAlign: "center" },
});
