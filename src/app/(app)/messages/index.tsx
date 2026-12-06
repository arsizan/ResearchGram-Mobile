import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { IconButton, SearchField, UnderlineTabs } from "@/components/ui/Controls";
import { BellOff, FolderKanban, GitBranch, MessageCircle, SquarePen } from "@/components/ui/icons";
import { EmptyState, ErrorView, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { chooseAction, friendlyError, notify } from "@/lib/feedback";
import { formatChatTime } from "@/lib/format";
import {
  type ConversationDivision,
  type ConversationView,
  divisionLabel,
  lastMessagePreview,
  loadConnectedProfiles,
  loadConversations,
  otherMember,
  personName,
} from "@/lib/messages";
import { startDirectConversation } from "@/lib/requests";
import { supabase } from "@/lib/supabase";
import { uniqueChannel } from "@/lib/util";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Messages, like Messenger's chat list (the website's
 * /messages): Direct, Collaborations and Workspaces, unread chats in bold
 * with a count, muted chats with a bell, search, a new direct chat with a
 * connected researcher, and updates while the screen is open. Hold a chat
 * for its options.
 */

const DIVISIONS: { value: ConversationDivision; label: string }[] = [
  { value: "direct", label: "Direct" },
  { value: "collaboration", label: "Collaborations" },
  { value: "workspace_group", label: "Workspaces" },
];

