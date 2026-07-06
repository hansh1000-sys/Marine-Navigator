import { Tabs } from "expo-router";
import React from "react";
import DeviceFrame from "@/components/DeviceFrame";
import { DeviceProvider } from "@/context/DeviceContext";

export default function TabLayout() {
  return (
    <DeviceProvider>
      <DeviceFrame>
        <Tabs
          screenOptions={{
            headerShown: false,
            // Hide native tab bar — replaced by DeviceFrame tab indicator
            tabBarStyle: { display: "none" },
          }}
        >
          <Tabs.Screen name="index" />
          <Tabs.Screen name="destination" />
          <Tabs.Screen name="waypoints" />
          <Tabs.Screen name="satellites" />
        </Tabs>
      </DeviceFrame>
    </DeviceProvider>
  );
}
