import { router } from "expo-router";
import { type BottomTabBarProps, Tabs } from "expo-router/js-tabs";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CountBadge } from "@/components/ui/Controls";
import { Bell, House, type LucideIcon, Menu, Plus, Users } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { useCounts } from "@/providers/CountsProvider";

/*
 * 6 Dec 2026: the bar at the bottom, like the LinkedIn and Facebook apps:
 * Home (Feed), My Network (connections and requests), Post (the editor),
 * Notifications and Menu (every other page).
 */

const TABS: Record<string, { label: string; icon: LucideIcon }> = {
  feed: { label: "Home", icon: House },
  network: { label: "My Network", icon: Users },
  create: { label: "Post", icon: Plus },
  notifications: { label: "Alerts", icon: Bell },
  menu: { label: "Menu", icon: Menu },
};

function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { pendingRequests, unreadNotifications } = useCounts();
  const badges: Record<string, number> = { network: pendingRequests, notifications: unreadNotifications };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      {state.routes.map((route, index) => {
        const tab = TABS[route.name];
        if (!tab) return null;
        const focused = state.index === index;
        const Icon = tab.icon;
        const color = focused ? colors.text : colors.muted;
        const badge = badges[route.name] ?? 0;
        const onPress = () => {
          if (route.name === "create") {
            router.push("/compose");
            return;
          }
          const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge > 0 ? `${tab.label}, ${badge} new` : tab.label}
            style={styles.tab}
          >
            <View style={[styles.indicator, focused && { backgroundColor: colors.text }]} />
            {route.name === "create" ? (
              <View style={styles.create}>
                <Icon size={20} color={colors.white} strokeWidth={2.6} />
              </View>
            ) : (
              <View>
                <Icon size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
                {badge > 0 ? <CountBadge count={badge} style={{ position: "absolute", top: -6, right: -12 }} /> : null}
              </View>
            )}
            <T weight={focused ? "semibold" : "medium"} size={11.5} color={color} leading={1.2} style={{ marginTop: 3 }} numberOfLines={1}>
              {tab.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="feed" />
      <Tabs.Screen name="network" />
      <Tabs.Screen name="create" />
      <Tabs.Screen name="notifications" />
      <Tabs.Screen name="menu" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  tab: { flex: 1, alignItems: "center", paddingTop: 0, paddingBottom: 2 },
  indicator: { height: 2.5, width: 44, borderRadius: 2, backgroundColor: "transparent", marginBottom: 7 },
  create: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -1,
  },
});
