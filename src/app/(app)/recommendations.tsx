import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button, SelectField } from "@/components/ui/Controls";
import { Lightbulb, Target } from "@/components/ui/icons";
import { EmptyState, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { chooseAction, friendlyError, notify } from "@/lib/feedback";
import { capitalize, displayName, formatLabel } from "@/lib/format";
import { createNotification } from "@/lib/notifications";
import { fetchReadableTexts } from "@/lib/posts/loadPosts";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Find collaborators (the website's /recommendations): pick one
 * of your posts, see the members whose skills, interests and department
 * match it best (recommend_collaborators), and send a collaboration
 * request.
 */

type Post = { id: string; title: string | null; post_type: string | null; created_at: string | null; content: string | null };
type Row = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
  score: number | string;
  matched_keywords: string[] | null;
  skill_keywords: string[] | null;
  same_department: boolean;
  detailed_bio: boolean;
};
type ExistingRequest = { id: string; receiver_id: string; status: string };

function reasonsFor(row: Row) {
  const reasons: string[] = [];
  const matched = row.matched_keywords || [];
  const skills = row.skill_keywords || [];
  if (matched.length > 0) reasons.push(`Matches research keywords: ${matched.slice(0, 5).join(", ")}`);
  if (skills.length > 0) reasons.push(`Relevant skills/interests: ${skills.slice(0, 4).join(", ")}`);
  if (row.same_department) reasons.push(`Same department: ${row.department}`);
  if (row.detailed_bio) reasons.push("Has a detailed research profile");
  if (reasons.length === 0) reasons.push("General researcher profile; add more skills/interests for better matching");
  return reasons;
}

export default function RecommendationsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ postId?: string }>();
  const { userId } = useSession();
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<Post[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [profileCount, setProfileCount] = useState(0);
  const [rows, setRows] = useState<{ postId: string; rows: Row[] }>({ postId: "", rows: [] });
  const [requests, setRequests] = useState<{ postId: string; list: ExistingRequest[] }>({ postId: "", list: [] });
  const [requestingId, setRequestingId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase
        .from("contents")
        .select("id, user_id, title, post_type, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) {
        logDev("RECOMMENDATION POSTS ERROR:", error);
        notify(friendlyError(error, "Could not load your posts."), "error");
      }
      const list = (data || []) as Omit<Post, "content">[];
      const texts = (await fetchReadableTexts(list.map((post) => post.id))) ?? {};
      const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).neq("id", userId);
      if (cancelled) return;
      const withTexts = list.map((post) => ({ ...post, content: texts[post.id] ?? null }));
      setPosts(withTexts);
      setProfileCount(count || 0);
      const wanted = typeof params.postId === "string" ? params.postId : "";
      setSelectedId(withTexts.find((post) => post.id === wanted)?.id || withTexts[0]?.id || "");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, params.postId]);

  useEffect(() => {
    if (!userId || !selectedId) return;
    let cancelled = false;
    const postId = selectedId;
    void (async () => {
      const [recommended, sent] = await Promise.all([
        supabase.rpc("recommend_collaborators", { post_id: postId, max_results: 12 }),
        supabase.from("research_requests").select("id, receiver_id, status").eq("content_id", postId).eq("requester_id", userId).eq("request_type", "collaboration"),
      ]);
      if (cancelled) return;
      if (recommended.error) {
        logDev("RECOMMEND COLLABORATORS ERROR:", recommended.error);
        notify(friendlyError(recommended.error, "Could not load recommendations."), "error");
      }
      if (sent.error) logDev("RECOMMENDATION REQUESTS ERROR:", sent.error);
      setRows({ postId, rows: (recommended.data || []) as Row[] });
      setRequests({ postId, list: (sent.data || []) as ExistingRequest[] });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, selectedId]);

  const selected = posts.find((post) => post.id === selectedId) || null;
  const finding = Boolean(selectedId) && rows.postId !== selectedId;
  const requestMap = useMemo(
    () => new Map((requests.postId === selectedId ? requests.list : []).map((request) => [request.receiver_id, request])),
    [requests, selectedId],
  );
  const shown = rows.postId === selectedId ? rows.rows : [];

  const choosePost = async () => {
    const choice = await chooseAction({
      title: "Select your research idea",
      options: posts.map((post) => ({
        label: post.title || "Untitled research post",
        value: post.id,
        hint: formatLabel(post.post_type || "research_update"),
        selected: post.id === selectedId,
      })),
    });
    if (choice) setSelectedId(choice);
  };

  const sendRequest = async (receiver: Row) => {
    if (!selected || requestingId) return;
    if (receiver.id === userId) {
      notify("You cannot send a request to yourself.", "info");
      return;
    }
    const existing = requestMap.get(receiver.id);
    if (existing) {
      notify(existing.status === "pending" ? "You already sent a request to this researcher." : `You already have a ${existing.status} request with this researcher.`, "info");
      return;
    }
    setRequestingId(receiver.id);
    const postId = selected.id;
    const postTitle = selected.title || "your research idea";
    const remember = (request: ExistingRequest) =>
      setRequests((current) => (current.postId === postId && !current.list.some((item) => item.id === request.id) ? { postId, list: [...current.list, request] } : current));

    const { data: already } = await supabase
      .from("research_requests")
      .select("id, receiver_id, status")
      .eq("content_id", postId)
      .eq("requester_id", userId)
      .eq("receiver_id", receiver.id)
      .eq("request_type", "collaboration")
      .maybeSingle();
    if (already) {
      remember(already as ExistingRequest);
      setRequestingId(null);
      notify(already.status === "pending" ? "You already sent a request to this researcher." : `You already have a ${already.status} request with this researcher.`, "info");
      return;
    }
    const message = `Hi ${receiver.full_name || "Researcher"}, I found your profile relevant to my research post "${postTitle}". I would like to collaborate or discuss possible contribution areas.`;
    const { data: inserted, error } = await supabase
      .from("research_requests")
      .insert({ content_id: postId, requester_id: userId, receiver_id: receiver.id, request_type: "collaboration", message, status: "pending" })
      .select("id, receiver_id, status")
      .single();
    if (error) {
      logDev("SEND COLLABORATION REQUEST ERROR:", error);
      notify(error.code === "23505" ? "You already sent a request to this researcher for this post." : friendlyError(error, "Could not send the request."), "error");
      setRequestingId(null);
      return;
    }
    await createNotification({
      recipientId: receiver.id,
      actorId: userId,
      notificationType: "collaboration_request",
      title: "New collaboration request",
      body: `A researcher requested to collaborate with you on: ${postTitle}`,
      linkUrl: "/requests",
      contentId: postId,
      requestId: inserted?.id,
      requestKind: "research",
    });
    if (inserted) remember(inserted as ExistingRequest);
    setRequestingId(null);
    notify("Collaboration request sent.", "success");
  };

  if (loading) {
    return (
      <Screen>
        <Header title="Find collaborators" />
        <LoadingView />
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: 8, marginBottom: 8 }}>
      <View style={styles.block}>
        <T weight="bold" size={12} color={colors.orbitInk} uppercase tracking={1.1}>
          Collaborator matching
        </T>
        <T weight="bold" size={22} leading={1.25} style={{ marginTop: 4 }}>
          Find the right collaborators for your research idea
        </T>
        <T size={14.5} color={colors.muted} leading={1.45} style={{ marginTop: 6 }}>
          AcademicOrbit compares your post topic with researcher profiles, skills, interests and department.
        </T>
        <T size={13.5} color={colors.muted} style={{ marginTop: 10 }}>
          <T weight="bold" size={13.5} color={colors.primary}>
            {profileCount}
          </T>{" "}
          researcher profiles scanned
        </T>
      </View>
      {posts.length > 0 ? (
        <View style={[styles.block, { gap: 12 }]}>
          <SelectField label="Select your research idea" value={selected?.title || "Untitled research post"} onPress={() => void choosePost()} />
          {selected ? (
            <T size={14} color={colors.muted} leading={1.45} numberOfLines={4}>
              {selected.content || "No description provided."}
            </T>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (posts.length === 0) {
    return (
      <Screen>
        <Header title="Find collaborators" />
        <EmptyState
          icon={Lightbulb}
          title="Post a research idea first"
          text="Collaborator suggestions are made for one of your posts."
          actionLabel="Go to Feed and Post Idea"
          onAction={() => router.push("/compose")}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Find collaborators" subtitle="Members whose skills match your posts" />
      <FlatList
        data={finding ? [] : shown}
        keyExtractor={(row) => row.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const name = displayName(item, "AcademicOrbit User");
          const existing = requestMap.get(item.id);
          return (
            <View style={styles.row}>
              <Pressable onPress={() => router.push(`/researchers/${item.id}`)} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
                <Avatar name={name} uri={item.profile_pic_url} size={56} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T weight="semibold" size={16} numberOfLines={1} style={{ flex: 1 }} onPress={() => router.push(`/researchers/${item.id}`)}>
                    {name}
                  </T>
                  <View style={styles.score}>
                    <T weight="bold" size={12.5} color={colors.success}>
                      {Math.round(Number(item.score) || 0)}% match
                    </T>
                  </View>
                </View>
                <T size={13.5} color={colors.primary} weight="medium" numberOfLines={1}>
                  {item.department || "Research community"}
                </T>
                {reasonsFor(item)
                  .slice(0, 3)
                  .map((reason) => (
                    <T key={reason} size={13} leading={1.35}>
                      ✓ {reason}
                    </T>
                  ))}
                <T size={13} color={colors.muted} numberOfLines={2}>
                  Skills: {item.skills || "Not added yet"}
                </T>
                <T size={13} color={colors.muted} numberOfLines={2}>
                  Interests: {item.interests || "Not added yet"}
                </T>
                <Button
                  label={requestingId === item.id ? "Sending..." : existing ? `Request ${capitalize(existing.status)}` : "Send Request"}
                  size="sm"
                  variant={existing ? "soft" : "primary"}
                  disabled={Boolean(existing) || requestingId === item.id}
                  loading={requestingId === item.id}
                  onPress={() => void sendRequest(item)}
                  style={{ alignSelf: "flex-start", marginTop: 6 }}
                />
              </View>
            </View>
          );
        }}
        ItemSeparatorComponent={() => <RowLine inset={84} />}
        ListEmptyComponent={
          finding ? (
            <View style={{ padding: 24, backgroundColor: colors.sheet, alignItems: "center", gap: 10 }}>
              <ActivityIndicator color={colors.primary} />
              <T size={14} color={colors.muted}>
                Finding matching researchers…
              </T>
            </View>
          ) : (
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState icon={Target} title="No matches yet" text="Add topics and a clear abstract to your post, or try another post." />
            </View>
          )
        }
        ListFooterComponent={<View style={{ height: 32 }} />}
        style={{ backgroundColor: colors.paper }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
  score: { borderRadius: 999, backgroundColor: colors.successSoft, paddingHorizontal: 8, paddingVertical: 2 },
});
