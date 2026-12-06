import { useRouter } from "expo-router";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/theme";
import { useCounts } from "@/providers/CountsProvider";

import BrandLogo, { BrandName } from "./BrandLogo";
import { IconButton } from "./ui/Controls";
import { MessageCircle, Search, Sparkles } from "./ui/icons";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the bar on top of the main tabs, like the Facebook app: the
 * AcademicOrbit logo and name (as on the website) on the left; the research
 * assistant, search and your messages (with the unread count) on the right.
 * Your profile is in the Menu tab and in the box to write a post.
 */
export default function TopBar({ title }: { title?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { unreadMessages } = useCounts();
  // Small phones (narrower than 360 points) get a slightly smaller logo and name.
  const compact = useWindowDimensions().width < 360;

  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.row}>
        {title ? (
          <T weight="semibold" size={22} style={styles.left} numberOfLines={1} accessibilityRole="header">
            {title}
          </T>
        ) : (
          <Pressable
            onPress={() => router.navigate("/feed")}
            accessibilityRole="button"
            accessibilityLabel="AcademicOrbit home"
            hitSlop={6}
            style={[styles.left, styles.brand]}
          >
            <BrandLogo size={compact ? 26 : 30} />
            <View style={styles.brandName}>
              <BrandName size={compact ? 18 : 21} numberOfLines={1} />
            </View>
          </Pressable>
        )}
        <IconButton icon={Sparkles} label="Research assistant" onPress={() => router.push("/assistant")} iconSize={22} color={colors.orbitInk} />
        <IconButton icon={Search} label="Search AcademicOrbit" onPress={() => router.push("/search")} iconSize={23} />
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
  row: { height: 56, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 14, paddingRight: 8 },
  left: { flex: 1, marginRight: 4 },
  brand: { flexDirection: "row", alignItems: "center", gap: 7 },
  brandName: { flexShrink: 1 },
});
