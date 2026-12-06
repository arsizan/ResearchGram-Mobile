import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import PostListView from "@/components/posts/PostListView";
import { usePostList } from "@/components/posts/usePostList";
import { ProfileSection, ProfileTop, TagList } from "@/components/ProfileParts";
import { Button, UnderlineTabs } from "@/components/ui/Controls";
import { BookOpen, GraduationCap, MessageCircle, Sparkles, UserCheck, UserPlus } from "@/components/ui/icons";
import { EmptyState, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, SECTION_GAP } from "@/constants/theme";
import { connectLabel, type ConnectionStatus, loadConnectionStatus, sendConnectionRequest } from "@/lib/connections";
import { friendlyError, notify } from "@/lib/feedback";
import { displayName } from "@/lib/format";
import { POST_COLUMNS, type PostRow } from "@/lib/posts/loadPosts";
import { startDirectConversation } from "@/lib/requests";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: another member's profile (the website's /researchers/[id]):
 * cover, photo, name and department, Connect (or how the connection
 * stands) and Message once you are connected, their posts, and About,
 * skills and research interests.
 */

type Researcher = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
  cover_photo_url: string | null;
};

const POST_LIMIT = 50;

export default function ResearcherScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const researcherId = typeof id === "string" ? id : "";
  const { userId, profile: me } = useSession();
  const [person, setPerson] = useState<Researcher | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<ConnectionStatus>("none");
  const [connecting, setConnecting] = useState(false);
  const [opening, setOpening] = useState(false);
  const [tab, setTab] = useState<"posts" | "about">("posts");

  useEffect(() => {
    if (!researcherId || !userId || researcherId === userId) return;
    let cancelled = false;
    void (async () => {
      const [connection, { data, error }] = await Promise.all([
        loadConnectionStatus(userId, researcherId),
        supabase
          .from("profiles")
          .select("id, email, full_name, department, skills, interests, bio, profile_pic_url, cover_photo_url")
          .eq("id", researcherId)
          .maybeSingle(),
      ]);
      if (cancelled) return;
      if (error) logDev("LOAD RESEARCHER ERROR:", error);
      setStatus(connection);
      setPerson((data as Researcher | null) ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [researcherId, userId]);

  const fetchRows = useCallback(async () => {
    const { data, error } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .eq("user_id", researcherId)
      .order("created_at", { ascending: false })
      .limit(POST_LIMIT);
    if (error) {
      logDev("RESEARCHER POSTS ERROR:", error);
      return { rows: null, more: false };
    }
    return { rows: (data || []) as unknown as PostRow[], more: false };
  }, [researcherId]);

  const list = usePostList({
    userId,
    fullName: me?.full_name || "",
    fetchRows,
    pageSize: POST_LIMIT,
    maxPosts: POST_LIMIT,
    enabled: Boolean(researcherId) && researcherId !== userId,
  });

  if (researcherId && researcherId === userId) return <Redirect href="/profile" />;

  const connect = async () => {
    if (!person || connecting) return;
    if (status === "received") {
      router.push("/requests");
      return;
    }
    setConnecting(true);
    const ok = await sendConnectionRequest(userId, person.id);
    if (ok) setStatus("requested");
    setConnecting(false);
  };

  const message = async () => {
    if (!person || opening) return;
    setOpening(true);
    const { id: chatId, error } = await startDirectConversation(person.id);
    setOpening(false);
    if (!chatId) {
      notify(friendlyError(error, "Could not open the chat."), "error");
      return;
    }
    router.push(`/messages/${chatId}`);
  };

  if (loading && researcherId) {
    return (
      <Screen>
        <Header title="Researcher" />
        <LoadingView />
      </Screen>
    );
  }

  if (!person) {
    return (
      <Screen>
        <Header title="Researcher" />
        <EmptyState
          icon={UserPlus}
          title="Researcher not found"
          text="This profile does not exist or is no longer available."
          actionLabel="Find researchers"
          onAction={() => router.replace("/researchers")}
        />
      </Screen>
    );
  }

  const name = displayName(person, "AcademicOrbit User");

  const top = (
    <View>
      <ProfileTop name={name} department={person.department || "Research community"} avatarUrl={person.profile_pic_url} coverUrl={person.cover_photo_url}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {status === "connected" ? (
            <>
              <Button label={opening ? "Opening…" : "Message"} icon={MessageCircle} loading={opening} onPress={() => void message()} style={{ flex: 1 }} />
              <Button label="Connected" icon={UserCheck} variant="outline" disabled style={{ flex: 1 }} />
            </>
          ) : (
            <Button
              label={connectLabel(status, connecting)}
              icon={status === "none" ? UserPlus : undefined}
              variant={status === "none" || status === "received" ? "primary" : "outline"}
              loading={connecting}
              disabled={status === "requested"}
              onPress={() => void connect()}
              style={{ flex: 1 }}
            />
          )}
        </View>
      </ProfileTop>
      <View style={{ backgroundColor: colors.sheet }}>
        <UnderlineTabs
          tabs={[
            { key: "posts", label: "Posts" },
            { key: "about", label: "About" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
    </View>
  );

  if (tab === "posts") {
    return (
      <Screen>
        <Header title={name} />
        <PostListView
          list={list}
          userId={userId}
          header={top}
          emptyTitle="No research posts yet"
          emptyText="This researcher has not shared any public research updates yet."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title={name} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40, gap: SECTION_GAP }} style={{ backgroundColor: colors.paper }}>
        {top}
        <ProfileSection title="About" icon={BookOpen}>
          <T size={15} leading={1.5} color={person.bio ? colors.text : colors.muted} italic={!person.bio} selectable>
            {person.bio || "No bio added yet. This researcher has not completed their academic introduction."}
          </T>
        </ProfileSection>
        <ProfileSection title="Skills" icon={Sparkles}>
          <TagList text={person.skills} empty="No skills added yet." />
        </ProfileSection>
        <ProfileSection title="Research interests" icon={GraduationCap}>
          <TagList text={person.interests} empty="No research interests added yet." tone="amber" />
        </ProfileSection>
      </ScrollView>
    </Screen>
  );
}
