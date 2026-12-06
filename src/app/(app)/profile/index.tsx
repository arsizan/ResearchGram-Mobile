import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import PostListView from "@/components/posts/PostListView";
import { usePostList } from "@/components/posts/usePostList";
import { ProfileSection, ProfileTop, TagList } from "@/components/ProfileParts";
import { Avatar } from "@/components/ui/Avatar";
import { Button, IconButton, ProgressBar, UnderlineTabs } from "@/components/ui/Controls";
import {
  Award,
  BookOpen,
  Bookmark,
  Camera,
  ChartColumn,
  CircleCheck,
  ExternalLink,
  FileText,
  GitBranch,
  Globe,
  GraduationCap,
  Link,
  Pencil,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
} from "@/components/ui/icons";
import { ErrorView, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, SECTION_GAP } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { friendlyError, notify } from "@/lib/feedback";
import { openWebPage, pickImage, shrinkImage, uploadFile } from "@/lib/files";
import { formatDateTime } from "@/lib/format";
import { POST_COLUMNS, type PostRow } from "@/lib/posts/loadPosts";
import { cleanOrcidId, isValidOrcidId, normalizeUrl } from "@/lib/profile";
import { type CompletionFields, fileExt, profileCompletion, uploadProblem } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: your profile (the website's /profile): cover and photo (tap
 * the camera to change them), how complete the profile is, and two tabs
 * like Facebook's: Posts (everything you posted, newest first) and
 * Research (about you, skills, interests, research metrics from OpenAlex
 * for your ORCID iD, and your research profile links).
 */

const PROFILE_BUCKET = "profile-avatars";
const AVATAR_MAX_SIDE = 512;
const COVER_MAX_SIDE = 1600;
const PROFILE_POST_LIMIT = 50;
const EDITABLE_HERE = new Set(["Full name", "Department", "Skills", "Research interests", "Bio"]);

type FullProfile = CompletionFields & {
  id: string;
  email: string | null;
  cover_photo_url: string | null;
  orcid_id: string | null;
  orcid_verified_at: string | null;
  google_scholar_url: string | null;
  researchgate_url: string | null;
  personal_website_url: string | null;
  external_publication_count: number | null;
  external_citation_count: number | null;
  external_h_index: number | null;
  external_metrics_synced_at: string | null;
};

