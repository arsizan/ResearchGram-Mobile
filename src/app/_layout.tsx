// 6 Dec 2026: one import per weight, so only these eight font files are in the app.
import { Newsreader_400Regular } from "@expo-google-fonts/newsreader/400Regular";
import { Newsreader_400Regular_Italic } from "@expo-google-fonts/newsreader/400Regular_Italic";
import { Newsreader_500Medium } from "@expo-google-fonts/newsreader/500Medium";
import { Newsreader_500Medium_Italic } from "@expo-google-fonts/newsreader/500Medium_Italic";
import { Newsreader_600SemiBold } from "@expo-google-fonts/newsreader/600SemiBold";
import { Newsreader_600SemiBold_Italic } from "@expo-google-fonts/newsreader/600SemiBold_Italic";
import { Newsreader_700Bold } from "@expo-google-fonts/newsreader/700Bold";
import { Newsreader_700Bold_Italic } from "@expo-google-fonts/newsreader/700Bold_Italic";
import { useFonts } from "@expo-google-fonts/newsreader/useFonts";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import FeedbackHost from "@/components/FeedbackHost";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { CONFIG_PROBLEM } from "@/lib/supabase";
import { SessionProvider, useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: the app's frame (was a single screen). Signed-out members see
 * only the sign-in screens; signed-in members see the app. The splash
 * screen stays until the font and the saved session are ready.
 */

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Newsreader_400Regular,
    Newsreader_400Regular_Italic,
    Newsreader_500Medium,
    Newsreader_500Medium_Italic,
    Newsreader_600SemiBold,
    Newsreader_600SemiBold_Italic,
    Newsreader_700Bold,
    Newsreader_700Bold_Italic,
  });

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <RootNavigator fontsReady={fontsLoaded || Boolean(fontError)} />
        <FeedbackHost />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function RootNavigator({ fontsReady }: { fontsReady: boolean }) {
  const { ready, session } = useSession();
  const show = fontsReady && ready;

  useEffect(() => {
    if (show) void SplashScreen.hideAsync().catch(() => undefined);
  }, [show]);

  if (!show) return null;

  if (CONFIG_PROBLEM) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.paper, padding: 28, justifyContent: "center", gap: 10 }}>
        <T weight="semibold" size={22}>
          The app is not set up yet
        </T>
        <T size={16} color={colors.muted} leading={1.5}>
          {CONFIG_PROBLEM} Add it, then restart with npx expo start --clear.
        </T>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper }, animation: "slide_from_right" }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="forgot-password" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={Boolean(session)}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}
