import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: the three kinds of requests (the website's
 * app/requests/RequestsClient.tsx): collaboration on a post
 * (research_requests), connection or mentorship (profile_requests) and
 * full paper access (paper_access_requests). Loaded in one go, received
 * and sent, newest first; answered with the database calls the website uses.
 */

export type RequestStatus = "pending" | "accepted" | "declined" | "approved" | "rejected" | string;
export type RequestKind = "research" | "profile" | "paper_access";

export type RequestProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  profile_pic_url: string | null;
};

export type RequestPost = {
  id: string;
  user_id: string | null;
  title: string | null;
  abstract: string | null;
  post_type: string | null;
  content_category: string | null;
  visibility_mode: string | null;
  full_paper_access_mode: string | null;
  allow_full_paper_request: boolean | null;
  created_at: string | null;
};

export type UnifiedRequest = {
  id: string;
  kind: RequestKind;
  direction: "received" | "sent";
  request_type: string;
  status: RequestStatus;
  message: string | null;
  created_at: string | null;
  requester_id: string;
  receiver_id: string;
  content_id: string | null;
  otherProfile: RequestProfile | null;
  contentPost: RequestPost | null;
};

type ResearchRow = {
  id: string;
  content_id: string | null;
  requester_id: string;
  receiver_id: string;
  request_type: string | null;
  message: string | null;
  status: string;
  created_at: string | null;
};
type ProfileRow = Omit<ResearchRow, "content_id">;
type PaperRow = {
  id: string;
  content_id: string;
  requester_id: string;
  owner_id: string;
  reason: string | null;
  status: string;
  created_at: string | null;
};

const RESEARCH_COLUMNS = "id, content_id, requester_id, receiver_id, request_type, message, status, created_at, updated_at";
const PROFILE_COLUMNS = "id, requester_id, receiver_id, request_type, message, status, created_at, updated_at";
const PAPER_COLUMNS = "id, content_id, requester_id, owner_id, reason, status, created_at, updated_at, approved_at, rejected_at";

function newestFirst(requests: UnifiedRequest[]) {
  return [...requests].sort((a, b) => {
    const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
    return bTime - aTime;
  });
}

