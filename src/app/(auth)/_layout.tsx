import { Stack } from "expo-router";

import { colors } from "@/constants/theme";

// 6 Dec 2026: the sign-in screens (login and sign-up), shown only when signed out.
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper }, animation: "fade" }} />;
}
