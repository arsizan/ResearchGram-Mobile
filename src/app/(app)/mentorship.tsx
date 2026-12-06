import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button, Chip, ChipRow, SearchField, SelectField, SwitchRow, TextField } from "@/components/ui/Controls";
import { ChevronDown, ChevronUp, GraduationCap } from "@/components/ui/icons";
import { EmptyState, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { chooseAction, friendlyError, notify } from "@/lib/feedback";
import { capitalize, displayName } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Mentorship (the website's /mentorship): faculty and alumni
 * mentors sorted by how well they match your skills, interests and
 * department, a search, a mentor type filter, "Request Mentorship", and
 * your own mentorship profile.
 */

type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
  user_role: string | null;
  academic_level: string | null;
  expertise: string | null;
  mentorship_available: boolean | null;
  office_hours: string | null;
};

type ExistingRequest = { id: string; receiver_id: string; status: string };

const PROFILE_FIELDS =
  "id, email, full_name, department, skills, interests, bio, profile_pic_url, user_role, academic_level, expertise, mentorship_available, office_hours";

const ROLE_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "faculty", label: "Faculty Mentor" },
  { value: "alumni", label: "Alumni Mentor" },
];

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has", "in", "is", "it", "of", "on", "or", "that",
  "the", "this", "to", "with", "we", "will", "research", "project", "paper", "study", "work",
]);

