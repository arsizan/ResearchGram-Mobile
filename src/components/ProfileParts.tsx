import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Camera, type LucideIcon } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { splitList } from "@/lib/util";

/*
 * 6 Dec 2026: the top of a profile, like the LinkedIn and Facebook apps: the
 * cover photo across the screen, the round photo over its lower edge, the
 * name and department, then the buttons. Used for your own profile (with
 * the camera buttons) and for other members.
 */

const COVER_HEIGHT = 150;
const AVATAR_SIZE = 108;

export function ProfileTop({
  name,
  department,
  line,
  avatarUrl,
  coverUrl,
  onChangeAvatar,
  onChangeCover,
  uploading = false,
  children,
}: {
  name: string;
  department: string;
  /** A small line under the department (the email, for your own profile). */
  line?: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  onChangeAvatar?: () => void;
  onChangeCover?: () => void;
  uploading?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={{ backgroundColor: colors.sheet }}>
      <View style={{ height: COVER_HEIGHT }}>
        {coverUrl ? (
          <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        ) : (
          <LinearGradient colors={[colors.ink, "#1a2d6b", colors.primary]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        )}
        {onChangeCover ? (
          <Pressable
            onPress={onChangeCover}
            disabled={uploading}
            accessibilityRole="button"
            accessibilityLabel="Change cover photo"
            style={({ pressed }) => [styles.coverButton, pressed && { opacity: 0.8 }]}
          >
            <Camera size={16} color={colors.text} />
            <T weight="semibold" size={13.5}>
              Cover
            </T>
          </Pressable>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        <View style={styles.avatarWrap}>
          <Avatar name={name} uri={avatarUrl} size={AVATAR_SIZE} ring />
          {onChangeAvatar ? (
            <Pressable
              onPress={onChangeAvatar}
              disabled={uploading}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
              style={({ pressed }) => [styles.avatarButton, pressed && { opacity: 0.8 }]}
            >
              {uploading ? <ActivityIndicator size="small" color={colors.text} /> : <Camera size={17} color={colors.text} />}
            </Pressable>
          ) : null}
        </View>
        <T weight="bold" size={25} leading={1.2} style={{ marginTop: 10 }} accessibilityRole="header">
          {name}
        </T>
        <T weight="semibold" size={15.5} color={colors.primary} style={{ marginTop: 2 }}>
          {department}
        </T>
        {line ? (
          <T size={13.5} color={colors.muted} style={{ marginTop: 3 }}>
            {line}
          </T>
        ) : null}
        {children ? <View style={{ marginTop: 14, marginBottom: 4 }}>{children}</View> : null}
      </View>
    </View>
  );
}

/** A white section of a profile with a heading (About, Skills, …). */
export function ProfileSection({ title, icon: Icon, children, right }: { title: string; icon?: LucideIcon; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
        {Icon ? <Icon size={18} color={colors.primary} /> : null}
        <T weight="bold" size={18} style={{ flex: 1 }}>
          {title}
        </T>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Skills or interests as soft pills; a line of text when there are none. */
export function TagList({ text, empty, tone = "blue" }: { text: string | null | undefined; empty: string; tone?: "blue" | "amber" }) {
  const items = splitList(text);
  if (items.length === 0) {
    return (
      <T size={14.5} color={colors.muted} italic>
        {empty}
      </T>
    );
  }
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((item) => (
        <View key={item} style={[styles.pill, tone === "amber" ? { backgroundColor: colors.orbitSoft } : { backgroundColor: colors.primarySoft }]}>
          <T weight="medium" size={14} color={tone === "amber" ? colors.orbitInk : colors.primaryDark}>
            {item}
          </T>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  coverButton: {
    position: "absolute",
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.92)",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  avatarWrap: { marginTop: -AVATAR_SIZE / 2, alignSelf: "flex-start" },
  avatarButton: {
    position: "absolute",
    right: 2,
    bottom: 4,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.fillStrong,
    borderWidth: 2,
    borderColor: colors.sheet,
    alignItems: "center",
    justifyContent: "center",
  },
  section: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 18 },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
