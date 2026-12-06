import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { friendlyError, notify } from "@/lib/feedback";
import {
  loadRequests,
  openResearchConversation,
  type RequestStatus,
  respondToRequest,
  type UnifiedRequest,
} from "@/lib/requests";
import { supabase } from "@/lib/supabase";
import { uniqueChannel } from "@/lib/util";
import { useCounts } from "@/providers/CountsProvider";

/*
 * 6 Dec 2026: requests for the Requests screen and the My Network tab:
 * loading, answering, opening the chat of a collaboration, and updates
 * while the screen is open.
 */
export function useRequests(userId: string) {
  const router = useRouter();
  const { refreshCounts } = useCounts();
  const [received, setReceived] = useState<UnifiedRequest[]>([]);
  const [sent, setSent] = useState<UnifiedRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!userId) return false;
    const requestId = ++requestRef.current;
    const result = await loadRequests(userId);
    if (requestId !== requestRef.current) return true;
    if (!result) return false;
    setReceived(result.received);
    setSent(result.sent);
    setFailed(false);
    return true;
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    void load().then((ok) => {
      if (cancelled) return;
      if (!ok) setFailed(true);
      setLoading(false);
    });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const later = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void load(), 700);
    };
    const channel = supabase
      .channel(uniqueChannel(`requests-live-${userId}`))
      .on("postgres_changes", { event: "*", schema: "public", table: "research_requests", filter: `receiver_id=eq.${userId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "research_requests", filter: `requester_id=eq.${userId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "profile_requests", filter: `receiver_id=eq.${userId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "profile_requests", filter: `requester_id=eq.${userId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "paper_access_requests", filter: `owner_id=eq.${userId}` }, later)
      .on("postgres_changes", { event: "*", schema: "public", table: "paper_access_requests", filter: `requester_id=eq.${userId}` }, later)
      .subscribe();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [userId, load]);

  const pullToRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const retry = useCallback(async () => {
    setLoading(true);
    const ok = await load();
    setFailed(!ok);
    setLoading(false);
  }, [load]);

  const respond = useCallback(
    async (request: UnifiedRequest, status: RequestStatus) => {
      if (updatingId) return;
      setUpdatingId(request.id);
      const error = await respondToRequest(request, status);
      if (error) {
        notify(friendlyError(error, "Could not update the request."), "error");
        setUpdatingId(null);
        return;
      }
      await load();
      refreshCounts();
      setUpdatingId(null);
      if (status === "accepted" && request.kind === "profile") notify("You are now connected.", "success");
      else if (status === "approved") notify("Full paper access approved.", "success");
      else if (status === "accepted") notify("Request accepted.", "success");
    },
    [updatingId, load, refreshCounts],
  );

  const openChat = useCallback(
    async (request: UnifiedRequest) => {
      if (request.kind !== "research" || openingId) return;
      setOpeningId(request.id);
      const { id, error } = await openResearchConversation(request.id);
      setOpeningId(null);
      if (!id) {
        notify(friendlyError(error, "Could not open the conversation."), "error");
        return;
      }
      router.push(`/messages/${id}`);
    },
    [openingId, router],
  );

  return { received, sent, loading, failed, refreshing, updatingId, openingId, pullToRefresh, retry, respond, openChat, reload: load };
}