function normalizeText(value: string | null | undefined) {
  return (value || "")
    .toLowerCase()
    .replace(/[_/,-]/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractKeywords(...values: (string | null | undefined)[]) {
  const text = values.map(normalizeText).join(" ");
  return Array.from(new Set(text.split(" ").filter((word) => word.length >= 3 && !STOP_WORDS.has(word))));
}

function roleLabel(role: string | null) {
  if (role === "faculty") return "Faculty Mentor";
  if (role === "alumni") return "Alumni Mentor";
  return "Student Researcher";
}

/** The website's match score: availability, role, shared keywords, department, details. */
function matchMentor(me: Profile | null, mentor: Profile, search: string) {
  const mine = extractKeywords(me?.skills, me?.interests, me?.bio, me?.department, search);
  const theirs = new Set(extractKeywords(mentor.skills, mentor.interests, mentor.expertise, mentor.bio, mentor.department, mentor.academic_level));
  const shared = mine.filter((word) => theirs.has(word));
  let score = 25;
  const reasons: string[] = [];
  if (mentor.mentorship_available) {
    score += 20;
    reasons.push("Currently available for mentorship");
  }
  if (mentor.user_role === "faculty") {
    score += 18;
    reasons.push("Faculty-level academic mentor");
  }
  if (mentor.user_role === "alumni") {
    score += 15;
    reasons.push("Alumni mentor with practical experience");
  }
  if (shared.length > 0) {
    score += Math.min(shared.length * 10, 35);
    reasons.push(`Shared research areas: ${shared.slice(0, 5).join(", ")}`);
  }
  if (normalizeText(me?.department) && normalizeText(me?.department) === normalizeText(mentor.department)) {
    score += 8;
    reasons.push(`Same department: ${mentor.department}`);
  }
  if (mentor.expertise?.trim()) {
    score += 7;
    reasons.push("Expertise details added");
  }
  if (mentor.office_hours?.trim()) {
    score += 5;
    reasons.push("Mentorship timing/office hours available");
  }
  if (reasons.length === 0) reasons.push("General academic profile match");
  return { profile: mentor, score: Math.min(score, 98), reasons };
}

export default function MentorshipScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<Profile | null>(null);
  const [mentors, setMentors] = useState<Profile[]>([]);
  const [requests, setRequests] = useState<ExistingRequest[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"all" | "faculty" | "alumni">("all");
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [myRole, setMyRole] = useState("student");
  const [myLevel, setMyLevel] = useState("");
  const [myExpertise, setMyExpertise] = useState("");
  const [myHours, setMyHours] = useState("");
  const [myAvailable, setMyAvailable] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    const [mine, list, sent] = await Promise.all([
      supabase.from("profiles").select(PROFILE_FIELDS).eq("id", userId).maybeSingle(),
      supabase
        .from("profiles")
        .select(PROFILE_FIELDS)
        .neq("id", userId)
        .or("mentorship_available.eq.true,user_role.in.(faculty,alumni)")
        .order("profile_completion_score", { ascending: false, nullsFirst: false })
        .limit(500),
      supabase.from("profile_requests").select("id, receiver_id, status").eq("requester_id", userId).eq("request_type", "mentorship"),
    ]);
    if (mine.error) logDev("MENTORSHIP MY PROFILE ERROR:", mine.error);
    if (sent.error) logDev("MENTORSHIP REQUESTS ERROR:", sent.error);
    const profile = (mine.data as Profile | null) ?? null;
    setMe(profile);
    if (profile) {
      setMyRole(profile.user_role || "student");
      setMyLevel(profile.academic_level || "");
      setMyExpertise(profile.expertise || "");
      setMyHours(profile.office_hours || "");
      setMyAvailable(Boolean(profile.mentorship_available));
    }
    if (list.error) {
      logDev("MENTORS ERROR:", list.error);
      notify(friendlyError(list.error, "Could not load mentors."), "error");
      setMentors([]);
    } else {
      setMentors((list.data || []) as Profile[]);
    }
    setRequests((sent.data || []) as ExistingRequest[]);
  }, [userId]);

  useEffect(() => {
    void load().finally(() => setLoading(false));
  }, [load]);

  const requestMap = useMemo(() => new Map(requests.map((request) => [request.receiver_id, request])), [requests]);

  const recommendations = useMemo(() => {
    const words = extractKeywords(search);
    return mentors
      .filter((profile) => {
        if (profile.id === userId) return false;
        if (!(profile.mentorship_available || profile.user_role === "faculty" || profile.user_role === "alumni")) return false;
        if (roleFilter !== "all" && profile.user_role !== roleFilter) return false;
        if (!search.trim()) return true;
        const text = normalizeText([profile.full_name, profile.department, profile.skills, profile.interests, profile.expertise, profile.bio, profile.academic_level].join(" "));
        return words.some((word) => text.includes(word));
      })
      .map((profile) => matchMentor(me, profile, search))
      .sort((a, b) => b.score - a.score);
  }, [mentors, userId, roleFilter, search, me]);

  const saveMyProfile = async () => {
    if (saving) return;
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        user_role: myRole,
        academic_level: myLevel.trim() || null,
        expertise: myExpertise.trim() || null,
        office_hours: myHours.trim() || null,
        mentorship_available: myAvailable,
      })
      .eq("id", userId);
    if (error) {
      logDev("SAVE MENTOR PROFILE ERROR:", error);
      notify(friendlyError(error, "Could not save your mentorship profile."), "error");
      setSaving(false);
      return;
    }
    await load();
    setSaving(false);
    setEditing(false);
    notify("Mentorship profile updated.", "success");
  };

  const requestMentorship = async (mentor: Profile) => {
    const existing = requestMap.get(mentor.id);
    if (existing) {
      notify(`Mentorship request already ${existing.status}.`, "info");
      return;
    }
    if (requestingId) return;
    setRequestingId(mentor.id);
    const message = `Hello ${displayName(mentor, "AcademicOrbit User")}, I am interested in your mentorship guidance. My research interests are related to ${
      me?.interests || search || "your expertise"
    }. I would like to discuss research direction, resources, and possible supervision/support.`;
    const { error } = await supabase.from("profile_requests").insert({
      requester_id: userId,
      receiver_id: mentor.id,
      request_type: "mentorship",
      message,
      status: "pending",
    });
    if (error) {
      logDev("MENTORSHIP REQUEST ERROR:", error);
      notify(friendlyError(error, "Could not send the mentorship request."), "error");
      setRequestingId(null);
      return;
    }
    const { data } = await supabase.from("profile_requests").select("id, receiver_id, status").eq("requester_id", userId).eq("request_type", "mentorship");
    setRequests((data || []) as ExistingRequest[]);
    setRequestingId(null);
    notify("Mentorship request sent.", "success");
  };

  const chooseRole = async () => {
    const choice = await chooseAction({ title: "Your role", options: ROLE_OPTIONS.map((option) => ({ ...option, selected: option.value === myRole })) });
    if (choice) setMyRole(choice);
  };

  if (loading) {
    return (
      <Screen>
        <Header title="Mentorship" />
        <LoadingView />
      </Screen>
    );
  }

  const available = mentors.filter((profile) => profile.mentorship_available === true).length;

  const header = (
    <View style={{ gap: 8, marginBottom: 8 }}>
      <View style={styles.block}>
        <T weight="bold" size={12} color={colors.orbitInk} uppercase tracking={1.1}>
          Mentorship matching
        </T>
        <T weight="bold" size={22} leading={1.25} style={{ marginTop: 4 }}>
          Find faculty and alumni mentors for research guidance
        </T>
        <T size={14.5} color={colors.muted} leading={1.45} style={{ marginTop: 6 }}>
          AcademicOrbit compares research interests, skills, expertise, department, and mentor availability to help students request academic mentorship.
        </T>
        <View style={{ flexDirection: "row", gap: 24, marginTop: 14 }}>
          <View>
            <T weight="bold" size={22} color={colors.primary}>
              {available}
            </T>
            <T size={13} color={colors.muted}>
              Available now
            </T>
          </View>
          <View>
            <T weight="bold" size={22} color={colors.primary}>
              {mentors.length}
            </T>
            <T size={13} color={colors.muted}>
              Faculty and alumni
            </T>
          </View>
        </View>
      </View>

      {/* My mentorship profile */}
      <View style={styles.block}>
        <Pressable onPress={() => setEditing((open) => !open)} accessibilityRole="button" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold" size={17}>
              My mentorship profile
            </T>
            <T size={13.5} color={colors.muted} leading={1.4}>
              {roleLabel(myRole)}
              {myAvailable ? " · Available for mentorship" : ""}
            </T>
          </View>
          {editing ? <ChevronUp size={20} color={colors.muted} /> : <ChevronDown size={20} color={colors.muted} />}
        </Pressable>
        {editing ? (
          <View style={{ gap: 14, marginTop: 14 }}>
            <T size={14} color={colors.muted} leading={1.45}>
              Set your role and expertise. Faculty and alumni who turn on mentorship appear in students&apos; mentor search.
            </T>
            <SelectField label="Your role" value={ROLE_OPTIONS.find((option) => option.value === myRole)?.label ?? myRole} onPress={() => void chooseRole()} />
            <TextField label="Academic level" value={myLevel} onChangeText={setMyLevel} placeholder="e.g. Lecturer, Alumni, 3rd Year Student" />
            <TextField label="Expertise" value={myExpertise} onChangeText={setMyExpertise} placeholder="e.g. Machine Learning, IoT, Data Mining, Cybersecurity" multiline />
            <TextField label="Office hours / available time" value={myHours} onChangeText={setMyHours} placeholder="Example: Friday 8 PM - 10 PM" />
            <SwitchRow title="Available for mentorship" value={myAvailable} onChange={setMyAvailable} />
            <Button label={saving ? "Saving..." : "Update mentorship profile"} loading={saving} onPress={() => void saveMyProfile()} />
          </View>
        ) : null}
      </View>

      {/* Find a mentor */}
      <View style={[styles.block, { gap: 10, paddingBottom: 4 }]}>
        <T weight="bold" size={17}>
          Recommended mentors
        </T>
        <T size={13.5} color={colors.muted}>
          Sorted by mentorship match score.
        </T>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search topic, e.g. AI, IoT, Networking" />
        <ChipRow>
          <Chip label="All mentor types" selected={roleFilter === "all"} onPress={() => setRoleFilter("all")} />
          <Chip label="Faculty mentors" selected={roleFilter === "faculty"} onPress={() => setRoleFilter("faculty")} />
          <Chip label="Alumni mentors" selected={roleFilter === "alumni"} onPress={() => setRoleFilter("alumni")} />
        </ChipRow>
      </View>
    </View>
  );

  return (
    <Screen>
      <Header title="Mentorship" subtitle="Faculty and alumni mentors" />
      <FlatList
        data={recommendations}
        keyExtractor={(item) => item.profile.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        renderItem={({ item }) => {
          const mentor = item.profile;
          const name = displayName(mentor, "AcademicOrbit User");
          const existing = requestMap.get(mentor.id);
          return (
            <View style={styles.row}>
              <Pressable onPress={() => router.push(`/researchers/${mentor.id}`)} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
                <Avatar name={name} uri={mentor.profile_pic_url} size={56} />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <T weight="semibold" size={16} numberOfLines={1} style={{ flex: 1 }} onPress={() => router.push(`/researchers/${mentor.id}`)}>
                    {name}
                  </T>
                  <View style={styles.score}>
                    <T weight="bold" size={12.5} color={colors.success}>
                      {item.score}% match
                    </T>
                  </View>
                </View>
                <T size={13.5} color={colors.primary} weight="medium" numberOfLines={1}>
                  {roleLabel(mentor.user_role)} · {mentor.department || "Research community"}
                </T>
                <T size={14} color={colors.muted} leading={1.4} numberOfLines={2}>
                  {mentor.bio || "No mentor bio added yet."}
                </T>
                {item.reasons.slice(0, 2).map((reason) => (
                  <T key={reason} size={13} color={colors.text} leading={1.35}>
                    ✓ {reason}
                  </T>
                ))}
                <T size={13} color={colors.muted} numberOfLines={2}>
                  Expertise: {mentor.expertise || mentor.skills || "Not added yet"}
                </T>
                <T size={13} color={colors.muted} numberOfLines={1}>
                  Office hours: {mentor.office_hours || "Not specified"}
                </T>
                <Button
                  label={requestingId === mentor.id ? "Sending..." : existing ? `Request ${capitalize(existing.status)}` : "Request Mentorship"}
                  size="sm"
                  variant={existing ? "soft" : "primary"}
                  disabled={Boolean(existing) || requestingId === mentor.id}
                  loading={requestingId === mentor.id}
                  onPress={() => void requestMentorship(mentor)}
                  style={{ alignSelf: "flex-start", marginTop: 6 }}
                />
              </View>
            </View>
          );
        }}
        ItemSeparatorComponent={() => <RowLine inset={84} />}
        ListEmptyComponent={
          <View style={{ backgroundColor: colors.sheet }}>
            <EmptyState
              icon={GraduationCap}
              title="No mentors found"
              text={search ? "Try another topic or mentor type." : "Faculty and alumni who turn on mentorship will appear here."}
            />
          </View>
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
