import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Ellipse } from "react-native-svg";

import { colors } from "@/constants/theme";
import { openWebPage } from "@/lib/files";
import { SITE_URL } from "@/lib/env";

import BrandLogo, { BrandName } from "./BrandLogo";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the frame of the sign-in screens, after the website's
 * AuthShell: the night sky with the orbit and the line "Where research
 * finds its orbit." on top, the form below on plain paper (flat, no card).
 */

function OrbitRings() {
  return (
    <Svg width={260} height={190} viewBox="0 0 260 190" style={{ position: "absolute", right: -40, top: -10 }}>
      <Ellipse cx={150} cy={95} rx={118} ry={38} stroke="rgba(247,165,49,0.45)" strokeWidth={1.4} fill="none" transform="rotate(-14 150 95)" />
      <Ellipse cx={150} cy={95} rx={84} ry={27} stroke="rgba(195,208,243,0.35)" strokeWidth={1.2} fill="none" transform="rotate(18 150 95)" />
      <Ellipse cx={150} cy={95} rx={52} ry={17} stroke="rgba(195,208,243,0.25)" strokeWidth={1} fill="none" transform="rotate(-30 150 95)" />
      <Circle cx={40} cy={118} r={4.5} fill={colors.orbitBright} />
      <Circle cx={226} cy={60} r={3} fill="#c3d0f3" />
      <Circle cx={118} cy={64} r={2.2} fill="#c3d0f3" />
      <Circle cx={196} cy={140} r={1.6} fill="#ffffff" />
      <Circle cx={88} cy={24} r={1.4} fill="#ffffff" />
      <Circle cx={30} cy={40} r={1.2} fill="#ffffff" />
    </Svg>
  );
}

export default function AuthShell({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.paper }} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
        <LinearGradient
          colors={[colors.ink, colors.inkSoft, "#1a2a5c"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ paddingTop: insets.top + 22, paddingHorizontal: 24, paddingBottom: 30, overflow: "hidden" }}
        >
          <OrbitRings />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <BrandLogo size={34} tone="white" />
            <BrandName size={22} tone="white" />
          </View>
          <T weight="medium" size={27} color={colors.white} leading={1.15} style={{ marginTop: 26, maxWidth: 260 }}>
            Where research finds its{" "}
            <T weight="medium" italic size={27} color={colors.orbitBright} leading={1.15}>
              orbit
            </T>
            .
          </T>
        </LinearGradient>

        <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 26, paddingBottom: insets.bottom + 24 }}>
          <T weight="semibold" size={30} leading={1.15} accessibilityRole="header">
            {title}
          </T>
          {intro ? (
            <T size={16} color={colors.muted} style={{ marginTop: 6 }} leading={1.45}>
              {intro}
            </T>
          ) : null}
          <View style={{ marginTop: 22 }}>{children}</View>

          <T size={13} color={colors.muted} style={{ marginTop: 28 }} leading={1.5}>
            By using AcademicOrbit you agree to our{" "}
            <T size={13} color={colors.primary} weight="semibold" onPress={() => openWebPage(`${SITE_URL}/terms`)} accessibilityRole="link">
              Terms
            </T>{" "}
            and{" "}
            <T size={13} color={colors.primary} weight="semibold" onPress={() => openWebPage(`${SITE_URL}/privacy`)} accessibilityRole="link">
              Privacy Policy
            </T>
            .
          </T>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
