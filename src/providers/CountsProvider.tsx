import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import { supabase } from "@/lib/supabase";
import { logDev, uniqueChannel } from "@/lib/util";

/*
 * 6 Dec 2026: the red numbers in the app (pending requests, unread
 * messages, unread notifications), the same queries as the website's top
 * bar (components/AppNav.tsx), kept up to date with Supabase Realtime and
 * whenever the app comes back to the screen.
 */

type Counts = {
  pendingRequests: number;
  unreadMessages: number;
  unreadNotifications: number;
  refreshCounts: () => void;
};

const CountsContext = createContext<Counts>({
  pendingRequests: 0,
  unreadMessages: 0,
  unreadNotifications: 0,
  refreshCounts: () => undefined,
});

export function CountsProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [pendingRequests, setPendingRequests] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const [research, profile, paper, summaries, notifications] = await Promise.all([
      supabase
        .from("research_requests")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", userId)
        .eq("status", "pending"),
      supabase
        .from("profile_requests")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", userId)
        .eq("status", "pending"),
      supabase
        .from("paper_access_requests")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", userId)
        .eq("status", "pending"),
      supabase.rpc("my_conversation_summaries"),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_id", userId)
        .eq("is_read", false),
    ]);
    if (research.error) logDev("COUNT RESEARCH REQUESTS ERROR:", research.error);
    if (profile.error) logDev("COUNT PROFILE REQUESTS ERROR:", profile.error);
    if (paper.error) logDev("COUNT PAPER REQUESTS ERROR:", paper.error);
    setPendingRequests((research.count || 0) + (profile.count || 0) + (paper.count || 0));

    if (summaries.error) {
      logDev("COUNT UNREAD MESSAGES ERROR:", summaries.error);
    } else {
      // Chats I muted do not count.
      const rows = (summaries.data || []) as { unread_count: number | string | null; muted?: boolean | null }[];
      setUnreadMessages(rows.reduce((total, row) => total + (row.muted ? 0 : Number(row.unread_count) || 0), 0));
    }

    if (notifications.error) logDev("COUNT NOTIFICATIONS ERROR:", notifications.error);
    else setUnreadNotifications(notifications.count || 0);
  }, [userId]);

  const refreshCounts = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void load();
    }, 400);
  }, [load]);

  useEffect(() => {
    if (!userId) return;
    void load();

    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshCounts();
    });

    const channel = supabase
      .channel(uniqueChannel(`app-counts-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "research_requests", filter: `receiver_id=eq.${userId}` }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "profile_requests", filter: `receiver_id=eq.${userId}` }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "paper_access_requests", filter: `owner_id=eq.${userId}` }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members", filter: `user_id=eq.${userId}` }, refreshCounts)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `recipient_id=eq.${userId}` }, refreshCounts)
      .subscribe();

    return () => {
      appState.remove();
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [userId, load, refreshCounts]);

  const value = useMemo(
    () => ({ pendingRequests, unreadMessages, unreadNotifications, refreshCounts }),
    [pendingRequests, unreadMessages, unreadNotifications, refreshCounts],
  );

  return <CountsContext value={value}>{children}</CountsContext>;
}

export function useCounts() {
  return use(CountsContext);
}
