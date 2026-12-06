import { useLocalSearchParams, useRouter } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TypeBadge } from "@/components/posts/PostParts";
import { Avatar } from "@/components/ui/Avatar";
import { Chip, ChipRow, UnderlineTabs } from "@/components/ui/Controls";
import { ArrowLeft, Clock, Compass, FileText, Search as SearchIcon, Users, X } from "@/components/ui/icons";
import { EmptyState, goBack, LoadingView, RowLine, Screen, SectionTitle } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, fonts, hitSlop } from "@/constants/theme";
import { displayName, formatLabel, formatPostTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Search (the website's /search): researchers, alumni,
 * faculty, mentors and posts; recent searches and smart suggestions
 * before you search; results in two tabs, People and Posts.
 */

type Person = {
  id: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  profile_pic_url: string | null;
  bio: string | null;
  skills: string | null;
  interests: string | null;
  user_role: string | null;
  academic_level: string | null;
  current_position: string | null;
  company_or_institution: string | null;
  mentorship_available: boolean | null;
};

type Suggestion = Person & {
  suggestion_score: number | string;
  shared_interest_count: number | string;
  search_match_count: number | string;
  same_department: boolean;
};

type PostResult = {
  id: string;
  user_id: string | null;
  title: string | null;
  content: string | null;
  abstract: string | null;
  post_type: string | null;
  keywords: string | null;
  created_at: string | null;
};

const PROFILE_SELECT = "id, full_name, email, department, profile_pic_url, bio, skills, interests, user_role, academic_level, current_position, company_or_institution, mentorship_available";

function suggestionReason(row: Suggestion) {
  const reasons: string[] = [];
  if (row.same_department) reasons.push("same department");
  if (row.user_role === "alumni") reasons.push("alumni");
  if (row.user_role === "faculty") reasons.push("faculty");
  if (row.mentorship_available) reasons.push("available for mentorship");
  const shared = Number(row.shared_interest_count) || 0;
  if (shared > 0) reasons.push(`${shared} shared academic interest${shared > 1 ? "s" : ""}`);
  if ((Number(row.search_match_count) || 0) > 0) reasons.push("matches your recent searches");
  if (reasons.length === 0) reasons.push("active research profile");
  return reasons.slice(0, 3).join(" · ");
}

function roleLine(person: Person) {
  const role = person.user_role ? formatLabel(person.user_role) : "";
  const place = person.current_position || person.company_or_institution || person.department || "";
  return [role, place].filter(Boolean).join(" · ") || "Research community";
}

export default function SearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ q?: string }>();
  const { userId } = useSession();
  const [query, setQuery] = useState(typeof params.q === "string" ? params.q : "");
  const [submitted, setSubmitted] = useState(typeof params.q === "string" ? params.q.trim() : "");
  const [recent, setRecent] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<(Suggestion & { reason: string })[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [posts, setPosts] = useState<(PostResult & { owner: Person | null })[]>([]);
  const [searching, setSearching] = useState(false);
  const [tab, setTab] = useState<"people" | "posts">("people");
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const requestRef = useRef(0);

  const loadStart = useCallback(async () => {
    if (!userId) return;
    const [recentResult, suggestionResult] = await Promise.all([
      supabase.from("search_events").select("query").eq("user_id", userId).order("created_at", { ascending: false }).limit(10),
      supabase.rpc("suggest_researchers", { max_results: 8 }),
    ]);
    if (recentResult.error) logDev("RECENT SEARCHES ERROR:", recentResult.error);
    if (suggestionResult.error) logDev("SUGGEST RESEARCHERS ERROR:", suggestionResult.error);
    const seen = new Set<string>();
    setRecent(
      ((recentResult.data || []) as { query: string | null }[])
        .map((row) => (row.query || "").trim())
        .filter((item) => {
          const key = item.toLowerCase();
          if (!item || seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
    );
    setSuggestions(((suggestionResult.data || []) as Suggestion[]).map((row) => ({ ...row, reason: suggestionReason(row) })));
  }, [userId]);

  useEffect(() => {
    void loadStart();
  }, [loadStart]);

  useEffect(() => {
    if (!userId) return;
    const q = submitted.trim();
    if (!q) {
      setPeople([]);
      setPosts([]);
      return;
    }
    const requestId = ++requestRef.current;
    setSearching(true);
    void (async () => {
      const { error: eventError } = await supabase.from("search_events").insert({ user_id: userId, query: q, search_type: "global" });
      if (eventError) logDev("SEARCH EVENT ERROR:", eventError);
      const [profileResult, postResult] = await Promise.all([
        supabase.rpc("search_researchers", { search_text: q, max_results: 40 }),
        supabase.rpc("search_posts", { search_text: q, max_results: 40 }),
      ]);
      if (profileResult.error) logDev("SEARCH RESEARCHERS ERROR:", profileResult.error);
      if (postResult.error) logDev("SEARCH POSTS ERROR:", postResult.error);
      const matched = (postResult.data || []) as PostResult[];
      const ownerIds = Array.from(new Set(matched.map((row) => row.user_id).filter((id): id is string => Boolean(id))));
      const owners: Record<string, Person> = {};
      if (ownerIds.length > 0) {
        const { data, error } = await supabase.from("profiles").select(PROFILE_SELECT).in("id", ownerIds);
        if (error) logDev("SEARCH POST OWNERS ERROR:", error);
        ((data || []) as Person[]).forEach((person) => {
          owners[person.id] = person;
        });
      }
      if (requestId !== requestRef.current) return;
      const foundPeople = (profileResult.data || []) as Person[];
      setPeople(foundPeople);
      setPosts(matched.map((row) => ({ ...row, owner: row.user_id ? owners[row.user_id] || null : null })));
      setTab(foundPeople.length === 0 && matched.length > 0 ? "posts" : "people");
      setSearching(false);
      void loadStart();
    })();
  }, [submitted, userId, loadStart]);

  const run = (value: string) => {
    const next = value.trim();
    setQuery(value);
    setSubmitted(next);
    inputRef.current?.blur();
  };

  const openProfile = async (personId: string, source = "search") => {
    if (personId === userId) {
      router.push("/profile");
      return;
    }
    const { error } = await supabase.from("profile_view_events").insert({ viewer_id: userId, viewed_profile_id: personId, source });
    if (error) logDev("PROFILE VIEW EVENT ERROR:", error);
    router.push(`/researchers/${personId}`);
  };

  const personRow = (person: Person, line: string, source: string) => {
    const name = displayName(person, "AcademicOrbit User");
    return (
      <Pressable
        onPress={() => void openProfile(person.id, source)}
        accessibilityRole="button"
        accessibilityLabel={`${name}'s profile`}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
      >
        <Avatar name={name} uri={person.profile_pic_url} size={50} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="semibold" size={16} numberOfLines={1}>
            {name}
          </T>
          <T size={14} color={colors.muted} numberOfLines={1}>
            {line}
          </T>
          {person.skills ? (
            <T size={13} color={colors.faint} numberOfLines={1}>
              {person.skills}
            </T>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const searchBar = (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.barRow}>
        <Pressable onPress={() => goBack()} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Back" style={styles.back}>
          <ArrowLeft size={24} color={colors.text} />
        </Pressable>
        <View style={styles.field}>
          <SearchIcon size={18} color={colors.muted} />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => run(query)}
            placeholder="Search AI, alumni, professor, paper title…"
            placeholderTextColor={colors.faint}
            returnKeyType="search"
            autoFocus={!submitted}
            autoCapitalize="none"
            autoCorrect={false}
            selectionColor={colors.primary}
            accessibilityLabel="Search AcademicOrbit"
            style={styles.input}
          />
          {query ? (
            <Pressable
              onPress={() => {
                setQuery("");
                setSubmitted("");
                inputRef.current?.focus();
              }}
              hitSlop={hitSlop}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <X size={18} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );

  // Before searching: recent searches and suggestions
  if (!submitted) {
    return (
      <Screen>
        {searchBar}
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
          {recent.length > 0 ? (
            <>
              <SectionTitle>Recent</SectionTitle>
              <View style={{ backgroundColor: colors.sheet }}>
                {recent.slice(0, 6).map((item, index) => (
                  <View key={`${item}-${index}`}>
                    {index > 0 ? <RowLine inset={52} /> : null}
                    <Pressable onPress={() => run(item)} accessibilityRole="button" style={({ pressed }) => [styles.recent, pressed && { backgroundColor: colors.fill }]}>
                      <Clock size={18} color={colors.muted} />
                      <T size={15.5} numberOfLines={1} style={{ flex: 1 }}>
                        {item}
                      </T>
                    </Pressable>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <SectionTitle>Smart suggestions</SectionTitle>
          <View style={{ backgroundColor: colors.sheet }}>
            <T size={13.5} color={colors.muted} leading={1.4} style={{ paddingHorizontal: 16, paddingTop: 12 }}>
              Based on your department, skills, interests, profile type, and recent search activity.
            </T>
            {suggestions.length === 0 ? (
              <T size={14.5} color={colors.muted} style={{ padding: 16 }}>
                Complete your profile and search more to improve suggestions.
              </T>
            ) : (
              suggestions.map((person, index) => (
                <View key={person.id}>
                  {index > 0 ? <RowLine inset={78} /> : null}
                  {personRow(person, person.reason, "suggestion")}
                </View>
              ))
            )}
          </View>

          <Pressable onPress={() => router.push("/discover")} accessibilityRole="button" style={({ pressed }) => [styles.discover, pressed && { opacity: 0.85 }]}>
            <Compass size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <T weight="semibold" size={15.5}>
                Search published research
              </T>
              <T size={13.5} color={colors.muted}>
                250 million works with citations, journal metrics and free PDFs.
              </T>
            </View>
          </Pressable>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      {searchBar}
      <UnderlineTabs
        tabs={[
          { key: "people", label: `People (${people.length})` },
          { key: "posts", label: `Posts (${posts.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />
      {searching ? (
        <LoadingView />
      ) : tab === "people" ? (
        <FlatList
          data={people}
          keyExtractor={(person) => person.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => personRow(item, roleLine(item), "search")}
          ItemSeparatorComponent={() => <RowLine inset={78} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState icon={Users} title="No matching researchers found." text="Try a research area, skill, alumni role, faculty name or department." />
            </View>
          }
          style={{ backgroundColor: colors.paper }}
        />
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(post) => post.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/post/${item.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.post, pressed && { backgroundColor: colors.fill }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <TypeBadge postType={item.post_type} />
                <T size={12.5} color={colors.faint}>
                  {formatPostTime(item.created_at)}
                </T>
              </View>
              <T weight="semibold" size={16.5} leading={1.3} numberOfLines={2}>
                {item.title || "Untitled post"}
              </T>
              <T size={14} color={colors.muted} leading={1.4} numberOfLines={2}>
                {item.abstract || item.content || "No description provided."}
              </T>
              {item.owner ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
                  <Avatar name={displayName(item.owner)} uri={item.owner.profile_pic_url} size={22} />
                  <T size={13.5} color={colors.muted} numberOfLines={1} style={{ flex: 1 }}>
                    {displayName(item.owner)}
                    {item.owner.department ? ` · ${item.owner.department}` : ""}
                  </T>
                </View>
              ) : null}
            </Pressable>
          )}
          ItemSeparatorComponent={() => <RowLine inset={16} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState
                icon={FileText}
                title="No matching posts or papers found."
                text="Search published research too."
                actionLabel="Search published research"
                onAction={() => router.push({ pathname: "/discover", params: { q: submitted } })}
              />
            </View>
          }
          style={{ backgroundColor: colors.paper }}
        />
      )}
      {/* Searching for something else from the result tabs */}
      {!searching && recent.length > 0 && people.length === 0 && posts.length === 0 ? (
        <View style={{ backgroundColor: colors.sheet, paddingBottom: insets.bottom }}>
          <ChipRow>
            {recent.slice(0, 6).map((item) => (
              <Chip key={item} label={item} selected={false} onPress={() => run(item)} />
            ))}
          </ChipRow>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.sheet, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineStrong },
  barRow: { height: 60, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 6, paddingRight: 12 },
  back: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  field: {
    flex: 1,
    height: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 21,
    backgroundColor: colors.fill,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text, paddingVertical: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 12 },
  recent: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: colors.sheet, paddingHorizontal: 18, paddingVertical: 13 },
  post: { gap: 5, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
  discover: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 8,
    backgroundColor: colors.sheet,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
});
