import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import PostListView from "@/components/posts/PostListView";
import { usePostList } from "@/components/posts/usePostList";
import TopBar from "@/components/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { ProgressBar } from "@/components/ui/Controls";
import { CircleHelp, Database, ImagePlus, Megaphone, ScrollText, X } from "@/components/ui/icons";
import { Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, hitSlop } from "@/constants/theme";
import { displayName } from "@/lib/format";
import { POST_COLUMNS, type PostRow } from "@/lib/posts/loadPosts";
import { profileCompletion } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev, uniqueChannel } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: the Feed (the website's /feed): the box to write a post with
 * four shortcuts under it, the reminder to complete an unfinished profile,
 * then the newest posts, 50 at a time up to 150, kept fresh with Realtime.
 */

const PAGE_SIZE = 50;
const MAX_POSTS = 150;

// The reminder closes until the app is closed (the website: until the tab closes).
let reminderClosed = false;

const QUICK_TYPES = [
  { value: "preprint", label: "Paper", icon: ScrollText, color: colors.primary },
  { value: "dataset", label: "Dataset", icon: Database, color: colors.success },
  { value: "question", label: "Question", icon: CircleHelp, color: colors.orbit },
  { value: "opportunity", label: "Opportunity", icon: Megaphone, color: "#be123c" },
];

export default function FeedScreen() {
  const router = useRouter();
  const { userId, profile, email } = useSession();
  const name = displayName(profile ?? { email }, "You");
  const [hideReminder, setHideReminder] = useState(reminderClosed);
  const completion = profileCompletion(profile);

  const fetchRows = useCallback(async (limit: number) => {
    const { data, error } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (error) {
      logDev("FETCH FEED ERROR:", error);
      return { rows: null, more: false };
    }
    const rows = (data || []) as PostRow[];
    return { rows: rows.slice(0, limit), more: rows.length > limit };
  }, []);

  const list = usePostList({ userId, fullName: profile?.full_name || "", fetchRows, pageSize: PAGE_SIZE, maxPosts: MAX_POSTS });
  const { refresh } = list;

  // New posts, comments, files and co-authors appear by themselves.
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 800);
    };
    const channel = supabase
      .channel(uniqueChannel(`feed-live-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "contents" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "comments" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "content_attachments" }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "content_authors" }, later)
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  const showReminder = !hideReminder && completion.score < 100 && completion.missing.length > 0;
  const onlyPhoto = completion.missing.length === 1 && completion.missing[0] === "Profile photo";

  const header = (
    <View>
      {showReminder ? (
        <View style={styles.reminder}>
          <View style={{ flex: 1, gap: 6 }}>
            <T weight="semibold" size={16}>
              Complete your profile · {completion.score}%
            </T>
            <ProgressBar value={completion.score} />
            <T size={14} color={colors.muted} numberOfLines={2}>
              Missing: {completion.missing.slice(0, 3).join(", ")}
              {completion.missing.length > 3 ? ` and ${completion.missing.length - 3} more` : ""}
            </T>
            <T
              weight="semibold"
              size={15}
              color={colors.primary}
              onPress={() => router.push(onlyPhoto ? "/profile" : "/onboarding")}
              accessibilityRole="link"
            >
              {onlyPhoto ? "Add a profile photo" : "Finish your profile"}
            </T>
          </View>
          <Pressable
            onPress={() => {
              reminderClosed = true;
              setHideReminder(true);
            }}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel="Close the reminder"
          >
            <X size={20} color={colors.muted} />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.composer}>
        <View style={styles.composerRow}>
          <Pressable onPress={() => router.push("/profile")} accessibilityRole="button" accessibilityLabel="Your profile">
            <Avatar name={name} uri={profile?.profile_pic_url} size={42} />
          </Pressable>
          <Pressable
            onPress={() => router.push("/compose")}
            accessibilityRole="button"
            accessibilityLabel="Create a post"
            style={({ pressed }) => [styles.composerInput, pressed && { backgroundColor: colors.fill }]}
          >
            <T size={15.5} color={colors.muted} numberOfLines={1}>
              Share a research update, paper or question…
            </T>
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: "/compose", params: { pick: "image" } })}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel="Post a picture or file"
          >
            <ImagePlus size={24} color={colors.success} />
          </Pressable>
        </View>
        <View style={styles.quickRow}>
          {QUICK_TYPES.map(({ value, label, icon: Icon, color }) => (
            <Pressable
              key={value}
              onPress={() => router.push({ pathname: "/compose", params: { type: value } })}
              accessibilityRole="button"
              accessibilityLabel={`Share a ${label.toLowerCase()}`}
              style={({ pressed }) => [styles.quick, pressed && { backgroundColor: colors.fill }]}
            >
              <Icon size={18} color={color} />
              <T weight="medium" size={13.5} color={colors.muted} numberOfLines={1}>
                {label}
              </T>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <Screen>
      <TopBar />
      <PostListView
        list={list}
        userId={userId}
        header={header}
        emptyTitle="No posts in your feed yet"
        emptyText="Be the first to share research with your community."
        emptyAction={{ label: "Write a post", onPress: () => router.push("/compose") }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  reminder: {
    flexDirection: "row",
    gap: 12,
    backgroundColor: colors.orbitSoft,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#f6d8b0",
  },
  composer: {
    backgroundColor: colors.sheet,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  composerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10 },
  composerInput: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  quickRow: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  quick: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 11 },
});
