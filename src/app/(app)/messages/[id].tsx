import type { RealtimeChannel } from "@supabase/supabase-js";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";

import { Bubble, DayLabel } from "@/components/chat/ChatParts";
import { useVoiceNote } from "@/components/chat/useVoiceNote";
import ImageViewer, { type ViewerImage } from "@/components/ImageViewer";
import { Avatar } from "@/components/ui/Avatar";
import { IconButton } from "@/components/ui/Controls";
import { CircleStop, Ellipsis, FileText, FolderKanban, GitBranch, Mic, Paperclip, Pin, Send, Trash2, X } from "@/components/ui/icons";
import { EmptyState, ErrorView, goBack, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, fonts, hitSlop } from "@/constants/theme";
import { askText, chooseAction, confirmAction, friendlyError, isUnclearFailure, notify } from "@/lib/feedback";
import { openRemoteFile, pickDocuments, pickImage, uploadFile } from "@/lib/files";
import { formatDuration, formatFileSize } from "@/lib/format";
import {
  canEditMessage,
  CHAT_BUCKET,
  type ConversationView,
  divisionLabel,
  loadConversations,
  loadMessages,
  markConversationRead,
  MAX_VOICE_SECONDS,
  MESSAGE_PAGE_SIZE,
  type MessageRow,
  otherMember,
  personName,
  safeStorageName,
  withAttachmentUrls,
} from "@/lib/messages";
import { chatUploadProblem, IMAGE_TYPES, type PickedFile, storedType } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { enterConversation, leaveConversation } from "@/lib/push";
import { logDev, uniqueChannel } from "@/lib/util";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: one chat (the website's Messages, right side), like
 * Messenger: messages 30 at a time (older ones while scrolling up), new
 * ones live, "… is typing", pictures, files and voice messages, and on a
 * held message: Copy, Edit (own, first 5 minutes), Pin, Delete for me,
 * Delete for everyone (own). The database checks the same rules.
 */

type PendingFile = { file: PickedFile; kind: "image" | "file" };
type TypingUser = { user_id: string; name: string };

export default function ChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conversationId = typeof id === "string" ? id : "";
  const { userId, profile } = useSession();
  const { refreshCounts } = useCounts();

  const [conversation, setConversation] = useState<ConversationView | null>(null);
  const [missing, setMissing] = useState(false);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [pinned, setPinned] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const [typing, setTyping] = useState<TypingUser[]>([]);
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  const limitRef = useRef(MESSAGE_PAGE_SIZE);
  const requestRef = useRef(0);
  const shownRef = useRef(0);
  const typingChannelRef = useRef<RealtimeChannel | null>(null);
  const lastTypingSentRef = useRef(0);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const listRef = useRef<FlatList<MessageRow>>(null);
  const reportProblem = useCallback((message: string) => notify(message, "error"), []);
  const voice = useVoiceNote(reportProblem);

  // 6 Dec 2026: while this chat is on the screen its pushes show no banner,
  // and the ones already in the notification tray are cleared.
  useFocusEffect(
    useCallback(() => {
      if (!conversationId) return undefined;
      enterConversation(conversationId);
      return () => leaveConversation(conversationId);
    }, [conversationId]),
  );

  const loadChat = useCallback(async () => {
    if (!userId || !conversationId) return;
    const rows = await loadConversations(userId);
    if (!rows) return;
    const found = rows.find((row) => row.id === conversationId) ?? null;
    setConversation(found);
    setMissing(!found);
  }, [userId, conversationId]);

  const loadPage = useCallback(
    async (keepOnError = false) => {
      if (!userId || !conversationId) return;
      const requestId = ++requestRef.current;
      const result = await loadMessages(conversationId, limitRef.current);
      if (requestId <= shownRef.current) return;
      if (result.error) {
        if (!keepOnError && shownRef.current === 0) setFailed(true);
        return;
      }
      shownRef.current = requestId;
      setMessages(result.messages);
      setPinned(result.pinned);
      setHasOlder(result.hasOlder);
      setFailed(false);
      await markConversationRead(conversationId, userId);
      refreshCounts();
    },
    [userId, conversationId, refreshCounts],
  );

  useEffect(() => {
    if (!userId || !conversationId) return;
    let cancelled = false;
    limitRef.current = MESSAGE_PAGE_SIZE;
    void Promise.all([loadChat(), loadPage()]).then(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, conversationId, loadChat, loadPage]);

  // New, edited, pinned and deleted messages while the chat is open; again when the app comes back.
  useEffect(() => {
    if (!userId || !conversationId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void loadPage(true), 250);
    };
    const channel = supabase
      .channel(uniqueChannel(`chat-db-${conversationId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` }, later)
      .subscribe();
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") later();
    });
    return () => {
      if (timer) clearTimeout(timer);
      appState.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, conversationId, loadPage]);

  // "… is typing" (the same signal as the website, so both see each other).
  useEffect(() => {
    if (!userId || !conversationId) return;
    const timers = typingTimers.current;
    const channel = supabase
      .channel(`typing-${conversationId}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload || payload.user_id === userId || payload.conversation_id !== conversationId) return;
        const person: TypingUser = { user_id: String(payload.user_id), name: String(payload.name || "Someone") };
        setTyping((current) => [...current.filter((item) => item.user_id !== person.user_id), person]);
        if (timers[person.user_id]) clearTimeout(timers[person.user_id]);
        timers[person.user_id] = setTimeout(() => {
          setTyping((current) => current.filter((item) => item.user_id !== person.user_id));
        }, 2200);
      })
      .subscribe();
    typingChannelRef.current = channel;
    return () => {
      Object.values(timers).forEach((timer) => clearTimeout(timer));
      typingChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [userId, conversationId]);

  const sendTypingSignal = () => {
    const now = Date.now();
    if (!typingChannelRef.current || now - lastTypingSentRef.current < 900) return;
    lastTypingSentRef.current = now;
    void typingChannelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { conversation_id: conversationId, user_id: userId, name: profile?.full_name || personName(null) },
    });
  };

  const loadOlder = async () => {
    if (!hasOlder || loadingOlder) return;
    setLoadingOlder(true);
    limitRef.current += MESSAGE_PAGE_SIZE;
    await loadPage(true);
    setLoadingOlder(false);
  };

  const attach = async () => {
    if (sending) return;
    const choice = await chooseAction({
      title: "Add to the message",
      options: [
        { label: "Photo", value: "photo", hint: "From your gallery" },
        { label: "File", value: "file", hint: "PDF, document, slides, data… (up to 25 MB)" },
      ],
    });
    let file: PickedFile | null = null;
    if (choice === "photo") file = await pickImage();
    if (choice === "file") [file] = await pickDocuments({ multiple: false });
    if (!file) return;
    const problem = chatUploadProblem(file);
    if (problem) {
      notify(problem, "error");
      return;
    }
    await voice.cancel();
    voice.discard();
    setPendingFile({ file, kind: IMAGE_TYPES.includes(file.mimeType) ? "image" : "file" });
  };

  const startVoice = async () => {
    if (await voice.start()) setPendingFile(null);
  };

  const send = async () => {
    if (!userId || !conversationId || sending) return;
    if (voice.recording || voice.starting) {
      notify("Stop the recording first.", "info");
      return;
    }
    const body = text.trim();
    const fileToSend = pendingFile;
    const voiceToSend = voice.note;
    if (!body && !fileToSend && !voiceToSend) return;

    // A text message shows at once; files show after they are saved.
    const temp: MessageRow | null =
      fileToSend || voiceToSend
        ? null
        : {
            id: `temp-${Date.now()}`,
            conversation_id: conversationId,
            sender_id: userId,
            body,
            read_at: null,
            is_deleted: false,
            created_at: new Date().toISOString(),
          };
    if (temp) setMessages((current) => [...current, temp]);
    setText("");
    setSending(true);
    let uploadedPath = "";
    let failure: unknown = null;
    try {
      let attachment: Record<string, string | number> = {};
      const stamp = Date.now();
      if (fileToSend) {
        const type = storedType(fileToSend.file.mimeType, { allowAudio: true });
        const path = `${conversationId}/${userId}/${stamp}-${safeStorageName(fileToSend.file.name)}`;
        const bytes = await uploadFile(CHAT_BUCKET, path, fileToSend.file, type);
        uploadedPath = path;
        attachment = {
          attachment_path: path,
          attachment_name: fileToSend.file.name.slice(0, 255) || "file",
          attachment_type: type,
          attachment_size: fileToSend.file.size || bytes,
          attachment_kind: fileToSend.kind,
        };
      } else if (voiceToSend) {
        const path = `${conversationId}/${userId}/${stamp}-voice.${voiceToSend.mimeType === "audio/mp4" ? "m4a" : "webm"}`;
        const bytes = await uploadFile(
          CHAT_BUCKET,
          path,
          { uri: voiceToSend.uri, name: voiceToSend.name, mimeType: voiceToSend.mimeType, size: voiceToSend.size },
          voiceToSend.mimeType,
        );
        uploadedPath = path;
        attachment = {
          attachment_path: path,
          attachment_name: "Voice message",
          attachment_type: voiceToSend.mimeType,
          attachment_size: voiceToSend.size || bytes,
          attachment_kind: "voice",
          attachment_duration_seconds: voiceToSend.seconds,
        };
      }
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: userId,
        body: body || null,
        message_text: body || null,
        is_deleted: false,
        ...attachment,
      });
      if (error) throw error;
    } catch (error) {
      failure = error;
    }

    // No answer from the server: the message may be saved anyway; its file then stays.
    let keepUpload = false;
    if (failure && uploadedPath && isUnclearFailure(failure)) {
      const { data: saved, error: checkError } = await supabase.from("messages").select("id").eq("attachment_path", uploadedPath).limit(1);
      if (checkError) keepUpload = true;
      else if (saved && saved.length > 0) failure = null;
    }
    setSending(false);
    if (failure) {
      logDev("SEND MESSAGE ERROR:", failure);
      const message = (failure as { message?: string } | null)?.message || "";
      const code = String((failure as { code?: unknown } | null)?.code ?? "");
      notify(
        code === "42501" || message.includes("row-level security") ? "You can no longer send messages in this chat." : friendlyError(failure, "Could not send the message."),
        "error",
      );
      if (temp) setMessages((current) => current.filter((row) => row.id !== temp.id));
      setText((current) => (current.trim() ? current : body));
      if (uploadedPath && !keepUpload) await supabase.storage.from(CHAT_BUCKET).remove([uploadedPath]);
      return;
    }
    if (fileToSend) setPendingFile((current) => (current === fileToSend ? null : current));
    if (voiceToSend) voice.discard();
    await loadPage(true);
  };

  const editMessage = useCallback(async (message: MessageRow) => {
    const next = await askText({ title: "Edit message", initial: message.body || "", confirmLabel: "Save", multiline: true, maxLength: 5000 });
    if (next === null) return;
    const body = next.trim();
    if (!body || body === message.body) return;
    if (!canEditMessage(message, userId)) {
      notify("A message can only be edited in the first 5 minutes.", "info");
      return;
    }
    const { error } = await supabase.rpc("edit_message", { p_message_id: message.id, p_body: body });
    if (error) {
      logDev("EDIT MESSAGE ERROR:", error);
      notify(friendlyError(error, "Could not edit the message."), "error");
      return;
    }
    const edit = (row: MessageRow) => (row.id === message.id ? { ...row, body, edited_at: new Date().toISOString() } : row);
    setMessages((rows) => rows.map(edit));
    setPinned((rows) => rows.map(edit));
    await loadPage(true);
  }, [userId, loadPage]);

  const deleteMessage = useCallback(async (message: MessageRow, forEveryone: boolean) => {
    const confirmed = await confirmAction(
      forEveryone
        ? {
            title: "Delete for everyone?",
            message: "This message will be removed for everyone in this chat. This cannot be undone.",
            confirmLabel: "Delete for everyone",
            tone: "danger",
          }
        : {
            title: "Delete for you?",
            message: "This message will be removed from this chat for you only. The others in the chat will still see it.",
            confirmLabel: "Delete for me",
            tone: "danger",
          },
    );
    if (!confirmed) return;
    const { data, error } = forEveryone
      ? await supabase.rpc("delete_message_for_everyone", { p_message_id: message.id })
      : await supabase.rpc("hide_message_for_me", { p_message_id: message.id });
    if (error) {
      logDev("DELETE MESSAGE ERROR:", error);
      notify(friendlyError(error, "Could not delete the message."), "error");
      return;
    }
    setMessages((rows) => rows.filter((row) => row.id !== message.id));
    setPinned((rows) => rows.filter((row) => row.id !== message.id));
    notify(forEveryone ? "Message deleted for everyone." : "Message deleted for you.", "success");
    // The database returns the attachment's path; the file is removed too.
    if (forEveryone && typeof data === "string" && data) {
      const { error: removeError } = await supabase.storage.from(CHAT_BUCKET).remove([data]);
      if (removeError) logDev("REMOVE MESSAGE FILE ERROR:", removeError);
    }
    await loadPage(true);
  }, [loadPage]);

  const togglePin = useCallback(async (message: MessageRow) => {
    const pin = !message.pinned_at;
    const { error } = await supabase.rpc("set_message_pinned", { p_message_id: message.id, p_pinned: pin });
    if (error) {
      logDev("PIN MESSAGE ERROR:", error);
      notify(friendlyError(error, pin ? "Could not pin the message." : "Could not unpin the message."), "error");
      return;
    }
    const pinnedAt = pin ? new Date().toISOString() : null;
    setMessages((rows) => rows.map((row) => (row.id === message.id ? { ...row, pinned_at: pinnedAt } : row)));
    setPinned((rows) => {
      const others = rows.filter((row) => row.id !== message.id);
      return pin ? [...others, { ...message, pinned_at: pinnedAt }] : others;
    });
    await loadPage(true);
  }, [loadPage]);

  const openMessageMenu = useCallback(
    async (message: MessageRow) => {
      const mine = message.sender_id === userId;
      const choice = await chooseAction({
        options: [
          ...(message.body ? [{ label: "Copy text", value: "copy" }] : []),
          ...(canEditMessage(message, userId) ? [{ label: "Edit", value: "edit" }] : []),
          { label: message.pinned_at ? "Unpin" : "Pin", value: "pin" },
          { label: "Delete for me", value: "hide", tone: "danger" as const },
          ...(mine ? [{ label: "Delete for everyone", value: "delete", tone: "danger" as const }] : []),
        ],
      });
      if (choice === "copy" && message.body) {
        await Clipboard.setStringAsync(message.body);
        notify("Copied.", "success");
      }
      if (choice === "edit") await editMessage(message);
      if (choice === "pin") await togglePin(message);
      if (choice === "hide") await deleteMessage(message, false);
      if (choice === "delete") await deleteMessage(message, true);
    },
    [userId, editMessage, togglePin, deleteMessage],
  );

  const openImage = useCallback(
    async (message: MessageRow) => {
      const images = messages
        .filter((row) => row.attachment_kind === "image" && row.attachment_url)
        .map((row) => ({ url: row.attachment_url as string, name: row.attachment_name || "Picture", mimeType: row.attachment_type || "image/jpeg" }));
      let index = images.findIndex((image) => image.url === message.attachment_url);
      if (index < 0) {
        const again = await fresh(message);
        if (!again.attachment_url) {
          notify("This picture is not available.", "error");
          return;
        }
        images.push({ url: again.attachment_url, name: again.attachment_name || "Picture", mimeType: again.attachment_type || "image/jpeg" });
        index = images.length - 1;
      }
      setViewer({ images, index });
    },
    [messages],
  );

  const openFile = useCallback(async (message: MessageRow) => {
    const again = message.attachment_url ? message : await fresh(message);
    await openRemoteFile(again.attachment_url || "", again.attachment_name || "file", again.attachment_type);
  }, []);

  const openProfile = useCallback((personId: string) => router.push(personId === userId ? "/profile" : `/researchers/${personId}`), [router, userId]);

  const toggleMute = async () => {
    if (!conversation) return;
    const next = !conversation.muted;
    setConversation({ ...conversation, muted: next });
    const { error } = await supabase.from("conversation_members").update({ muted: next }).eq("conversation_id", conversation.id).eq("user_id", userId);
    if (error) {
      setConversation({ ...conversation, muted: !next });
      notify(friendlyError(error, "Could not change the chat's notifications."), "error");
      return;
    }
    notify(next ? "Chat muted. Its new messages no longer count in your unread badge." : "Chat unmuted.", "success");
    refreshCounts();
  };

  const other = otherMember(conversation, userId);
  const openChatOptions = async () => {
    if (!conversation) return;
    const choice = await chooseAction({
      title: conversation.display_title,
      options: [
        { label: conversation.muted ? "Unmute chat" : "Mute chat", value: "mute" },
        ...(conversation.conversation_type === "direct" && other ? [{ label: "View profile", value: "profile" }] : []),
        ...(conversation.content_id ? [{ label: "Open post", value: "post" }] : []),
        ...(conversation.workspace_id ? [{ label: "Open workspace", value: "workspace" }] : []),
      ],
    });
    if (choice === "mute") await toggleMute();
    if (choice === "profile" && other) openProfile(other.user_id);
    if (choice === "post" && conversation.content_id) router.push(`/post/${conversation.content_id}`);
    if (choice === "workspace" && conversation.workspace_id) router.push(`/workspace/${conversation.workspace_id}`);
  };

  // The list is drawn upside down (newest at the bottom, where the box is).
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);

  const showPinned = async () => {
    const choice = await chooseAction({
      title: `Pinned messages (${pinned.length})`,
      options: [...pinned].reverse().map((row) => ({
        label: row.body?.slice(0, 120) || row.attachment_name || "Attachment",
        value: row.id,
        hint: `${personName(conversation?.members.find((member) => member.user_id === row.sender_id)?.profile)}${row.created_at ? ` · ${new Date(row.created_at).toLocaleDateString()}` : ""}`,
      })),
    });
    if (!choice) return;
    const index = newestFirst.findIndex((row) => row.id === choice);
    if (index < 0) {
      notify("This message is further up. Scroll up to load older messages.", "info");
      return;
    }
    listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
  };

  const group = conversation ? conversation.conversation_type !== "direct" : false;
  const profiles = useMemo(() => {
    const map: Record<string, NonNullable<ConversationView["members"][number]["profile"]>> = {};
    conversation?.members.forEach((member) => {
      if (member.profile) map[member.user_id] = member.profile;
    });
    return map;
  }, [conversation]);
  const lastMineId = useMemo(() => [...messages].reverse().find((row) => row.sender_id === userId)?.id, [messages, userId]);

  const subtitle = (() => {
    if (typing.length > 0) return typing.length === 1 ? `${typing[0].name} is typing…` : `${typing.length} people are typing…`;
    if (!conversation) return "";
    if (conversation.conversation_type === "direct") return other?.profile?.department || other?.profile?.email || "Direct chat";
    return `${divisionLabel(conversation.conversation_type)} · ${conversation.members.length} member${conversation.members.length === 1 ? "" : "s"}`;
  })();

  const title = conversation?.display_title || "Chat";
  const headerLeft = conversation ? (
    conversation.conversation_type === "direct" ? (
      <Pressable onPress={() => other && openProfile(other.user_id)} accessibilityRole="button" accessibilityLabel={`${title}'s profile`} style={{ marginRight: 6 }}>
        <Avatar name={title} uri={other?.profile?.profile_pic_url} size={38} />
      </Pressable>
    ) : (
      <View style={[styles.groupIcon, { backgroundColor: conversation.conversation_type === "collaboration" ? "#ede9fe" : colors.successSoft }]}>
        {conversation.conversation_type === "collaboration" ? <GitBranch size={19} color="#6d28d9" /> : <FolderKanban size={19} color={colors.success} />}
      </View>
    )
  ) : undefined;

  if (!conversationId || (missing && !loading)) {
    return (
      <Screen>
        <Header title="Chat" onBack={() => goBack("/messages")} />
        <EmptyState
          icon={X}
          title="This chat is not available"
          text="You are not a member of this chat, or it no longer exists."
          actionLabel="Back to Messages"
          onAction={() => router.replace("/messages")}
        />
      </Screen>
    );
  }

  const canSend = Boolean(text.trim() || pendingFile || voice.note) && !voice.recording && !voice.starting;

  return (
    <Screen style={{ backgroundColor: colors.sheet }}>
      <Header
        title={title}
        subtitle={subtitle}
        onBack={() => goBack("/messages")}
        left={headerLeft}
        right={<IconButton icon={Ellipsis} label="Chat options" onPress={() => void openChatOptions()} disabled={!conversation} />}
      />

      {pinned.length > 0 ? (
        <Pressable onPress={() => void showPinned()} accessibilityRole="button" style={({ pressed }) => [styles.pinned, pressed && { backgroundColor: colors.orbitSoft }]}>
          <Pin size={15} color={colors.orbitInk} />
          <T size={13.5} numberOfLines={1} style={{ flex: 1 }}>
            <T weight="semibold" size={13.5} color={colors.orbitInk}>
              {pinned.length === 1 ? "Pinned: " : `${pinned.length} pinned · `}
            </T>
            {pinned[pinned.length - 1]?.body || pinned[pinned.length - 1]?.attachment_name || "Attachment"}
          </T>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {loading ? (
          <LoadingView />
        ) : failed ? (
          <ErrorView text="Could not load the messages." onRetry={() => void loadPage()} />
        ) : (
          <FlatList
            ref={listRef}
            data={newestFirst}
            inverted
            keyExtractor={(row) => row.id}
            keyboardShouldPersistTaps="handled"
            onScrollToIndexFailed={({ index }) => {
              setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 }), 300);
            }}
            renderItem={({ item, index }) => {
              const older = newestFirst[index + 1];
              const newer = newestFirst[index - 1];
              const mine = item.sender_id === userId;
              const firstOfRun = !older || older.sender_id !== item.sender_id || !sameDay(older.created_at, item.created_at);
              const lastOfRun = !newer || newer.sender_id !== item.sender_id || !sameDay(newer.created_at, item.created_at);
              const seen = mine && item.id === lastMineId && Boolean(item.read_at) && !group;
              return (
                <View>
                  {!older || !sameDay(older.created_at, item.created_at) ? <DayLabel iso={item.created_at} /> : null}
                  <Bubble
                    message={item}
                    mine={mine}
                    sender={profiles[item.sender_id] ?? null}
                    showName={firstOfRun}
                    showAvatar={lastOfRun}
                    group={group}
                    seen={seen}
                    onLongPress={(message) => void openMessageMenu(message)}
                    onOpenImage={(message) => void openImage(message)}
                    onOpenFile={(message) => void openFile(message)}
                    onOpenProfile={openProfile}
                  />
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={{ paddingTop: 40 }}>
                <EmptyState
                  icon={Send}
                  title="No messages yet"
                  text={conversation?.conversation_type === "direct" ? `Say hello to ${title}.` : "Write the first message to the group."}
                />
              </View>
            }
            ListHeaderComponent={<View style={{ height: 8 }} />}
            ListFooterComponent={
              loadingOlder ? (
                <ActivityIndicator color={colors.primary} style={{ padding: 16 }} />
              ) : hasOlder ? (
                <T weight="semibold" size={14} color={colors.primary} align="center" onPress={() => void loadOlder()} style={{ padding: 16 }}>
                  Load older messages
                </T>
              ) : (
                <View style={{ height: 12 }} />
              )
            }
            onEndReached={() => void loadOlder()}
            onEndReachedThreshold={0.3}
            maintainVisibleContentPosition={{ minIndexForVisible: 1, autoscrollToTopThreshold: 120 }}
          />
        )}

        {/* Typing */}
        {typing.length > 0 ? (
          <T size={12.5} color={colors.muted} italic style={{ paddingHorizontal: 16, paddingBottom: 4 }}>
            {typing.length === 1 ? `${typing[0].name} is typing…` : `${typing.map((person) => person.name).join(", ")} are typing…`}
          </T>
        ) : null}

        {/* What goes with the next message */}
        {pendingFile ? (
          <View style={styles.pending}>
            {pendingFile.kind === "image" ? (
              <Image source={{ uri: pendingFile.file.uri }} style={styles.pendingImage} contentFit="cover" />
            ) : (
              <View style={[styles.pendingImage, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                <FileText size={22} color={colors.primary} />
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <T weight="semibold" size={14} numberOfLines={1}>
                {pendingFile.file.name}
              </T>
              <T size={12.5} color={colors.muted}>
                {formatFileSize(pendingFile.file.size)}
              </T>
            </View>
            <Pressable onPress={() => setPendingFile(null)} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Remove attachment">
              <X size={20} color={colors.muted} />
            </Pressable>
          </View>
        ) : null}
        {voice.note && !voice.recording ? (
          <View style={styles.pending}>
            <View style={[styles.pendingImage, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
              <Mic size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight="semibold" size={14}>
                Voice message
              </T>
              <T size={12.5} color={colors.muted}>
                {formatDuration(voice.note.seconds)}
              </T>
            </View>
            <Pressable onPress={voice.discard} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Remove voice message">
              <Trash2 size={19} color={colors.danger} />
            </Pressable>
          </View>
        ) : null}

        {/* The message box */}
        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          {voice.recording ? (
            <>
              <Pressable onPress={() => void voice.cancel()} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Cancel recording" style={styles.roundButton}>
                <Trash2 size={21} color={colors.danger} />
              </Pressable>
              <View style={styles.recording}>
                <View style={styles.redDot} />
                <T weight="semibold" size={15} color={colors.dangerInk}>
                  {formatDuration(voice.seconds)} / {formatDuration(MAX_VOICE_SECONDS)}
                </T>
                <T size={13.5} color={colors.muted} style={{ flex: 1 }} numberOfLines={1}>
                  Recording…
                </T>
              </View>
              <Pressable onPress={() => void voice.stop()} accessibilityRole="button" accessibilityLabel="Stop recording" style={[styles.send, { backgroundColor: colors.danger }]}>
                <CircleStop size={20} color={colors.white} />
              </Pressable>
            </>
          ) : (
            <>
              <Pressable onPress={() => void attach()} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Add attachment" style={styles.roundButton} disabled={sending}>
                <Paperclip size={21} color={colors.primary} />
              </Pressable>
              <TextInput
                value={text}
                onChangeText={(value) => {
                  setText(value);
                  if (value.trim()) sendTypingSignal();
                }}
                placeholder={pendingFile || voice.note ? "Add a message (optional)…" : "Write a message…"}
                placeholderTextColor={colors.faint}
                multiline
                maxLength={5000}
                selectionColor={colors.primary}
                accessibilityLabel="Message"
                style={styles.input}
              />
              {canSend || sending ? (
                <Pressable onPress={() => void send()} disabled={sending} accessibilityRole="button" accessibilityLabel="Send message" style={[styles.send, sending && { opacity: 0.6 }]}>
                  {sending ? <ActivityIndicator size="small" color={colors.white} /> : <Send size={18} color={colors.white} />}
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => void startVoice()}
                  disabled={voice.starting}
                  accessibilityRole="button"
                  accessibilityLabel="Record a voice message"
                  style={[styles.send, { backgroundColor: colors.primarySoft }]}
                >
                  {voice.starting ? <ActivityIndicator size="small" color={colors.primary} /> : <Mic size={20} color={colors.primary} />}
                </Pressable>
              )}
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      {viewer ? <ImageViewer images={viewer.images} startIndex={viewer.index} onClose={() => setViewer(null)} /> : null}
    </Screen>
  );
}

/** The message with a new link to its file (links last an hour). */
async function fresh(message: MessageRow) {
  return (await withAttachmentUrls([message]))[0];
}

function sameDay(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false;
  return new Date(a).toDateString() === new Date(b).toDateString();
}

const styles = StyleSheet.create({
  groupIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", marginRight: 6 },
  pinned: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.sheet,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.lineStrong,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  pending: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 12,
    marginBottom: 6,
    borderRadius: 14,
    backgroundColor: colors.fill,
    padding: 8,
  },
  pendingImage: { width: 48, height: 48, borderRadius: 10 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    backgroundColor: colors.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  roundButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 130,
    borderRadius: 20,
    backgroundColor: colors.fill,
    paddingHorizontal: 16,
    paddingTop: 9,
    paddingBottom: 9,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  recording: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, height: 40, borderRadius: 20, backgroundColor: colors.dangerSoft, paddingHorizontal: 14 },
  redDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
});
