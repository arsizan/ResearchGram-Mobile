import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button, SearchField } from "@/components/ui/Controls";
import { EmptyState, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { Users } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { connectLabel, type ConnectionStatus, loadConnectionStatusMap, sendConnectionRequest } from "@/lib/connections";
import { friendlyError, notify } from "@/lib/feedback";
import { displayName } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { logDev, splitList } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Researchers (the website's /researchers): everyone on
 * AcademicOrbit, searchable by name, department, skill or interest, 30 at a
 * time, with Connect.
 */

const PAGE_SIZE = 30;

type Researcher = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
};

export default function ResearchersScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [people, setPeople] = useState<Researcher[]>([]);
  const [listQuery, setListQuery] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [statusMap, setStatusMap] = useState<Record<string, ConnectionStatus>>({});
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const requestRef = useRef(0);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    if (!userId) return;
    void loadConnectionStatusMap(userId).then(setStatusMap);
  }, [userId]);

  useEffect(() => {
    const timer = setTimeout(() => setApplied(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const fetchPage = (search: string, skip: number) =>
    supabase.rpc("browse_researchers", { search_text: search, max_results: PAGE_SIZE + 1, skip_results: skip });

  useEffect(() => {
    if (!userId) return;
    const requestId = ++requestRef.current;
    void (async () => {
      const { data, error } = await fetchPage(applied, 0);
      if (requestId !== requestRef.current) return;
      if (error) {
        logDev("BROWSE RESEARCHERS ERROR:", error);
        notify(friendlyError(error, "Could not load researchers."), "error");
      } else {
        const rows = (data || []) as Researcher[];
        setPeople(rows.slice(0, PAGE_SIZE));
        setHasMore(rows.length > PAGE_SIZE);
        setListQuery(applied);
      }
      setLoading(false);
    })();
  }, [userId, applied]);

  const loadMore = async () => {
    if (!hasMore || loadingMoreRef.current || listQuery !== applied || listQuery === null) return;
    const requestId = requestRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const { data, error } = await fetchPage(listQuery, people.length);
      if (requestId !== requestRef.current) return;
      if (error) {
        logDev("BROWSE MORE RESEARCHERS ERROR:", error);
        notify(friendlyError(error, "Could not load more researchers."), "error");
        return;
      }
      const rows = (data || []) as Researcher[];
      setPeople((current) => {
        const shown = new Set(current.map((person) => person.id));
        return [...current, ...rows.slice(0, PAGE_SIZE).filter((person) => !shown.has(person.id))];
      });
      setHasMore(rows.length > PAGE_SIZE);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const connect = async (personId: string) => {
    if (connectingId) return;
    setConnectingId(personId);
    const ok = await sendConnectionRequest(userId, personId);
    if (ok) setStatusMap((current) => ({ ...current, [personId]: "requested" }));
    setConnectingId(null);
  };

  const open = (personId: string) => router.push(personId === userId ? "/profile" : `/researchers/${personId}`);

  return (
    <Screen>
      <Header title="Researchers" subtitle="Find people by field or skill" border={false} />
      <View style={styles.search}>
        <SearchField value={query} onChangeText={setQuery} placeholder="Search by name, department, AI, NLP, Java…" />
      </View>
      {loading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={people}
          keyExtractor={(person) => person.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const name = displayName(item, "AcademicOrbit User");
            const status: ConnectionStatus = item.id === userId ? "self" : (statusMap[item.id] ?? "none");
            const skills = splitList(item.skills).slice(0, 3);
            return (
              <Pressable
                onPress={() => open(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`${name}'s profile`}
                style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}
              >
                <Avatar name={name} uri={item.profile_pic_url} size={56} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T weight="semibold" size={16} numberOfLines={1}>
                    {name}
                  </T>
                  <T size={14} color={colors.primary} weight="medium" numberOfLines={1}>
                    {item.department || "Research community"}
                  </T>
                  <T size={14} color={colors.muted} leading={1.4} numberOfLines={2}>
                    {item.bio || "No bio added yet. This researcher has not completed their academic introduction."}
                  </T>
                  {skills.length > 0 ? (
                    <T size={13} color={colors.faint} numberOfLines={1} style={{ marginTop: 2 }}>
                      {skills.join(" · ")}
                    </T>
                  ) : null}
                  {status === "self" ? (
                    <T size={13.5} color={colors.muted} weight="semibold" style={{ marginTop: 6 }}>
                      This is you
                    </T>
                  ) : (
                    <Button
                      label={connectLabel(status, connectingId === item.id)}
                      size="sm"
                      variant={status === "none" ? "outline" : "soft"}
                      disabled={status !== "none" && status !== "received"}
                      loading={connectingId === item.id}
                      onPress={() => (status === "received" ? router.push("/requests") : void connect(item.id))}
                      style={{ alignSelf: "flex-start", marginTop: 8 }}
                    />
                  )}
                </View>
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <RowLine inset={84} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState
                icon={Users}
                title="No researchers found"
                text={applied ? `No one matched “${applied}”. Try a name, department, skill or interest.` : "No researchers have joined yet."}
              />
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator color={colors.primary} style={{ padding: 20 }} />
            ) : hasMore && listQuery === applied ? (
              <View style={{ padding: 16 }}>
                <Button label="Load more researchers" variant="outline" full onPress={() => void loadMore()} />
              </View>
            ) : (
              <View style={{ height: 24 }} />
            )
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
});
