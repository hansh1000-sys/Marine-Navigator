import AsyncStorage from "@react-native-async-storage/async-storage";
import * as TaskManager from "expo-task-manager";

export const BACKGROUND_LOCATION_TASK = "background-location-task";

TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }: any) => {
  if (error) {
    console.error("[BG_LOCATION]", error.message);
    return;
  }
  if (!data) return;

  const { locations } = data;
  const loc = locations?.[0];
  if (!loc) return;

  try {
    await AsyncStorage.setItem(
      "bg_last_location",
      JSON.stringify({
        latitude: loc.coords.latitude,
        longitude: loc.coords.longitude,
        timestamp: loc.timestamp,
        speed: loc.coords.speed ?? 0,
      })
    );

    const stored = await AsyncStorage.getItem("bg_track");
    const track = stored ? JSON.parse(stored) : [];
    track.push({
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
      timestamp: loc.timestamp,
      speed: loc.coords.speed ?? 0,
    });
    await AsyncStorage.setItem(
      "bg_track",
      JSON.stringify(track.slice(-1000))
    );
  } catch {}
});
