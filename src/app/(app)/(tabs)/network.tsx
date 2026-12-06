import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";

import RequestRow from "@/components/RequestRow";
import TopBar from "@/components/TopBar";
import { useRequests } from "@/components/useRequests";
import { Avatar } from "@/components/ui/Avatar";
import { Button, CountBadge, SearchField } from "@/components/ui/Controls";
import { EmptyState, ErrorView, LoadingView, NavRow, RowLine, Screen } from "@/components/ui/Screen";
import { Compass, GraduationCap, Handshake, Target, Users } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors, SECTION_GAP } from "@/constants/theme";
import { friendlyError, notify } from "@/lib/feedback";
import { displayName, formatDate } from "@/lib/format";
import { startDirectConversation } from "@/lib/requests";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: My Network, like the LinkedIn app's tab: invitations waiting
 * for an answer, ways to grow the network, and your connections (the
 * website's /network) with search and a Message button.
 */

type Person = {
  id: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
};

type Connection = { id: string; connectedAt: string | null; profile: Person | null; otherId: string };

const INVITATIONS_SHOWN = 3;

export default function NetworkScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const { pendingRequests } = useCounts();
  const requests = useRequests(userId);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    if (!userId) return false;
    const { data, error } = await supabase
      .from("user_connections")
      .select("id, user_one_id, user_two_id, created_at")
      .or(`user_one_id.eq.${userId},user_two_id.eq.${userId}`)
      .order("created_at", { ascending: false });
    if (error) {
      logDev("FETCH NETWORK CONNECTIONS ERROR:", error);
      return false;
    }
    const rows = (data || []) as { id: string; user_one_id: string; user_two_id: string; created_at: string | null }[];
    const otherIds = Array.from(new Set(rows.map((row) => (row.user_one_id === userId ? row.user_two_id : row.user_one_id))));
    const profileMap: Record<string, Person> = {};
    if (otherIds.length > 0) {
      const { data: people, error: peopleError } = await supabase
        .from("profiles")
        .select("id, full_name, email, department, skills, interests, bio, profile_pic_url")
        .in("id", otherIds);
      if (peopleError) logDev("FETCH NETWORK PROFILES ERROR:", peopleError);
      ((people || []) as Person[]).forEach((person) => {
        profileMap[person.id] = person;
      });
    }
    setConnections(
      rows.map((row) => {
        const otherId = row.user_one_id === userId ? row.user_two_id : row.user_one_id;
        return { id: row.id, connectedAt: row.created_at, profile: profileMap[otherId] || null, otherId };
      }),
    );
    setFailed(false);
    return true;
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    void loadConnections().then((ok) => {
      if (cancelled) return;
      if (!ok) setFailed(true);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [loadConnections]);

  // A request accepted here (or elsewhere) adds a connection.
  const { received } = requests;
  const acceptedCount = received.filter((request) => request.status === "accepted").length;
  useEffect(() => {
    if (acceptedCount > 0) void loadConnections();
  }, [acceptedCount, loadConnections]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([loadConnections(), requests.pullToRefresh()]);
    setRefreshing(false);
  };

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return connections;
    return connections.filter((item) =>
      [item.profile?.full_name, item.profile?.email, item.profile?.department, item.profile?.skills, item.profile?.interests, item.profile?.bio]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [connections, query]);

  const message = async (otherId: string) => {
    if (openingId) return;
    if (otherId === userId) {
      notify("You cannot message yourself.", "error");
      return;
    }
    setOpeningId(otherId);
    const { id, error } = await startDirectConversation(otherId);
    setOpeningId(null);
    if (!id) {
      notify(friendlyError(error, "Could not open the chat."), "error");
      return;
    }
    router.push(`/messages/${id}`);
  };

  const invitations = received.filter((request) => request.status === "pending");

  const header = (
    <View>
      {/* Grow the network */}
      <View style={{ backgroundColor: colors.sheet }}>
        <NavRow
          icon={Handshake}
          title="Requests"
          text="Collaboration, connection and paper access"
          onPress={() => router.push("/requests")}
          badge={pendingRequests > 0 ? <CountBadge count={pendingRequests} style={{ borderWidth: 0 }} /> : undefined}
        />
        <NavRow icon={Compass} title="Discover researchers" text="Find people by department, skill or interest" onPress={() => router.push("/researchers")} />
        <NavRow icon={GraduationCap} title="Mentorship" text="Faculty, alumni and seniors who mentor" onPress={() => router.push("/mentorship")} />
        <NavRow icon={Target} title="Find collaborators" text="Members whose skills match your posts" onPress={() => router.push("/recommendations")} last />
      </View>

      {/* Invitations */}
      {invitations.length > 0 ? (
        <View style={{ marginTop: SECTION_GAP, backgroundColor: colors.sheet }}>
          <View style={styles.sectionHead}>
            <T weight="semibold" size={17}>
              Invitations ({invitations.length})
            </T>
            {invitations.length > INVITATIONS_SHOWN ? (
              <T weight="semibold" size={15} color={colors.primary} onPress={() => router.push("/requests")} accessibilityRole="button">
                See all
              </T>
            ) : null}
          </View>
          {invitations.slice(0, INVITATIONS_SHOWN).map((request, index) => (
            <View key={`${request.kind}-${request.id}`}>
              {index > 0 ? <RowLine inset={84} /> : null}
              <RequestRow
                request={request}
                compact
                busy={requests.updatingId === request.id}
                opening={requests.openingId === request.id}
                onRespond={(item, status) => void requests.respond(item, status)}
                onOpenChat={(item) => void requests.openChat(item)}
              />
            </View>
          ))}
        </View>
      ) : null}

      {/* Connections */}
      <View style={{ marginTop: SECTION_GAP, backgroundColor: colors.sheet }}>
        <View style={styles.sectionHead}>
          <T weight="semibold" size={17}>
            {connections.length > 0 ? `Connections (${connections.length})` : "Connections"}
          </T>
        </View>
        {connections.length > 0 ? (
          <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>
            <SearchField value={query} onChangeText={setQuery} placeholder="Search by name, department, skill, or interest…" />
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <Screen>
      <TopBar />
      {loading ? (
        <LoadingView />
      ) : failed ? (
        <ErrorView text="Could not load your network." onRetry={() => void loadConnections().then((ok) => setFailed(!ok))} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={header}
          renderItem={({ item }) => {
            const name = displayName(item.profile, "AcademicOrbit User");
            return (
              <Pressable
                onPress={() => router.push(`/researchers/${item.otherId}`)}
                accessibilityRole="button"
                accessibilityLabel={`${name}'s profile`}
                style={({ pressed }) => [styles.person, pressed && { backgroundColor: colors.fill }]}
              >
                <Avatar name={name} uri={item.profile?.profile_pic_url} size={52} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight="semibold" size={16} numberOfLines={1}>
                    {name}
                  </T>
                  <T size={14} color={colors.muted} numberOfLines={1}>
                    {item.profile?.department || "Research community"}
                  </T>
                  {item.connectedAt ? (
                    <T size={12.5} color={colors.faint} numberOfLines={1}>
                      Connected {formatDate(item.connectedAt, { withYear: true })}
                    </T>
                  ) : null}
                </View>
                <Button
                  label={openingId === item.otherId ? "Opening…" : "Message"}
                  size="sm"
                  variant="outline"
                  disabled={openingId === item.otherId}
                  onPress={() => void message(item.otherId)}
                  style={{ alignSelf: "center" }}
                />
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <RowLine inset={80} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState
                icon={Users}
                title={connections.length > 0 ? "No matching researchers" : "Your network is empty"}
                text={
                  connections.length > 0
                    ? `No one in your network matched “${query}”. Try searching by another name, department, skill, or interest.`
                    : "Start connecting with researchers from Discover researchers. Accepted connections will appear here."
                }
                actionLabel={connections.length > 0 ? undefined : "Discover researchers"}
                onAction={connections.length > 0 ? undefined : () => router.push("/researchers")}
              />
            </View>
          }
          ListFooterComponent={<View style={{ height: 24 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} tintColor={colors.primary} />}
          keyboardShouldPersistTaps="handled"
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 10,
  },
  person: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.sheet,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
