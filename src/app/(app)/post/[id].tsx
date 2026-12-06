import { useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Pressable, RefreshControl, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import ImageViewer from "@/components/ImageViewer";
import PostItem from "@/components/posts/PostItem";
import { usePostList } from "@/components/posts/usePostList";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState, ErrorView, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { FileText, MessageCircle, Send } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors, fonts, SECTION_GAP } from "@/constants/theme";
import { displayName, formatPostTime } from "@/lib/format";
import { POST_COLUMNS, type PostRow } from "@/lib/posts/loadPosts";
import type { Comment } from "@/lib/posts/types";
import { supabase } from "@/lib/supabase";
import { logDev, uniqueChannel } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: one post on its own screen (opened from the Feed, a profile,
 * a topic, a notification or a shared link): the whole post, its
 * discussion and a comment box at the bottom (the website shows the
 * comments under the post card). New comments by others appear live.
 */

function CommentRow({ comment, onOpenProfile }: { comment: Comment; onOpenProfile: (id: string) => void }) {
  const name = displayName(comment.profiles ?? null, "Researcher");
  return (
    <View style={styles.comment}>
      <Pressable onPress={() => onOpenProfile(comment.user_id)} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
        <Avatar name={name} uri={comment.profiles?.profile_pic_url} size={36} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14.5} leading={1.45}>
          <T weight="semibold" size={14.5} onPress={() => onOpenProfile(comment.user_id)}>
            {name}
          </T>
          {"  "}
          <T size={12.5} color={colors.faint}>
            {formatPostTime(comment.created_at)}
          </T>
        </T>
        <T size={15.5} leading={1.45} selectable style={{ marginTop: 2 }}>
          {comment.comment_text}
        </T>
      </View>
    </View>
  );
}

export default function PostScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const postId = typeof id === "string" ? id : "";
  const { userId, profile, email } = useSession();
  const fullName = profile?.full_name || "";
  const myName = displayName(profile ?? { email }, "You");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const listRef = useRef<FlatList<Comment>>(null);

  const fetchRows = useCallback(async () => {
    const { data, error } = await supabase.from("contents").select(POST_COLUMNS).eq("id", postId).limit(1);
    if (error) {
      logDev("FETCH POST ERROR:", error);
      return { rows: null, more: false };
    }
    return { rows: (data || []) as unknown as PostRow[], more: false };
  }, [postId]);

  // A post opened directly is shown even when it was hidden from the Feed.
  const list = usePostList({ userId: userId ?? "", fullName, fetchRows, pageSize: 1, maxPosts: 1, skipHidden: false, enabled: Boolean(postId) });
  const post = list.posts[0] ?? null;
  const { refresh } = list;

  // Comments by others appear while the screen is open.
  useEffect(() => {
    if (!postId || !userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(uniqueChannel(`post-live-${postId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "comments", filter: `content_id=eq.${postId}` }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void refresh(), 600);
      })
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [postId, userId, refresh]);

  const send = async () => {
    if (!post || sending || !draft.trim()) return;
    setSending(true);
    const ok = await list.actions.addComment(post, draft);
    setSending(false);
    if (ok) {
      setDraft("");
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 250);
    }
  };

  const openProfile = (personId: string) => {
    if (!personId) return;
    router.push(personId === userId ? "/profile" : `/researchers/${personId}`);
  };

  if (!postId) {
    return (
      <Screen>
        <Header title="Post" />
        <EmptyState icon={FileText} title="Post not found" text="This link does not lead to a post." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Post" subtitle={post?.profiles ? displayName(post.profiles) : undefined} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
        {list.loading ? (
          <LoadingView />
        ) : list.failed ? (
          <ErrorView text="Could not load this post." onRetry={() => void list.retry()} />
        ) : !post ? (
          <EmptyState
            icon={FileText}
            title="This post is not available"
            text="It may have been removed, or its author keeps it private."
            actionLabel="Back to Feed"
            onAction={() => router.replace("/feed")}
          />
        ) : (
          <>
            <FlatList
              ref={listRef}
              data={post.comments}
              keyExtractor={(comment) => comment.id}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                <View>
                  <PostItem
                    post={post}
                    userId={userId ?? ""}
                    actions={list.actions}
                    onViewImages={list.openViewer}
                    detail
                    onDiscuss={() => inputRef.current?.focus()}
                  />
                  <View style={{ height: SECTION_GAP }} />
                  <View style={styles.commentsHead}>
                    <T weight="semibold" size={16.5}>
                      Discussion
                    </T>
                    <T size={14} color={colors.muted}>
                      {post.comments.length === 1 ? "1 comment" : `${post.comments.length} comments`}
                    </T>
                  </View>
                </View>
              }
              renderItem={({ item }) => <CommentRow comment={item} onOpenProfile={openProfile} />}
              ListEmptyComponent={
                <View style={styles.noComments}>
                  <MessageCircle size={26} color={colors.faint} />
                  <T size={14.5} color={colors.muted} align="center">
                    No discussions yet. Be the first to comment.
                  </T>
                </View>
              }
              ListFooterComponent={<View style={{ height: 16, backgroundColor: colors.sheet }} />}
              refreshControl={
                <RefreshControl refreshing={list.refreshing} onRefresh={() => void list.pullToRefresh()} colors={[colors.primary]} tintColor={colors.primary} />
              }
              style={{ backgroundColor: colors.paper }}
              contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.paper }}
            />

            {/* Comment box */}
            <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
              <Avatar name={myName} uri={profile?.profile_pic_url} size={34} />
              <TextInput
                ref={inputRef}
                value={draft}
                onChangeText={setDraft}
                placeholder="Add a discussion comment…"
                placeholderTextColor={colors.faint}
                multiline
                maxLength={5000}
                selectionColor={colors.primary}
                accessibilityLabel="Add a discussion comment"
                style={styles.input}
              />
              <Pressable
                onPress={() => void send()}
                disabled={sending || !draft.trim()}
                accessibilityRole="button"
                accessibilityLabel="Post comment"
                style={[styles.send, (sending || !draft.trim()) && { opacity: 0.4 }]}
              >
                {sending ? <ActivityIndicator size="small" color={colors.white} /> : <Send size={18} color={colors.white} />}
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
      {list.viewer ? <ImageViewer images={list.viewer.images} startIndex={list.viewer.index} onClose={list.closeViewer} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  commentsHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    backgroundColor: colors.sheet,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  comment: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: colors.sheet,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  noComments: { alignItems: "center", gap: 8, backgroundColor: colors.sheet, paddingVertical: 32, paddingHorizontal: 24 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    backgroundColor: colors.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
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
});