export default function MessagesScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const { refreshCounts } = useCounts();
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [division, setDivision] = useState<ConversationDivision>("direct");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [starting, setStarting] = useState(false);
  const requestRef = useRef(0);
  const pickedDivision = useRef(false);
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    if (!userId) return false;
    const requestId = ++requestRef.current;
    const rows = await loadConversations(userId);
    if (requestId !== requestRef.current) return true;
    if (!rows) return false;
    setConversations(rows);
    setFailed(false);
    // Open on the kind of chat that has unread messages (once).
    if (!pickedDivision.current && rows.length > 0) {
      pickedDivision.current = true;
      const unread = rows.find((row) => row.unread_count > 0 && !row.muted);
      if (unread) setDivision(unread.conversation_type);
      else if (!rows.some((row) => row.conversation_type === "direct")) setDivision(rows[0].conversation_type);
    }
    return true;
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 400);
    };
    const channel = supabase
      .channel(uniqueChannel(`messages-list-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members" }, later)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, load]);

  // Again whenever the list comes back into view (after reading a chat).
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void load().then((ok) => {
        if (cancelled) return;
        if (ok) loadedOnce.current = true;
        else if (!loadedOnce.current) setFailed(true);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    refreshCounts();
    setRefreshing(false);
  };

  const unreadBy = useMemo(() => {
    const counts: Record<ConversationDivision, number> = { direct: 0, collaboration: 0, workspace_group: 0 };
    conversations.forEach((row) => {
      if (!row.muted && row.unread_count > 0) counts[row.conversation_type] += 1;
    });
    return counts;
  }, [conversations]);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return conversations
      .filter((row) => row.conversation_type === division)
      .filter((row) => !term || `${row.display_title} ${lastMessagePreview(row)}`.toLowerCase().includes(term));
  }, [conversations, division, search]);

  const newChat = async () => {
    if (starting) return;
    const people = await loadConnectedProfiles(userId);
    if (people.length === 0) {
      notify("Connect with researchers first. You can message the people you are connected with.", "info");
      return;
    }
    const choice = await chooseAction({
      title: "Start a direct chat",
      message: "Choose a connected researcher.",
      options: people.map((person) => ({ label: personName(person), value: person.id, hint: person.department || person.email || undefined })),
    });
    if (!choice) return;
    const existing = conversations.find((row) => row.conversation_type === "direct" && row.members.some((member) => member.user_id === choice));
    if (existing) {
      router.push(`/messages/${existing.id}`);
      return;
    }
    setStarting(true);
    const { id, error } = await startDirectConversation(choice);
    setStarting(false);
    if (!id) {
      notify(friendlyError(error, "Could not create direct chat."), "error");
      return;
    }
    router.push(`/messages/${id}`);
  };

  const toggleMute = async (conversation: ConversationView) => {
    const next = !conversation.muted;
    const setMuted = (muted: boolean) => setConversations((rows) => rows.map((row) => (row.id === conversation.id ? { ...row, muted } : row)));
    setMuted(next);
    const { error } = await supabase.from("conversation_members").update({ muted: next }).eq("conversation_id", conversation.id).eq("user_id", userId);
    if (error) {
      setMuted(!next);
      notify(friendlyError(error, "Could not change the chat's notifications."), "error");
      return;
    }
    notify(next ? "Chat muted. Its new messages no longer count in your unread badge." : "Chat unmuted.", "success");
    refreshCounts();
  };

  const openOptions = async (conversation: ConversationView) => {
    const other = otherMember(conversation, userId);
    const choice = await chooseAction({
      title: conversation.display_title,
      options: [
        { label: conversation.muted ? "Unmute chat" : "Mute chat", value: "mute" },
        ...(conversation.conversation_type === "direct" && other ? [{ label: "View profile", value: "profile" }] : []),
        ...(conversation.content_id ? [{ label: "Open post", value: "post" }] : []),
        ...(conversation.workspace_id ? [{ label: "Open workspace", value: "workspace" }] : []),
      ],
    });
    if (choice === "mute") await toggleMute(conversation);
    if (choice === "profile" && other) router.push(`/researchers/${other.user_id}`);
    if (choice === "post" && conversation.content_id) router.push(`/post/${conversation.content_id}`);
    if (choice === "workspace" && conversation.workspace_id) router.push(`/workspace/${conversation.workspace_id}`);
  };

  return (
    <Screen>
      <Header
        title="Messages"
        border={false}
        right={<IconButton icon={SquarePen} label="New chat" onPress={() => void newChat()} disabled={starting} />}
      />
      <View style={styles.top}>
        <SearchField value={search} onChangeText={setSearch} placeholder={`Search ${divisionLabel(division).toLowerCase()} conversations…`} />
      </View>
      <UnderlineTabs
        tabs={DIVISIONS.map((item) => ({ key: item.value, label: item.label, badge: unreadBy[item.value] || undefined }))}
        value={division}
        onChange={setDivision}
      />
      {loading ? (
        <LoadingView />
      ) : failed ? (
        <ErrorView text="Could not load your conversations." onRetry={() => void load().then((ok) => setFailed(!ok))} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(row) => row.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const other = otherMember(item, userId);
            const unread = item.unread_count > 0;
            const mine = item.last_message?.sender_id === userId;
            const preview = lastMessagePreview(item);
            return (
              <Pressable
                onPress={() => router.push(`/messages/${item.id}`)}
                onLongPress={() => void openOptions(item)}
                delayLongPress={350}
                accessibilityRole="button"
                accessibilityLabel={`${item.display_title}${unread ? `, ${item.unread_count} unread` : ""}`}
                accessibilityHint="Hold for chat options"
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
              >
                {item.conversation_type === "direct" ? (
                  <Avatar name={item.display_title} uri={other?.profile?.profile_pic_url} size={56} />
                ) : (
                  <View style={[styles.groupIcon, { backgroundColor: item.conversation_type === "collaboration" ? "#ede9fe" : colors.successSoft }]}>
                    {item.conversation_type === "collaboration" ? (
                      <GitBranch size={24} color="#6d28d9" />
                    ) : (
                      <FolderKanban size={24} color={colors.success} />
                    )}
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <T weight={unread ? "bold" : "semibold"} size={16} numberOfLines={1} style={{ flex: 1 }}>
                      {item.display_title}
                    </T>
                    <T size={12.5} color={unread && !item.muted ? colors.primary : colors.faint} weight={unread ? "semibold" : "regular"}>
                      {formatChatTime(item.last_message?.created_at || item.last_message_at)}
                    </T>
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                    <T size={14.5} color={unread ? colors.text : colors.muted} weight={unread ? "semibold" : "regular"} numberOfLines={1} style={{ flex: 1 }}>
                      {mine ? `You: ${preview}` : preview}
                    </T>
                    {item.muted ? <BellOff size={15} color={colors.faint} /> : null}
                    {unread ? (
                      <View style={[styles.badge, item.muted && { backgroundColor: colors.faint }]}>
                        <T weight="bold" size={11.5} color={colors.white}>
                          {item.unread_count > 99 ? "99+" : item.unread_count}
                        </T>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <RowLine inset={84} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState
                icon={MessageCircle}
                title={search ? "No conversations match your search" : `No ${divisionLabel(division).toLowerCase()} chats yet`}
                text={
                  division === "direct"
                    ? "Start a new chat with a connected researcher."
                    : division === "collaboration"
                      ? "Accepted collaboration requests will appear here."
                      : "Shared workspaces will appear here automatically."
                }
                actionLabel={division === "direct" && !search ? "Start a direct chat" : undefined}
                onAction={division === "direct" && !search ? () => void newChat() : undefined}
              />
            </View>
          }
          ListFooterComponent={<View style={{ height: 24 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} tintColor={colors.primary} />}
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 11 },
  groupIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
});
