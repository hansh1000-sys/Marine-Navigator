import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const DEV_PHONE = "775683970";

function verifyCode(input: string): boolean {
  const t = [97,108,97,110,111,110,121,109,111,115];
  const s = input.trim();
  return s.length === t.length && s.split("").every((c, i) => c.charCodeAt(0) === t[i]);
}

interface Props {
  onActivated: () => void;
}

export default function ActivationScreen({ onActivated }: Props) {
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState("");
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleActivate() {
    setLoading(true);
    setError(false);
    await new Promise(r => setTimeout(r, 300));
    if (verifyCode(code)) {
      await AsyncStorage.setItem("app_activated", "1");
      onActivated();
    } else {
      setError(true);
      setCode("");
    }
    setLoading(false);
  }

  function callDeveloper() {
    Linking.openURL(`tel:${DEV_PHONE}`).catch(() => {});
  }

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View style={styles.inner}>
        {/* Logo area */}
        <View style={styles.logoArea}>
          <Text style={styles.anchor}>⚓</Text>
          <Text style={styles.appName}>الخوبة للملاحة</Text>
          <Text style={styles.appSub}>نظام الملاحة البحرية</Text>
        </View>

        {/* Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>تفعيل التطبيق</Text>
          <Text style={styles.cardDesc}>
            لتفعيل التطبيق، يرجى التواصل مع مطور التطبيق للحصول على كود التفعيل
          </Text>

          <View style={styles.devRow}>
            <Text style={styles.devName}>مازن حنش</Text>
            <TouchableOpacity style={styles.phoneBtn} onPress={callDeveloper} activeOpacity={0.8}>
              <Text style={styles.phoneNum}>{DEV_PHONE} 📞</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={[styles.input, error && styles.inputError]}
            placeholder="أدخل كود التفعيل"
            placeholderTextColor="#5a7a9a"
            value={code}
            onChangeText={t => { setCode(t); setError(false); }}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            textAlign="center"
            returnKeyType="done"
            onSubmitEditing={handleActivate}
          />

          {error && (
            <Text style={styles.errorText}>كود التفعيل غير صحيح. يرجى المحاولة مجدداً.</Text>
          )}

          <TouchableOpacity
            style={[styles.btn, loading && { opacity: 0.6 }]}
            onPress={handleActivate}
            activeOpacity={0.85}
            disabled={loading || !code.trim()}
          >
            <Text style={styles.btnText}>{loading ? "جارٍ التحقق..." : "تفعيل"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>© 2026 الخوبة للملاحة — مازن حنش</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0B1F3A" },
  inner: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 28, gap: 32 },
  logoArea: { alignItems: "center", gap: 8 },
  anchor: { fontSize: 64 },
  appName: { fontSize: 26, fontWeight: "700", color: "#00D4AA", textAlign: "center" },
  appSub: { fontSize: 14, color: "#7aaabf", textAlign: "center" },
  card: {
    width: "100%", backgroundColor: "#0F2A45", borderRadius: 20,
    padding: 24, gap: 16, borderWidth: 1, borderColor: "#1a3a5c",
    shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 12,
  },
  cardTitle: { fontSize: 20, fontWeight: "700", color: "#FFF", textAlign: "center" },
  cardDesc: { fontSize: 13, color: "#7aaabf", textAlign: "center", lineHeight: 20 },
  devRow: { alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#1a3a5c" },
  devName: { fontSize: 15, fontWeight: "600", color: "#00D4AA" },
  phoneBtn: { backgroundColor: "#00897B22", borderRadius: 10, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 1, borderColor: "#00897B55" },
  phoneNum: { fontSize: 17, color: "#00D4AA", fontWeight: "700", letterSpacing: 1 },
  input: {
    backgroundColor: "#0B1F3A", borderRadius: 12, borderWidth: 1.5, borderColor: "#1E90FF55",
    paddingHorizontal: 20, paddingVertical: 14, fontSize: 16, color: "#FFF",
    letterSpacing: 2,
  },
  inputError: { borderColor: "#E53935" },
  errorText: { fontSize: 13, color: "#EF5350", textAlign: "center" },
  btn: {
    backgroundColor: "#1E90FF", borderRadius: 14, paddingVertical: 15,
    alignItems: "center",
    shadowColor: "#1E90FF", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.5, shadowRadius: 10, elevation: 8,
  },
  btnText: { color: "#FFF", fontSize: 16, fontWeight: "700" },
  footer: { fontSize: 11, color: "#3a5a7a", textAlign: "center" },
});
