import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/theme";
import { displayName } from "@/lib/format";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

import { Avatar } from "./ui/Avatar";
import { IconButton } from "./ui/Controls";
import { MessageCircle, Search, Sparkles } from "./ui/icons";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the bar on top of the main tabs, like the LinkedIn app: your
 * photo (your profile), the search box, the research assistant and your
 * messages with the unread count.
 */
export default function TopBar({ title }: { title?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile, email } = useSession();
  const { unreadMessages } = useCounts();
  const name = displayName(profile ?? { email }, "You");

  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.row}>
        <Pressable onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel="Your profile" hitSlop={6}>
          <Avatar name={name} uri={profile?.profile_pic_url} size={34} />
        </Pressable>
        {title ? (
          <T weight="semibold" size={21} style={{ flex: 1, marginLeft: 4 }} numberOfLines={1} accessibilityRole="header">
            {title}
          </T>
        ) : (
          <Pressable
            onPress={() => router.push("/search")}
            accessibilityRole="search"
            accessibilityLabel="Search AcademicOrbit"
            style={({ pressed }) => [styles.search, pressed && { backgroundColor: colors.fillStrong }]}
          >
            <Search size={18} color={colors.muted} />
            <T size={15.5} color={colors.muted} numberOfLines={1}>
              Search AcademicOrbit
            </T>
          </Pressable>
        )}
        {title ? (
          <IconButton icon={Search} label="Search" onPress={() => router.push("/search")} iconSize={23} />
        ) : null}
        <IconButton icon={Sparkles} label="Research assistant" onPress={() => router.push("/assistant")} iconSize={22} color={colors.orbitInk} />
        <IconButton icon={MessageCircle} label="Messages" onPress={() => router.push("/messages")} badge={unreadMessages} iconSize={23} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.sheet,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.lineStrong,
  },
  row: { height: 56, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12 },
  search: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.fill,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
});
