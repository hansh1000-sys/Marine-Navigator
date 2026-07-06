import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useKeepAwake } from "expo-keep-awake";
import React, { useEffect, useState } from "react";
import { Alert, BackHandler, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import ActivationScreen from "@/components/ActivationScreen";
import { NavigationProvider } from "@/context/NavigationContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { UIPropsProvider } from "@/context/UIPropsContext";

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient();

function RootLayoutNav() {
  useKeepAwake();

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      Alert.alert(
        "الخروج من التطبيق",
        "هل تريد الخروج من التطبيق؟",
        [
          { text: "إلغاء", style: "cancel" },
          {
            text: "خروج",
            style: "destructive",
            onPress: () => BackHandler.exitApp(),
          },
        ],
        { cancelable: true }
      );
      return true;
    });

    return () => sub.remove();
  }, []);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const [activated, setActivated] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem("app_activated")
      .then((v) => setActivated(v === "1"))
      .catch(() => setActivated(false));
  }, []);

  useEffect(() => {
    if ((fontsLoaded || fontError) && activated !== null) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError, activated]);

  if (!fontsLoaded && !fontError) return null;
  if (activated === null) return null;

  if (!activated) {
    return (
      <SafeAreaProvider>
        <ActivationScreen onActivated={() => setActivated(true)} />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              <ThemeProvider>
                <UIPropsProvider>
                  <NavigationProvider>
                    <RootLayoutNav />
                  </NavigationProvider>
                </UIPropsProvider>
              </ThemeProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
