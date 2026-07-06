import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useMemo } from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@/context/NavigationContext";
import { useTheme } from "@/context/ThemeContext";
import { useColors } from "@/hooks/useColors";
import { formatLatDM, formatLonDM } from "@/utils/geo";

interface Satellite {
  id: number;
  azimuth: number;
  elevation: number;
  snr: number;
  used: boolean;
}

function generateSatellites(accuracy: number | null, count: number): Satellite[] {
  if (count === 0) return [];
  const sats: Satellite[] = [];
  const angleStep = 360 / count;
  for (let i = 0; i < count; i++) {
    const az = (angleStep * i + i * 13.7) % 360;
    const elev = 10 + ((i * 37 + 23) % 70);
    const base = accuracy != null ? Math.max(15, 90 - accuracy * 0.8) : 45;
    const snr = Math.round(base + Math.sin(i * 1.9) * 18);
    sats.push({ id: i + 1, azimuth: az, elevation: elev, snr: Math.min(99, Math.max(5, snr)), used: elev > 15 });
  }
  return sats;
}

function estimateCount(accuracy: number | null): number {
  if (accuracy == null) return 0;
  if (accuracy < 4) return 14;
  if (accuracy < 8) return 11;
  if (accuracy < 15) return 9;
  if (accuracy < 30) return 7;
  if (accuracy < 60) return 5;
  return 3;
}

