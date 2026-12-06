import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";

import PostListView from "@/components/posts/PostListView";
import { usePostList } from "@/components/posts/usePostList";
import { Header, Screen } from "@/components/ui/Screen";
import { Hash, TrendingUp } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { POST_COLUMNS, type PostRow } from "@/lib/posts/loadPosts";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: posts tagged with one topic (the website's /topic?tag=...).
 * Only posts whose topics contain exactly this word are shown.
 */

const TOPIC_FETCH_LIMIT = 100;

export default function TopicScreen() {
  const { tag } = useLocalSearchParams<{ tag: string }>();
  const topic = (typeof tag === "string" ? tag : "").trim();
  const { userId, profile } = useSession();

  const fetchRows = useCallback(async () => {
    if (!topic) return { rows: [] as PostRow[], more: false };
    const { data, error } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .ilike("keywords", `%${topic}%`)
      .order("created_at", { ascending: false })
      .limit(TOPIC_FETCH_LIMIT);
    if (error) {
      logDev("TOPIC FETCH CONTENTS ERROR:", error);
      return { rows: null, more: false };
    }
    const wanted = topic.toLowerCase();
    const tagged = ((data || []) as unknown as PostRow[]).filter((item) =>
      (item.keywords || "")
        .split(/[,;]/)
        .map((keyword) => keyword.trim().toLowerCase())
        .includes(wanted),
    );
    return { rows: tagged, more: false };
  }, [topic]);

  const list = usePostList({
    userId: userId ?? "",
    fullName: profile?.full_name || "",
    fetchRows,
    pageSize: TOPIC_FETCH_LIMIT,
    maxPosts: TOPIC_FETCH_LIMIT,
  });

  const count = list.posts.length;

  return (
    <Screen>
      <Header title={topic ? `#${topic}` : "Topic"} />
      <PostListView
        list={list}
        userId={userId ?? ""}
        activeTag={topic}
        header={
          <View style={styles.head}>
            <View style={styles.hash}>
              <Hash size={24} color={colors.white} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <TrendingUp size={14} color={colors.primary} />
                <T weight="bold" size={11.5} color={colors.primary} uppercase tracking={1.2}>
                  Trending topic
                </T>
              </View>
              <T weight="bold" size={24} numberOfLines={1}>
                {topic || "Untitled topic"}
              </T>
              {!list.loading ? (
                <T size={14} color={colors.muted}>
                  {count} post{count === 1 ? "" : "s"} tagged with this topic
                </T>
              ) : null}
            </View>
          </View>
        }
        emptyTitle={topic ? "No posts for this topic yet" : "No topic selected"}
        emptyText={
          topic
            ? `There are no visible posts tagged with “${topic}” right now.`
            : "Pick a topic from a post to explore its posts."
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.sheet,
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  hash: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
});