/** Received and sent requests. Null when nothing could be read at all. */
export async function loadRequests(userId: string): Promise<{ received: UnifiedRequest[]; sent: UnifiedRequest[] } | null> {
  const results = await Promise.all([
    supabase.from("research_requests").select(RESEARCH_COLUMNS).eq("receiver_id", userId),
    supabase.from("research_requests").select(RESEARCH_COLUMNS).eq("requester_id", userId),
    supabase.from("profile_requests").select(PROFILE_COLUMNS).eq("receiver_id", userId),
    supabase.from("profile_requests").select(PROFILE_COLUMNS).eq("requester_id", userId),
    supabase.from("paper_access_requests").select(PAPER_COLUMNS).eq("owner_id", userId),
    supabase.from("paper_access_requests").select(PAPER_COLUMNS).eq("requester_id", userId),
  ]);
  results.forEach((result, index) => {
    if (result.error) logDev(`FETCH REQUESTS ERROR (${index}):`, result.error);
  });
  if (results.every((result) => result.error)) return null;

  const researchReceived = (results[0].data || []) as ResearchRow[];
  const researchSent = (results[1].data || []) as ResearchRow[];
  const profileReceived = (results[2].data || []) as ProfileRow[];
  const profileSent = (results[3].data || []) as ProfileRow[];
  const paperReceived = (results[4].data || []) as PaperRow[];
  const paperSent = (results[5].data || []) as PaperRow[];

  const profileIds = new Set<string>();
  const contentIds = new Set<string>();
  [...researchReceived, ...researchSent].forEach((request) => {
    profileIds.add(request.requester_id);
    profileIds.add(request.receiver_id);
    if (request.content_id) contentIds.add(request.content_id);
  });
  [...profileReceived, ...profileSent].forEach((request) => {
    profileIds.add(request.requester_id);
    profileIds.add(request.receiver_id);
  });
  [...paperReceived, ...paperSent].forEach((request) => {
    profileIds.add(request.requester_id);
    profileIds.add(request.owner_id);
    contentIds.add(request.content_id);
  });
  profileIds.delete("");

  const profileMap: Record<string, RequestProfile> = {};
  const contentMap: Record<string, RequestPost> = {};
  const [profiles, contents] = await Promise.all([
    profileIds.size > 0
      ? supabase.from("profiles").select("id, full_name, email, department, profile_pic_url").in("id", Array.from(profileIds))
      : Promise.resolve({ data: [], error: null }),
    contentIds.size > 0
      ? supabase
          .from("contents")
          .select(
            "id, user_id, title, abstract, post_type, content_category, visibility_mode, full_paper_access_mode, allow_full_paper_request, created_at",
          )
          .in("id", Array.from(contentIds))
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (profiles.error) logDev("FETCH REQUEST PROFILES ERROR:", profiles.error);
  if (contents.error) logDev("FETCH REQUEST CONTENTS ERROR:", contents.error);
  ((profiles.data || []) as RequestProfile[]).forEach((profile) => {
    profileMap[profile.id] = profile;
  });
  ((contents.data || []) as RequestPost[]).forEach((content) => {
    contentMap[content.id] = content;
  });

  const research = (request: ResearchRow, direction: "received" | "sent"): UnifiedRequest => ({
    id: request.id,
    kind: "research",
    direction,
    request_type: request.request_type || "collaboration",
    status: request.status,
    message: request.message,
    created_at: request.created_at,
    requester_id: request.requester_id,
    receiver_id: request.receiver_id,
    content_id: request.content_id,
    otherProfile: profileMap[direction === "received" ? request.requester_id : request.receiver_id] || null,
    contentPost: (request.content_id && contentMap[request.content_id]) || null,
  });
  const profile = (request: ProfileRow, direction: "received" | "sent"): UnifiedRequest => ({
    id: request.id,
    kind: "profile",
    direction,
    request_type: request.request_type || "connection",
    status: request.status,
    message: request.message,
    created_at: request.created_at,
    requester_id: request.requester_id,
    receiver_id: request.receiver_id,
    content_id: null,
    otherProfile: profileMap[direction === "received" ? request.requester_id : request.receiver_id] || null,
    contentPost: null,
  });
  const paper = (request: PaperRow, direction: "received" | "sent"): UnifiedRequest => ({
    id: request.id,
    kind: "paper_access",
    direction,
    request_type: "paper_access",
    status: request.status,
    message: request.reason,
    created_at: request.created_at,
    requester_id: request.requester_id,
    receiver_id: request.owner_id,
    content_id: request.content_id,
    otherProfile: profileMap[direction === "received" ? request.requester_id : request.owner_id] || null,
    contentPost: contentMap[request.content_id] || null,
  });

  return {
    received: newestFirst([
      ...researchReceived.map((request) => research(request, "received")),
      ...profileReceived.map((request) => profile(request, "received")),
      ...paperReceived.map((request) => paper(request, "received")),
    ]),
    sent: newestFirst([
      ...researchSent.map((request) => research(request, "sent")),
      ...profileSent.map((request) => profile(request, "sent")),
      ...paperSent.map((request) => paper(request, "sent")),
    ]),
  };
}

/** Accept / decline (or approve / reject a paper request). Returns the error, if any. */
export async function respondToRequest(request: UnifiedRequest, nextStatus: RequestStatus) {
  const name =
    request.kind === "research"
      ? "respond_to_research_request"
      : request.kind === "profile"
        ? "respond_to_profile_request"
        : "respond_to_paper_access_request";
  const { error } = await supabase.rpc(name, { p_request_id: request.id, p_status: nextStatus });
  if (error) logDev("UPDATE REQUEST ERROR:", error);
  return error;
}

/** The chat that belongs to a collaboration request (made when needed). */
export async function openResearchConversation(requestId: string) {
  const { data, error } = await supabase.rpc("open_research_conversation", { p_request_id: requestId });
  if (error || !data) {
    logDev("OPEN RESEARCH CONVERSATION ERROR:", error);
    return { id: null, error };
  }
  return { id: String(data), error: null };
}

/** A direct chat with one member (made when needed). */
export async function startDirectConversation(otherUserId: string) {
  const { data, error } = await supabase.rpc("start_direct_conversation", { p_other_user: otherUserId });
  if (error || !data) {
    logDev("START DIRECT CONVERSATION ERROR:", error);
    return { id: null, error };
  }
  return { id: String(data), error: null };
}

export function requestKindLabel(request: UnifiedRequest) {
  if (request.kind === "paper_access") return "Paper access";
  if (request.kind === "research") return "Collaboration";
  if (request.request_type === "mentorship") return "Mentorship";
  return "Connection";
}

export function requestTitle(request: UnifiedRequest) {
  if (request.kind === "paper_access") {
    return request.contentPost?.title ? `Paper Access: ${request.contentPost.title}` : "Full Paper Access Request";
  }
  if (request.kind === "research") return request.contentPost?.title || "Research Collaboration";
  if (request.request_type === "mentorship") return "Mentorship Request";
  return "Research Connection Request";
}

export function requestBody(request: UnifiedRequest, otherName: string) {
  if (request.message) return request.message;
  const received = request.direction === "received";
  if (request.kind === "paper_access") {
    return received ? `${otherName} requested full paper access.` : `You requested full paper access from ${otherName}.`;
  }
  if (request.kind === "research") {
    return received ? `${otherName} wants to collaborate on your research post.` : `You sent a collaboration request to ${otherName}.`;
  }
  if (request.request_type === "mentorship") {
    return received ? `${otherName} requested mentorship from you.` : `You requested mentorship from ${otherName}.`;
  }
  return received ? `${otherName} wants to connect with you.` : `You sent a connection request to ${otherName}.`;
}
