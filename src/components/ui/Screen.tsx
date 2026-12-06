import { router } from "expo-router";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, hitSlop } from "@/constants/theme";

import { Button } from "./Controls";
import { ArrowLeft, ChevronRight, type LucideIcon, TriangleAlert } from "./icons";
import { T } from "./Text";

/*
 * 6 Dec 2026: page frame pieces: the white top bar with a back arrow,
 * section titles, rows, and the empty / loading / error states.
 */

export function Screen({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flex: 1, backgroundColor: colors.paper }, style]}>{children}</View>;
}

export function goBack(fallback: string = "/feed") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}

export function Header({
  title,
  subtitle,
  back = true,
  onBack,
  right,
  left,
  border = true,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  left?: ReactNode;
  border?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        paddingTop: insets.top,
        backgroundColor: colors.sheet,
        borderBottomWidth: border ? StyleSheet.hairlineWidth : 0,
        borderBottomColor: colors.lineStrong,
      }}
    >
      <View style={{ height: 56, flexDirection: "row", alignItems: "center", paddingHorizontal: 6, gap: 4 }}>
        {back ? (
          <Pressable
            onPress={onBack ?? (() => goBack())}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => ({
              width: 42,
              height: 42,
              borderRadius: 21,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? colors.fill : "transparent",
            })}
          >
            <ArrowLeft size={24} color={colors.text} />
          </Pressable>
        ) : (
          <View style={{ width: 10 }} />
        )}
        {left}
        <View style={{ flex: 1, minWidth: 0 }}>
          {title ? (
            <T weight="semibold" size={20} numberOfLines={1} accessibilityRole="header">
              {title}
            </T>
          ) : null}
          {subtitle ? (
            <T size={13} color={colors.muted} numberOfLines={1}>
              {subtitle}
            </T>
          ) : null}
        </View>
        {right ? <View style={{ flexDirection: "row", alignItems: "center", gap: 2, paddingRight: 4 }}>{right}</View> : null}
      </View>
    </View>
  );
}

/** A small grey title above a group of rows. */
export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: 16,
        paddingTop: 20,
        paddingBottom: 8,
      }}
    >
      <T weight="semibold" size={13} color={colors.muted} uppercase tracking={0.8}>
        {children}
      </T>
      {action}
    </View>
  );
}

/** A full-width white block (a "sheet" on the paper). */
export function Block({ children, style, padded = true }: { children: ReactNode; style?: ViewStyle; padded?: boolean }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.sheet,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: colors.line,
          padding: padded ? 16 : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** One row with an icon in a circle, a title, a line of text and an arrow. */
export function NavRow({
  icon: Icon,
  title,
  text,
  onPress,
  tone = "default",
  right,
  last = false,
  badge,
}: {
  icon?: LucideIcon;
  title: string;
  text?: string;
  onPress?: () => void;
  tone?: "default" | "danger";
  right?: ReactNode;
  last?: boolean;
  badge?: ReactNode;
}) {
  const color = tone === "danger" ? colors.dangerInk : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => ({ backgroundColor: pressed ? colors.fill : colors.sheet })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 12 }}>
        {Icon ? (
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: tone === "danger" ? colors.dangerSoft : colors.fill,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon size={20} color={color} />
          </View>
        ) : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="semibold" size={16} color={color} numberOfLines={1}>
            {title}
          </T>
          {text ? (
            <T size={14} color={colors.muted} numberOfLines={2}>
              {text}
            </T>
          ) : null}
        </View>
        {badge}
        {right ?? (onPress ? <ChevronRight size={20} color={colors.faint} /> : null)}
      </View>
      {!last ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: Icon ? 70 : 16 }} /> : null}
    </Pressable>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon?: LucideIcon;
  title: string;
  text?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 32, paddingVertical: 48, gap: 10 }}>
      {Icon ? (
        <View
          style={{
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: colors.orbitSoft,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 4,
          }}
        >
          <Icon size={26} color={colors.orbitInk} />
        </View>
      ) : null}
      <T weight="semibold" size={20} align="center">
        {title}
      </T>
      {text ? (
        <T size={15} color={colors.muted} align="center" leading={1.5}>
          {text}
        </T>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} style={{ marginTop: 8, alignSelf: "center" }} /> : null}
    </View>
  );
}

export function LoadingView({ label }: { label?: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 12 }}>
      <ActivityIndicator size="large" color={colors.primary} />
      {label ? (
        <T size={15} color={colors.muted}>
          {label}
        </T>
      ) : null}
    </View>
  );
}

export function ErrorView({ text, onRetry }: { text?: string; onRetry?: () => void }) {
  return (
    <View style={{ alignItems: "center", paddingHorizontal: 32, paddingVertical: 48, gap: 10 }}>
      <TriangleAlert size={34} color={colors.orbitInk} />
      <T weight="semibold" size={19} align="center">
        This could not be loaded
      </T>
      <T size={15} color={colors.muted} align="center" leading={1.5}>
        {text ?? "Check your internet connection and try again."}
      </T>
      {onRetry ? <Button label="Try again" variant="outline" onPress={onRetry} style={{ alignSelf: "center", marginTop: 6 }} /> : null}
    </View>
  );
}

/** 6 Dec 2026: a thin line between rows of a white list, inset from the left. */
export function RowLine({ inset = 16 }: { inset?: number }) {
  return (
    <View style={{ backgroundColor: colors.sheet }}>
      <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: inset }} />
    </View>
  );
}

export function Hairline({ style }: { style?: ViewStyle }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line }, style]} />;
}
