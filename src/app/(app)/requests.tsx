import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";

import RequestRow from "@/components/RequestRow";
import { Chip, ChipRow, UnderlineTabs } from "@/components/ui/Controls";
import { EmptyState, ErrorView, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { Inbox } from "@/components/ui/icons";
import { colors } from "@/constants/theme";
import type { UnifiedRequest } from "@/lib/requests";
import { useRequests } from "@/components/useRequests";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Requests (the website's /requests): collaboration,
 * connection, mentorship and full paper access requests, received and
 * sent, with the same filters and answers.
 */

type Filter = "all" | "pending" | "accepted" | "research" | "profile" | "paper_access";

function matches(request: UnifiedRequest, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "pending") return request.status === "pending";
  if (filter === "accepted") return request.status === "accepted" || request.status === "approved";
  return request.kind === filter;
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "accepted", label: "Accepted" },
  { value: "research", label: "Collaboration" },
  { value: "profile", label: "Connection" },
  { value: "paper_access", label: "Paper Access" },
];

export default function RequestsScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const requests = useRequests(userId);
  const [tab, setTab] = useState<"received" | "sent">("received");
  const [filter, setFilter] = useState<Filter>("all");

  const active = tab === "received" ? requests.received : requests.sent;
  const shown = active.filter((request) => matches(request, filter));
  const pending = requests.received.filter((request) => request.status === "pending").length;
  const filterLabel = filter === "all" ? tab : (FILTERS.find((item) => item.value === filter)?.label ?? filter).toLowerCase();

  return (
    <Screen>
      <Header title="Requests" subtitle={pending > 0 ? `${pending} pending` : "Collaboration, connection and paper access"} border={false} />
      <UnderlineTabs
        tabs={[
          { key: "received", label: `Received (${requests.received.length})` },
          { key: "sent", label: `Sent (${requests.sent.length})` },
        ]}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setFilter("all");
        }}
      />
      {requests.loading ? (
        <LoadingView />
      ) : requests.failed ? (
        <ErrorView text="Could not load your requests." onRetry={() => void requests.retry()} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(request) => `${request.kind}-${request.id}`}
          ListHeaderComponent={
            <View style={{ backgroundColor: colors.sheet, marginBottom: 8 }}>
              <ChipRow>
                {FILTERS.map((item) => (
                  <Chip
                    key={item.value}
                    label={item.label}
                    count={active.filter((request) => matches(request, item.value)).length}
                    selected={filter === item.value}
                    onPress={() => setFilter(item.value)}
                  />
                ))}
              </ChipRow>
            </View>
          }
          renderItem={({ item }) => (
            <RequestRow
              request={item}
              busy={requests.updatingId === item.id}
              opening={requests.openingId === item.id}
              onRespond={(request, status) => void requests.respond(request, status)}
              onOpenChat={(request) => void requests.openChat(request)}
            />
          )}
          ItemSeparatorComponent={() => <RowLine inset={84} />}
          ListEmptyComponent={
            <EmptyState
              icon={Inbox}
              title={`No ${filterLabel} requests`}
              text={
                tab === "received"
                  ? "When someone sends you a collaboration, connection, mentorship, or full paper access request, it will appear here."
                  : "Requests you send to other researchers will appear here."
              }
              actionLabel="Go to Feed"
              onAction={() => router.navigate("/feed")}
            />
          }
          refreshControl={
            <RefreshControl refreshing={requests.refreshing} onRefresh={() => void requests.pullToRefresh()} colors={[colors.primary]} tintColor={colors.primary} />
          }
          contentContainerStyle={{ paddingBottom: 32 }}
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}
