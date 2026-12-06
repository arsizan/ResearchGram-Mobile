import { supabase } from "./supabase";
import { logDev } from "./util";

/*
 * 6 Dec 2026: notifications, as on the website (lib/notifications.ts), and
 * where a notification's link leads inside the app.
 */

export type NotificationType =
  | "collaboration_request"
  | "profile_request"
  | "paper_access_request"
  | "request_accepted"
  | "request_declined"
  | "paper_access_approved"
  | "paper_access_rejected"
  | "comment"
  | "system";

type CreateNotificationInput = {
  recipientId: string | null | undefined;
  actorId: string | null | undefined;
  notificationType: NotificationType;
  title: string;
  body?: string | null;
  linkUrl?: string | null;
  contentId?: string | null;
  requestId?: string | null;
  requestKind?: string | null;
  metadata?: Record<string, unknown>;
};

export async function createNotification({
  recipientId,
  actorId,
  notificationType,
  title,
  body = null,
  linkUrl = null,
  contentId = null,
  requestId = null,
  requestKind = null,
  metadata = {},
}: CreateNotificationInput) {
  if (!recipientId || !actorId || recipientId === actorId) return { error: null };

  const { error } = await supabase.from("notifications").insert({
    recipient_id: recipientId,
    actor_id: actorId,
    notification_type: notificationType,
    title,
    body,
    link_url: linkUrl,
    content_id: contentId,
    request_id: requestId,
    request_kind: requestKind,
    is_read: false,
    metadata,
  });

  if (error) logDev("CREATE NOTIFICATION ERROR:", error);
  return { error };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The app screen for a website path from a notification ("/feed?post=…",
 * "/messages?conversation=…"). Links are written by other members' apps, so
 * only known paths are followed; anything else gives null (audit RG-08).
 */
export function routeForLink(link: string | null | undefined): string | null {
  if (!link || !link.startsWith("/") || link.startsWith("//")) return null;
  let url: URL;
  try {
    url = new URL(link, "https://academicorbit.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://academicorbit.invalid") return null;

  const path = url.pathname.replace(/\/+$/, "") || "/";
  const id = (name: string) => {
    const value = url.searchParams.get(name) || "";
    return UUID.test(value) ? value : "";
  };

  if (path === "/feed") {
    const post = id("post");
    return post ? `/post/${post}` : "/feed";
  }
  if (path === "/messages") {
    const conversation = id("conversation");
    return conversation ? `/messages/${conversation}` : "/messages";
  }
  if (path === "/workspace") {
    const workspace = id("workspaceId");
    return workspace ? `/workspace/${workspace}` : "/workspace";
  }
  if (path === "/recommendations") {
    const post = id("postId");
    return post ? `/recommendations?postId=${post}` : "/recommendations";
  }
  if (path === "/topic") {
    const tag = (url.searchParams.get("tag") || "").trim().slice(0, 60);
    return tag ? `/topic/${encodeURIComponent(tag)}` : null;
  }
  const researcher = path.match(/^\/(?:researchers|scholar)\/([0-9a-f-]{36})$/i);
  if (researcher && UUID.test(researcher[1])) return `/researchers/${researcher[1]}`;
  const post = path.match(/^\/post\/([0-9a-f-]{36})$/i);
  if (post && UUID.test(post[1])) return `/post/${post[1]}`;

  const simple: Record<string, string> = {
    "/requests": "/requests",
    "/network": "/network",
    "/notifications": "/notifications",
    "/profile": "/profile",
    "/settings": "/settings",
    "/mentorship": "/mentorship",
    "/researchers": "/researchers",
    "/search": "/search",
    "/discover": "/discover",
    "/admin": "/admin",
  };
  return simple[path] ?? null;
}
