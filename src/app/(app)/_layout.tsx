import { Redirect, Stack, useSegments } from "expo-router";

import PushHost from "@/components/PushHost";
import TermsGate from "@/components/TermsGate";
import { colors } from "@/constants/theme";
import { CountsProvider } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: everything behind the login. A member who never finished the
 * profile setup is sent there first (as the website's Feed does); the
 * Terms notice shows over the app when the Terms changed.
 * 6 Dec 2026: PushHost turns on push notifications in the installed app.
 */
export default function AppLayout() {
  const { userId, needsOnboarding } = useSession();
  const segments = useSegments() as string[];
  const onOnboarding = segments.includes("onboarding");

  if (needsOnboarding && !onOnboarding) return <Redirect href="/onboarding" />;

  return (
    <CountsProvider userId={userId}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper }, animation: "slide_from_right" }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="compose" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
      </Stack>
      <TermsGate />
      <PushHost userId={userId} />
    </CountsProvider>
  );
}
