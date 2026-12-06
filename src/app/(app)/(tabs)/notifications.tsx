import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";

import TopBar from "@/components/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { Chip, ChipRow } from "@/components/ui/Controls";
import { EmptyState, ErrorView, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import {
  Bell,
  BookOpen,
  CircleCheck,
  Ellipsis,
  Handshake,
  type LucideIcon,
  MessageCircle,
  UserPlus,
  X,
} from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors, hitSlop } from "@/constants/theme";
import { chooseAction, friendlyError, notify } from "@/lib/feedback";
import { formatLabel, formatPostTime } from "@/lib/format";
import { routeForLink } from "@/lib/notifications";
import { clearAlertPushes } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { logDev, uniqueChannel } from "@/lib/util";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Alerts (the website's /notifications): newest first, unread
 * ones highlighted, All / Unread, "Mark all read", more at the end, and
 * new ones appear live. Tapping one marks it read and opens what it is
 * about. The photo is the member who caused it, with a small sign for the
 * kind (like the Facebook and LinkedIn apps).
 */

type NotificationRow = {
  id: string;
  actor_id: string | null;
  notification_type: string;
  title: string;
  body: string | null;
  link_url: string | null;
  is_read: boolean;
  created_at: string | null;
};

type Actor = { id: string; full_name: string | null; email: string | null; profile_pic_url: string | null };

const PAGE_SIZE = 20;

const KIND: Record<string, { icon: LucideIcon; color: string }> = {
  collaboration_request: { icon: Handshake, color: colors.primary },
  profile_request: { icon: UserPlus, color: colors.primary },
  paper_access_request: { icon: BookOpen, color: colors.orbit },
  paper_access_approved: { icon: CircleCheck, color: colors.success },
  paper_access_rejected: { icon: X, color: colors.danger },
  request_accepted: { icon: CircleCheck, color: colors.success },
  request_declined: { icon: X, color: colors.danger },
  comment: { icon: MessageCircle, color: colors.primary },
};

export default function NotificationsScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const { refreshCounts } = useCounts();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [actors, setActors] = useState<Record<string, Actor>>({});
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const limitRef = useRef(PAGE_SIZE);
  const requestRef = useRef(0);
  const shownRef = useRef(0);
  const actorsRef = useRef<Record<string, Actor>>({});

  // 6 Dec 2026: opening Alerts clears the notification pushes from the phone's tray.
  useFocusEffect(
    useCallback(() => {
      clearAlertPushes();
    }, []),
  );

  const load = useCallback(async () => {
    if (!userId) return false;
    const requestId = ++requestRef.current;
    const [list, unreadResult] = await Promise.all([
      supabase
        .from("notifications")
        .select("id, actor_id, notification_type, title, body, link_url, is_read, created_at", { count: "exact" })
        .eq("recipient_id", userId)
        .order("created_at", { ascending: false })
        .limit(limitRef.current),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("recipient_id", userId).eq("is_read", false),
    ]);
    if (requestId <= shownRef.current) return true;
    if (list.error) {
      logDev("FETCH NOTIFICATIONS ERROR:", list.error);
      return false;
    }
    const rows = (list.data || []) as NotificationRow[];
    // Photos of the members who caused them (only the ones not known yet).
    const missing = Array.from(new Set(rows.map((row) => row.actor_id).filter((id): id is string => Boolean(id) && !actorsRef.current[id as string])));
    if (missing.length > 0) {
      const { data, error } = await supabase.from("profiles").select("id, full_name, email, profile_pic_url").in("id", missing);
      if (error) logDev("FETCH NOTIFICATION ACTORS ERROR:", error);
      const next = { ...actorsRef.current };
      ((data || []) as Actor[]).forEach((actor) => {
        next[actor.id] = actor;
      });
      actorsRef.current = next;
      setActors(next);
    }
    if (requestId <= shownRef.current) return true;
    shownRef.current = requestId;
    setItems(rows);
    setTotal(list.count ?? rows.length);
    setUnread(unreadResult.error ? rows.filter((row) => !row.is_read).length : (unreadResult.count ?? 0));
    setFailed(false);
    return true;
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void load().then((ok) => {
      if (cancelled) return;
      if (!ok && shownRef.current === 0) setFailed(true);
      setLoading(false);
    });
    const channel = supabase
      .channel(uniqueChannel(`notifications-page-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, () => void load())
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [userId, load]);

  const markRead = async (id: string) => {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("recipient_id", userId);
    if (error) {
      logDev("MARK NOTIFICATION READ ERROR:", error);
      notify(friendlyError(error, "Could not mark the notification as read."), "error");
      return false;
    }
    setItems((current) => current.map((item) => (item.id === id ? { ...item, is_read: true } : item)));
    setUnread((count) => Math.max(0, count - 1));
    refreshCounts();
    return true;
  };

  const markAllRead = async () => {
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("recipient_id", userId)
      .eq("is_read", false);
    if (error) {
      logDev("MARK ALL NOTIFICATIONS READ ERROR:", error);
      notify(friendlyError(error, "Could not mark the notifications as read."), "error");
      return;
    }
    setItems((current) => current.map((item) => ({ ...item, is_read: true })));
    setUnread(0);
    refreshCounts();
  };

  const open = async (item: NotificationRow) => {
    if (!item.is_read) void markRead(item.id);
    router.push((routeForLink(item.link_url) ?? "/feed") as never);
  };

  const openMenu = async (item: NotificationRow) => {
    const choice = await chooseAction({
      title: item.title,
      options: [
        ...(!item.is_read ? [{ label: "Mark as read", value: "read" }] : []),
        { label: "Open", value: "open" },
      ],
    });
    if (choice === "read") await markRead(item.id);
    if (choice === "open") await open(item);
  };

  const loadMore = async () => {
    if (loadingMore || items.length >= total) return;
    setLoadingMore(true);
    limitRef.current += PAGE_SIZE;
    await load();
    setLoadingMore(false);
  };

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const shown = filter === "unread" ? items.filter((item) => !item.is_read) : items;

  return (
    <Screen>
      <TopBar />
      {loading ? (
        <LoadingView />
      ) : failed ? (
        <ErrorView text="Could not load your notifications." onRetry={() => void load().then((ok) => setFailed(!ok))} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={
            <View style={{ backgroundColor: colors.sheet, marginBottom: 8 }}>
              <View style={styles.head}>
                <View style={{ flex: 1 }}>
                  <T weight="bold" size={22} accessibilityRole="header">
                    Notifications
                  </T>
                  <T size={14} color={colors.muted}>
                    You have {unread} unread notification{unread === 1 ? "" : "s"}.
                  </T>
                </View>
                {unread > 0 ? (
                  <T weight="semibold" size={15} color={colors.primary} onPress={() => void markAllRead()} accessibilityRole="button">
                    Mark all read
                  </T>
                ) : null}
              </View>
              <ChipRow>
                <Chip label="All" count={total} selected={filter === "all"} onPress={() => setFilter("all")} />
                <Chip label="Unread" count={unread} selected={filter === "unread"} onPress={() => setFilter("unread")} />
              </ChipRow>
            </View>
          }
          renderItem={({ item }) => {
            const actor = item.actor_id ? actors[item.actor_id] : undefined;
            const kind = KIND[item.notification_type] ?? { icon: Bell, color: colors.muted };
            const KindIcon = kind.icon;
            const actorName = actor?.full_name || actor?.email?.split("@")[0] || "";
            return (
              <Pressable
                onPress={() => void open(item)}
                accessibilityRole="button"
                accessibilityLabel={`${item.is_read ? "" : "Unread. "}${item.title}`}
                style={({ pressed }) => [styles.row, !item.is_read && { backgroundColor: colors.primarySoft }, pressed && { backgroundColor: colors.fill }]}
              >
                <View>
                  {actor ? (
                    <Avatar name={actorName} uri={actor.profile_pic_url} size={54} />
                  ) : (
                    <View style={[styles.kindBig, { backgroundColor: colors.fill }]}>
                      <KindIcon size={24} color={kind.color} />
                    </View>
                  )}
                  {actor ? (
                    <View style={[styles.kindSmall, { backgroundColor: kind.color }]}>
                      <KindIcon size={12} color={colors.white} strokeWidth={2.6} />
                    </View>
                  ) : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight={item.is_read ? "medium" : "bold"} size={15.5} leading={1.35} numberOfLines={2}>
                    {item.title}
                  </T>
                  {item.body ? (
                    <T size={14.5} color={item.is_read ? colors.muted : colors.text} leading={1.4} numberOfLines={3}>
                      {item.body}
                    </T>
                  ) : null}
                  <T size={13} color={item.is_read ? colors.faint : colors.primary} weight={item.is_read ? "regular" : "semibold"} style={{ marginTop: 3 }}>
                    {formatPostTime(item.created_at)} · {formatLabel(item.notification_type)}
                  </T>
                </View>
                <Pressable onPress={() => void openMenu(item)} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Notification options" style={{ padding: 4 }}>
                  <Ellipsis size={20} color={colors.muted} />
                </Pressable>
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <RowLine inset={0} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState
                icon={Bell}
                title={filter === "unread" ? "No unread notifications" : "No notifications"}
                text="Your research requests, paper access updates, comments, and system alerts will appear here."
              />
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={colors.primary} style={{ padding: 20 }} />
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.5}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} tintColor={colors.primary} />}
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 12 },
  kindBig: { width: 54, height: 54, borderRadius: 27, alignItems: "center", justifyContent: "center" },
  kindSmall: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
});