export default function MyProfileScreen() {
  const router = useRouter();
  const { userId, email, refreshProfile } = useSession();
  const [profile, setProfile] = useState<FullProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<"posts" | "research">("posts");
  const [uploading, setUploading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    if (error) {
      logDev("LOAD PROFILE ERROR:", error);
      setFailed(true);
    } else {
      setProfile((data as FullProfile | null) ?? ({ id: userId, email } as FullProfile));
      setFailed(false);
    }
    setLoading(false);
  }, [userId, email]);

  // Again after editing (the edit screen saves, then comes back here).
  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const fetchRows = useCallback(async () => {
    const { data, error } = await supabase
      .from("contents")
      .select(POST_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(PROFILE_POST_LIMIT);
    if (error) {
      logDev("PROFILE POSTS ERROR:", error);
      return { rows: null, more: false };
    }
    return { rows: (data || []) as unknown as PostRow[], more: false };
  }, [userId]);

  const name = profile?.full_name || "";
  const list = usePostList({
    userId,
    fullName: name,
    fetchRows,
    pageSize: PROFILE_POST_LIMIT,
    maxPosts: PROFILE_POST_LIMIT,
    skipHidden: false,
    enabled: Boolean(userId),
  });

  const completion = profileCompletion(profile);
  const missingHere = completion.missing.filter((item) => EDITABLE_HERE.has(item));
  const onlyPhotoMissing = completion.missing.length === 1 && completion.missing[0] === "Profile photo";
  const allEditableHere = completion.missing.length > 0 && completion.missing.length === missingHere.length;

  const changePhoto = async (kind: "avatar" | "cover") => {
    if (uploading || !userId) return;
    const picked = await pickImage({ aspect: kind === "avatar" ? [1, 1] : [3, 1] });
    if (!picked) return;
    setUploading(true);
    try {
      const file = await shrinkImage(picked, kind === "avatar" ? AVATAR_MAX_SIDE : COVER_MAX_SIDE);
      const problem = uploadProblem(file, { imagesOnly: true });
      if (problem) {
        notify(problem, "error");
        return;
      }
      const path = `${userId}/${kind === "avatar" ? "profile" : "cover"}-${Date.now()}.${fileExt(file.name)}`;
      await uploadFile(PROFILE_BUCKET, path, file, file.mimeType);
      const url = supabase.storage.from(PROFILE_BUCKET).getPublicUrl(path).data.publicUrl;
      const changes =
        kind === "avatar"
          ? { profile_pic_url: url, profile_completion_score: profileCompletion({ ...(profile ?? {}), profile_pic_url: url }).score }
          : { cover_photo_url: url };
      const { error } = await supabase.from("profiles").update(changes).eq("id", userId);
      if (error) throw error;
      setProfile((current) => (current ? { ...current, ...changes } : current));
      notify(kind === "avatar" ? "Profile picture updated!" : "Cover photo updated!", "success");
      void refreshProfile();
    } catch (error) {
      logDev("UPLOAD PROFILE PHOTO ERROR:", error);
      notify(friendlyError(error, kind === "avatar" ? "Could not update the profile picture." : "Could not update the cover photo."), "error");
    } finally {
      setUploading(false);
    }
  };

  const syncMetrics = async () => {
    if (syncing) return;
    const cleanId = cleanOrcidId(profile?.orcid_id || "");
    if (!cleanId) {
      notify("Add your ORCID iD first.", "info");
      return;
    }
    if (!isValidOrcidId(cleanId)) {
      notify("Invalid ORCID iD. Example format: 0000-0002-1825-0097", "error");
      return;
    }
    setSyncing(true);
    try {
      // The database asks OpenAlex and saves the numbers itself (audit RG-09).
      const { data, error } = await supabase.rpc("sync_my_research_metrics", { orcid: cleanId });
      if (error) {
        logDev("SYNC EXTERNAL METRICS ERROR:", error);
        notify(friendlyError(error, "Could not sync research metrics."), "error");
        return;
      }
      const synced = (
        (data || []) as {
          orcid_id: string | null;
          publication_count: number | null;
          citation_count: number | null;
          h_index: number | null;
          synced_at: string | null;
        }[]
      )[0];
      if (!synced) {
        notify("Could not sync: OpenAlex has no author profile for this ORCID iD, or did not answer. Try again in a minute.", "error");
        return;
      }
      setProfile((current) =>
        current
          ? {
              ...current,
              orcid_id: synced.orcid_id || cleanId,
              external_publication_count: synced.publication_count ?? 0,
              external_citation_count: synced.citation_count ?? 0,
              external_h_index: synced.h_index ?? 0,
              external_metrics_synced_at: synced.synced_at ?? "",
            }
          : current,
      );
      notify("Research metrics synced successfully.", "success");
      void loadProfile();
    } finally {
      setSyncing(false);
    }
  };

  if (loading && !profile) {
    return (
      <Screen>
        <Header title="Profile" />
        <LoadingView />
      </Screen>
    );
  }
  if (failed && !profile) {
    return (
      <Screen>
        <Header title="Profile" />
        <ErrorView text="Could not load your profile." onRetry={() => void loadProfile()} />
      </Screen>
    );
  }

  const shownName = name || "Unnamed researcher";

  const top = (
    <View>
      <ProfileTop
        name={shownName}
        department={profile?.department || "Add your department"}
        line={profile?.email || email}
        avatarUrl={profile?.profile_pic_url}
        coverUrl={profile?.cover_photo_url}
        onChangeAvatar={() => void changePhoto("avatar")}
        onChangeCover={() => void changePhoto("cover")}
        uploading={uploading}
      >
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button label="Edit profile" icon={Pencil} onPress={() => router.push("/profile/edit")} style={{ flex: 1 }} />
          <Button label="Settings" icon={Settings} variant="outline" onPress={() => router.push("/settings")} style={{ flex: 1 }} />
        </View>
      </ProfileTop>

      {completion.score < 100 ? (
        <View style={styles.completion}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <T weight="bold" size={11.5} color={colors.muted} uppercase tracking={1.2}>
              Profile completeness
            </T>
            <T weight="bold" size={14} color={colors.primary}>
              {completion.score}%
            </T>
          </View>
          <ProgressBar value={completion.score} color={colors.primary} />
          <T size={13.5} color={colors.muted} leading={1.4}>
            Still missing: {completion.missing.slice(0, 4).join(", ")}
            {completion.missing.length > 4 ? ` and ${completion.missing.length - 4} more` : ""}.
          </T>
          {onlyPhotoMissing ? (
            <Button label="Add a profile photo" size="sm" variant="soft" icon={Camera} onPress={() => void changePhoto("avatar")} style={{ alignSelf: "flex-start" }} />
          ) : (
            <Button
              label="Complete profile"
              size="sm"
              variant="soft"
              onPress={() => router.push(allEditableHere ? "/profile/edit" : "/onboarding")}
              style={{ alignSelf: "flex-start" }}
            />
          )}
        </View>
      ) : null}

      <View style={{ backgroundColor: colors.sheet }}>
        <UnderlineTabs
          tabs={[
            { key: "posts", label: "Posts" },
            { key: "research", label: "Research" },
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
        <Header title={shownName} right={<IconButton icon={Settings} label="Settings" onPress={() => router.push("/settings")} />} />
        <PostListView
          list={list}
          userId={userId}
          header={
            <View>
              {top}
              {/* Intro: a short bio and the first skills */}
              {profile?.bio || profile?.skills ? (
                <View style={[styles.block, { marginTop: SECTION_GAP }]}>
                  <T weight="bold" size={17} style={{ marginBottom: 8 }}>
                    Intro
                  </T>
                  {profile?.bio ? (
                    <T size={15} leading={1.45} numberOfLines={4} style={{ marginBottom: 10 }}>
                      {profile.bio}
                    </T>
                  ) : null}
                  <TagList text={profile?.skills} empty="" />
                  <T weight="semibold" size={14.5} color={colors.primary} onPress={() => setTab("research")} style={{ marginTop: 10 }} accessibilityRole="button">
                    See all details
                  </T>
                </View>
              ) : null}
              {/* Write a post */}
              <Pressable onPress={() => router.push("/compose")} accessibilityRole="button" style={[styles.composer, { marginTop: SECTION_GAP }]}>
                <Avatar name={shownName} uri={profile?.profile_pic_url} size={40} />
                <View style={styles.composerPill}>
                  <T size={15} color={colors.muted} numberOfLines={1}>
                    Share your research, a question or an update…
                  </T>
                </View>
              </Pressable>
            </View>
          }
          emptyTitle="No posts yet"
          emptyText="Share a paper, a dataset, slides or a question. Everything you post shows here, newest first."
          emptyAction={{ label: "Write your first post", onPress: () => router.push("/compose") }}
        />
      </Screen>
    );
  }

  // Research tab
  const verified = Boolean(profile?.orcid_verified_at);
  const links = [
    { label: "ORCID", value: profile?.orcid_id ? `https://orcid.org/${cleanOrcidId(profile.orcid_id)}` : "", shown: profile?.orcid_id || "" },
    { label: "Google Scholar", value: profile?.google_scholar_url || "", shown: profile?.google_scholar_url || "" },
    { label: "ResearchGate", value: profile?.researchgate_url || "", shown: profile?.researchgate_url || "" },
    { label: "Website", value: profile?.personal_website_url || "", shown: profile?.personal_website_url || "" },
  ].filter((item) => item.value);

  const metrics = [
    { label: "Publications", value: profile?.external_publication_count ?? 0, icon: FileText, color: "#7c3aed" },
    { label: "Collaborations", value: "—", icon: Users, color: colors.primary },
    { label: "Citations", value: profile?.external_citation_count ?? 0, icon: Award, color: "#d97706" },
    { label: "Projects", value: "—", icon: GitBranch, color: colors.success },
    { label: "Saved Posts", value: "—", icon: Bookmark, color: "#e11d48" },
    { label: "h-index", value: profile?.external_h_index ?? 0, icon: ChartColumn, color: colors.muted },
  ];

  return (
    <Screen>
      <Header title={shownName} right={<IconButton icon={Settings} label="Settings" onPress={() => router.push("/settings")} />} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40, gap: SECTION_GAP }} style={{ backgroundColor: colors.paper }}>
        {top}

        <ProfileSection title="About" icon={BookOpen}>
          <T size={15} leading={1.5} color={profile?.bio ? colors.text : colors.muted} italic={!profile?.bio} selectable>
            {profile?.bio || "No bio added yet. Tap Edit profile to write a short academic introduction."}
          </T>
          <View style={{ marginTop: 12, gap: 2 }}>
            <T weight="bold" size={11.5} color={colors.muted} uppercase tracking={1}>
              Department
            </T>
            <T size={15}>{profile?.department || "Not added yet"}</T>
          </View>
        </ProfileSection>

        <ProfileSection title="Skills" icon={Sparkles}>
          <TagList text={profile?.skills} empty="No skills added yet." />
        </ProfileSection>

        <ProfileSection title="Research interests" icon={GraduationCap}>
          <TagList text={profile?.interests} empty="No research interests added yet." tone="amber" />
        </ProfileSection>

        <ProfileSection
          title="Research metrics"
          icon={ChartColumn}
          right={
            <Button
              label={syncing ? "Syncing" : "Sync"}
              size="sm"
              variant="outline"
              icon={RefreshCw}
              loading={syncing}
              disabled={syncing || !profile?.orcid_id}
              onPress={() => void syncMetrics()}
            />
          }
        >
          <View style={styles.metrics}>
            {metrics.map((item) => {
              const Icon = item.icon;
              return (
                <View key={item.label} style={styles.metric}>
                  <Icon size={19} color={item.color} />
                  <T weight="bold" size={24} leading={1.15} style={{ marginTop: 6 }}>
                    {String(item.value)}
                  </T>
                  <T size={12.5} color={colors.muted} weight="medium">
                    {item.label}
                  </T>
                </View>
              );
            })}
          </View>
          <T size={12.5} color={colors.muted} italic leading={1.45} style={{ marginTop: 12 }}>
            Publications, citations and h-index come from OpenAlex for your ORCID iD{verified ? ", which you verified with ORCID" : ""}. Last sync:{" "}
            {profile?.external_metrics_synced_at ? formatDateTime(profile.external_metrics_synced_at) : "Not synced yet"}.
          </T>
        </ProfileSection>

        <ProfileSection title="ORCID" icon={CircleCheck}>
          {profile?.orcid_id ? (
            <View style={{ gap: 8 }}>
              <T size={15} weight="medium">
                {cleanOrcidId(profile.orcid_id)}
              </T>
              {verified ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <CircleCheck size={16} color={colors.success} />
                  <T size={14} color={colors.success} weight="semibold">
                    Verified with ORCID
                  </T>
                </View>
              ) : (
                <T size={14} color={colors.muted} leading={1.45}>
                  Not verified yet. ORCID sign-in works on the website: open your profile there and tap “Verify with ORCID”.{" "}
                  <T size={14} weight="semibold" color={colors.primary} onPress={() => void openWebPage(`${SITE_URL}/profile`)}>
                    Open the website
                  </T>
                </T>
              )}
            </View>
          ) : (
            <T size={14.5} color={colors.muted} leading={1.45}>
              Add your ORCID iD in Edit profile to sync your publications, citations and h-index.
            </T>
          )}
        </ProfileSection>

        <ProfileSection title="Research profiles" icon={Link}>
          {links.length === 0 ? (
            <View style={{ gap: 10 }}>
              <T size={14.5} color={colors.muted} leading={1.45}>
                Add your Google Scholar, ResearchGate and website so others can find your work.
              </T>
              <Button label="Add research profiles" size="sm" variant="soft" onPress={() => router.push("/profile/edit")} style={{ alignSelf: "flex-start" }} />
            </View>
          ) : (
            <View style={{ gap: 4 }}>
              {links.map((item) => (
                <Pressable
                  key={item.label}
                  onPress={() => void openWebPage(normalizeUrl(item.value))}
                  accessibilityRole="link"
                  style={({ pressed }) => [styles.link, pressed && { backgroundColor: colors.fill }]}
                >
                  <Globe size={18} color={colors.primary} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight="semibold" size={15}>
                      {item.label}
                    </T>
                    <T size={13} color={colors.muted} numberOfLines={1}>
                      {item.shown}
                    </T>
                  </View>
                  <ExternalLink size={16} color={colors.faint} />
                </Pressable>
              ))}
            </View>
          )}
        </ProfileSection>

        <View style={[styles.block, { backgroundColor: colors.primarySoft }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GraduationCap size={18} color={colors.primaryDark} />
            <T weight="bold" size={17} color={colors.primaryDark}>
              Mentorship
            </T>
          </View>
          <T size={14.5} color={colors.primaryDark} leading={1.45} style={{ marginTop: 6 }}>
            Connect with senior researchers for thesis guidance, paper writing, or career advice — or become a mentor yourself.
          </T>
          <T weight="semibold" size={14.5} color={colors.primary} onPress={() => router.push("/mentorship")} style={{ marginTop: 10 }} accessibilityRole="button">
            Explore mentorship →
          </T>
        </View>
      </ScrollView>
    </Screen>
  );
}


const styles = StyleSheet.create({
  completion: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  block: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 18 },
  composer: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 12 },
  composerPill: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  metrics: { flexDirection: "row", flexWrap: "wrap", rowGap: 18 },
  metric: { width: "33.33%", alignItems: "center" },
  link: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 10, paddingHorizontal: 4, paddingVertical: 10 },
});