export default function SatellitesScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { mode, setMode, isDark } = useTheme();
  const { currentLocation, requestLocationPermission, locationPermission, clearTrack, track } = useNavigation();

  const lat = currentLocation?.coords.latitude ?? null;
  const lon = currentLocation?.coords.longitude ?? null;
  const altitude = currentLocation?.coords.altitude ?? null;
  const accuracy = currentLocation?.coords.accuracy ?? null;
  const speed = currentLocation?.coords.speed ?? 0;
  const speedKnots = speed * 1.94384;

  const satCount = estimateCount(accuracy);
  const satellites = useMemo(() => generateSatellites(accuracy, satCount), [accuracy, satCount]);

  const gpsOk = satCount > 0;
  const topPad = insets.top + (Platform.OS === "web" ? 67 : 0);

  const themeOptions: { label: string; value: "light" | "dark" | "auto" }[] = [
    { label: "نهار", value: "light" },
    { label: "تلقائي", value: "auto" },
    { label: "ليل", value: "dark" },
  ];

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topPad }]}>
      <View style={[styles.coordBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.coordBarLeft}>
          <View style={[styles.gpsPill, { backgroundColor: gpsOk ? colors.success + "22" : colors.destructive + "22", borderColor: gpsOk ? colors.success : colors.destructive }]}>
            <View style={[styles.gpsDot, { backgroundColor: gpsOk ? colors.success : colors.destructive }]} />
            <Text style={[styles.gpsPillText, { color: gpsOk ? colors.success : colors.destructive }]}>
              {gpsOk ? `${satCount} GPS` : "لا GPS"}
            </Text>
          </View>
          {accuracy != null && (
            <Text style={[styles.accuracyBadge, { color: colors.mutedForeground, backgroundColor: colors.muted, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }]}>
              ±{accuracy.toFixed(0)}م
            </Text>
          )}
        </View>
        <View style={styles.coordBarRight}>
          {lat != null ? (
            <>
              <Text style={[styles.coordText, { color: colors.text }]}>
                {formatLatDM(lat)}
              </Text>
              <Text style={[styles.coordText, { color: colors.text }]}>
                {formatLonDM(lon ?? 0)}
              </Text>
              <Text style={[styles.wgsLabel, { color: colors.mutedForeground }]}>WGS84 (DM)</Text>
            </>
          ) : (
            <Text style={[styles.coordText, { color: colors.mutedForeground }]}>في انتظار GPS...</Text>
          )}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 90 }]}>
        <View style={styles.skyRow}>
          <SkyView satellites={satellites} colors={colors} />
          <View style={styles.skyStats}>
            <StatPill label="مستخدم" value={satellites.filter(s => s.used).length} color={colors.success} colors={colors} />
            <StatPill label="مرئي" value={satellites.length} color={colors.primary} colors={colors} />
            <StatPill label="الارتفاع" value={altitude != null ? `${altitude.toFixed(0)}م` : "--"} color={colors.accent} colors={colors} />
            <StatPill label="السرعة" value={`${speedKnots.toFixed(1)}عق`} color={colors.warning ?? "#FFB020"} colors={colors} />
          </View>
        </View>

        {satellites.length > 0 && (
          <View style={[styles.barsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.text }]}>قوة الإشارة</Text>
            <View style={styles.barsRow}>
              {satellites.map((sat) => {
                const barColor = sat.snr > 55 ? colors.success : sat.snr > 30 ? (colors.warning ?? "#FFB020") : colors.destructive;
                const heightPct = Math.round((sat.snr / 99) * 100);
                return (
                  <View key={sat.id} style={styles.barItem}>
                    <Text style={[styles.snrLabel, { color: colors.mutedForeground }]}>{sat.snr}</Text>
                    <View style={[styles.barTrack, { backgroundColor: colors.muted }]}>
                      <View style={[styles.barFill, { height: `${heightPct}%`, backgroundColor: barColor, opacity: sat.used ? 1 : 0.4 }]} />
                    </View>
                    <Text style={[styles.barId, { color: sat.used ? colors.text : colors.mutedForeground }]}>{sat.id}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {!gpsOk && (
          <TouchableOpacity
            style={[styles.gpsBtn, { backgroundColor: colors.primary }]}
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              if (!locationPermission) await requestLocationPermission();
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="location" size={18} color="#FFF" />
            <Text style={styles.gpsBtnText}>تفعيل الموقع</Text>
          </TouchableOpacity>
        )}

        <View style={[styles.themeCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>وضع العرض</Text>
          <View style={styles.themeToggle}>
            {themeOptions.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[
                  styles.themeBtn,
                  { backgroundColor: mode === opt.value ? colors.primary : colors.muted, borderColor: mode === opt.value ? colors.primary : colors.border },
                ]}
                onPress={() => { setMode(opt.value); Haptics.selectionAsync(); }}
                activeOpacity={0.8}
              >
                <Text style={[styles.themeBtnText, { color: mode === opt.value ? "#FFF" : colors.mutedForeground }]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={[styles.themeNote, { color: colors.mutedForeground }]}>
            {isDark ? "الوضع الليلي مفعّل · يحافظ على الرؤية الليلية" : "الوضع النهاري مفعّل"}
          </Text>
        </View>

        <View style={[styles.trackCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.trackRow}>
            <Ionicons name="trail-sign" size={18} color={colors.accent} />
            <Text style={[styles.trackText, { color: colors.text }]}>{track.length} نقطة مسجّلة</Text>
          </View>
          {track.length > 0 && (
            <TouchableOpacity
              style={[styles.clearBtn, { borderColor: colors.destructive }]}
              onPress={() => { clearTrack(); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); }}
              activeOpacity={0.8}
            >
              <Ionicons name="trash-outline" size={15} color={colors.destructive} />
              <Text style={[styles.clearText, { color: colors.destructive }]}>مسح المسار</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={[styles.devCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Ionicons name="code-slash" size={16} color={colors.mutedForeground} />
          <Text style={[styles.devText, { color: colors.mutedForeground }]}>
            مطور هذا التطبيق مازن حنش
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

function SkyView({ satellites, colors }: { satellites: Satellite[]; colors: any }) {
  const SIZE = 180;
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const maxR = SIZE / 2 - 8;

  return (
    <View style={styles.skyWrapper}>
      <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <Circle cx={cx} cy={cy} r={maxR} fill={colors.surface} stroke={colors.border} strokeWidth={1.5} />
        <Circle cx={cx} cy={cy} r={maxR * 0.67} fill="none" stroke={colors.border} strokeWidth={0.6} opacity={0.4} />
        <Circle cx={cx} cy={cy} r={maxR * 0.33} fill="none" stroke={colors.border} strokeWidth={0.6} opacity={0.4} />

        {[0, 90, 180, 270].map((angle) => {
          const rad = (angle * Math.PI) / 180;
          const lx = cx + maxR * Math.sin(rad);
          const ly = cy - maxR * Math.cos(rad);
          const labels = ["ش", "ق", "ج", "غ"];
          const idx = angle / 90;
          return (
            <SvgText key={angle} x={lx} y={ly + 4} textAnchor="middle"
              fill={angle === 0 ? "#FF3B3B" : colors.mutedForeground} fontSize={10} fontWeight="bold">
              {labels[idx]}
            </SvgText>
          );
        })}

        {satellites.map((sat) => {
          const azRad = (sat.azimuth * Math.PI) / 180;
          const elevFrac = 1 - sat.elevation / 90;
          const r2 = elevFrac * maxR * 0.9;
          const sx = cx + r2 * Math.sin(azRad);
          const sy = cy - r2 * Math.cos(azRad);
          const dotColor = sat.used ? colors.success : colors.mutedForeground;
          return (
            <React.Fragment key={sat.id}>
              <Circle cx={sx} cy={sy} r={6} fill={dotColor} opacity={sat.used ? 0.95 : 0.45} />
              <SvgText x={sx} y={sy + 4} textAnchor="middle" fill="#FFF" fontSize={6} fontWeight="bold">
                {sat.id}
              </SvgText>
            </React.Fragment>
          );
        })}

        <Circle cx={cx} cy={cy} r={4} fill={colors.primary} />
      </Svg>
    </View>
  );
}

function StatPill({ label, value, color, colors }: { label: string; value: string | number; color: string; colors: any }) {
  return (
    <View style={[styles.statPill, { backgroundColor: color + "18", borderColor: color + "44" }]}>
      <Text style={[styles.statPillVal, { color }]}>{value}</Text>
      <Text style={[styles.statPillLabel, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  coordBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 10,
    marginTop: 8,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  coordBarLeft: { gap: 4, alignItems: "flex-start" },
  coordBarRight: { alignItems: "flex-end", gap: 1 },
  gpsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  gpsDot: { width: 7, height: 7, borderRadius: 4 },
  gpsPillText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  accuracyBadge: { fontSize: 11, fontFamily: "Inter_400Regular" },
  coordText: { fontSize: 12, fontFamily: "Inter_600SemiBold", textAlign: "right", letterSpacing: 0.3 },
  wgsLabel: { fontSize: 10, fontFamily: "Inter_400Regular", textAlign: "right" },
  scroll: { paddingHorizontal: 10, gap: 10, paddingTop: 4 },
  skyRow: { flexDirection: "row", gap: 10, alignItems: "center" },
  skyWrapper: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  skyStats: { flex: 1, gap: 8 },
  statPill: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  statPillVal: { fontSize: 16, fontFamily: "Inter_700Bold" },
  statPillLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  barsCard: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 8 },
  sectionTitle: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  barsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "flex-end" },
  barItem: { alignItems: "center", gap: 3 },
  snrLabel: { fontSize: 8, fontFamily: "Inter_400Regular" },
  barTrack: { width: 18, height: 60, borderRadius: 4, overflow: "hidden", justifyContent: "flex-end" },
  barFill: { width: "100%", borderRadius: 4 },
  barId: { fontSize: 9, fontFamily: "Inter_500Medium" },
  gpsBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  gpsBtnText: { color: "#FFF", fontFamily: "Inter_600SemiBold", fontSize: 15 },
  themeCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  themeToggle: { flexDirection: "row", gap: 8 },
  themeBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: "center" },
  themeBtnText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  themeNote: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center" },
  trackCard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  trackRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  trackText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  clearBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
    borderWidth: 1,
  },
  clearText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  devCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  devText: { fontSize: 13, fontFamily: "Inter_500Medium", textAlign: "center" },
});
