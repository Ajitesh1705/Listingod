import { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as SplashScreen from "expo-splash-screen";
import {
  Archivo_600SemiBold,
  Archivo_700Bold,
  useFonts,
} from "@expo-google-fonts/archivo";
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";
import {
  SpaceMono_400Regular,
  SpaceMono_700Bold,
} from "@expo-google-fonts/space-mono";
import { useSession } from "@/lib/store";
import { color, space, type } from "@/theme/tokens";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The seller is standing over the phone waiting; a stale listing is worse
      // than a refetch.
      staleTime: 5_000,
      retry: 1,
    },
  },
});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Archivo_600SemiBold,
    Archivo_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceMono_400Regular,
    SpaceMono_700Bold,
  });

  const restore = useSession((s) => s.restore);
  const sessionReady = useSession((s) => s.ready);

  useEffect(() => {
    void restore();
  }, [restore]);

  const ready = (fontsLoaded || Boolean(fontError)) && sessionReady;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        {fontError ? <FontFallbackNotice /> : null}
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.paperSunk },
            animation: "slide_from_right",
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" options={{ animation: "fade" }} />
          <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
          <Stack.Screen name="generating/[id]" options={{ animation: "fade" }} />
        </Stack>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/**
 * Google Fonts are fetched at runtime in Expo Go, so a flaky network degrades the
 * type rather than blocking the app. Say so instead of silently looking wrong.
 */
function FontFallbackNotice() {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>
        Running with system fonts — type will look off until the network is back.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    backgroundColor: color.flagWash,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  noticeText: { ...type.small, color: color.flag },
});
