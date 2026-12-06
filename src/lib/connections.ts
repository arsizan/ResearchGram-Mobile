import { friendlyError, notify } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: connections between members (the website's researcher pages):
 * how you stand with someone, and sending a connection request.
 */

export type ConnectionStatus = "self" | "connected" | "requested" | "received" | "none";

/** How you stand with every member you are connected to or have a pending request with. */
export async function loadConnectionStatusMap(me: string) {
  const [connections, requests] = await Promise.all([
    supabase.from("user_connections").select("user_one_id, user_two_id").or(`user_one_id.eq.${me},user_two_id.eq.${me}`),
    supabase
      .from("profile_requests")
      .select("requester_id, receiver_id, status")
      .eq("request_type", "connection")
      .eq("status", "pending")
      .or(`requester_id.eq.${me},receiver_id.eq.${me}`),
  ]);
  if (connections.error) logDev("LOAD CONNECTIONS ERROR:", connections.error);
  if (requests.error) logDev("LOAD CONNECTION REQUESTS ERROR:", requests.error);
  const map: Record<string, ConnectionStatus> = {};
  ((connections.data || []) as { user_one_id: string; user_two_id: string }[]).forEach((row) => {
    map[row.user_one_id === me ? row.user_two_id : row.user_one_id] = "connected";
  });
  ((requests.data || []) as { requester_id: string; receiver_id: string }[]).forEach((row) => {
    if (row.requester_id === me) map[row.receiver_id] = "requested";
    if (row.receiver_id === me) map[row.requester_id] = "received";
  });
  return map;
}

/** How you stand with one member. */
export async function loadConnectionStatus(me: string, other: string): Promise<ConnectionStatus> {
  if (!me || !other) return "none";
  if (me === other) return "self";
  const { data: connection } = await supabase
    .from("user_connections")
    .select("id")
    .or(`and(user_one_id.eq.${me},user_two_id.eq.${other}),and(user_one_id.eq.${other},user_two_id.eq.${me})`)
    .maybeSingle();
  if (connection) return "connected";
  const { data: request } = await supabase
    .from("profile_requests")
    .select("requester_id, receiver_id, status")
    .eq("request_type", "connection")
    .eq("status", "pending")
    .or(`and(requester_id.eq.${me},receiver_id.eq.${other}),and(requester_id.eq.${other},receiver_id.eq.${me})`)
    .maybeSingle();
  if (request) return request.requester_id === me ? "requested" : "received";
  return "none";
}

/** Sends a connection request. True when it was sent. */
export async function sendConnectionRequest(me: string, other: string) {
  if (!me) {
    notify("Log in to connect with researchers.", "error");
    return false;
  }
  if (me === other) {
    notify("You cannot connect with yourself.", "info");
    return false;
  }
  const { error } = await supabase.from("profile_requests").insert({
    requester_id: me,
    receiver_id: other,
    request_type: "connection",
    message: "I would like to connect with you on AcademicOrbit.",
    status: "pending",
  });
  if (error) {
    logDev("CONNECTION REQUEST ERROR:", error);
    notify(
      error.code === "23505" ? "You already sent a connection request." : friendlyError(error, "Could not send the connection request."),
      "error",
    );
    return false;
  }
  notify("Connection request sent.", "success");
  return true;
}

export function connectLabel(status: ConnectionStatus, busy: boolean) {
  if (busy) return "Sending…";
  if (status === "connected") return "Connected";
  if (status === "requested") return "Request sent";
  if (status === "received") return "Respond in Requests";
  return "Connect";
}
