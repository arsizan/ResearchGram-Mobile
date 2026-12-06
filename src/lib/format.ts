import { avatarPalette } from "@/constants/theme";

/*
 * 6 Dec 2026: how dates, sizes and names are written, as on the website
 * (components/posts/PostParts.tsx).
 */

export function formatPostTime(dateString: string | null | undefined) {
  if (!dateString) return "";
  const date = new Date(dateString);
  const time = date.getTime();
  if (!Number.isFinite(time)) return "";
  const diffMinutes = Math.floor((Date.now() - time) / 60000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMinutes < 1) return "Just now";
  if (diffMinutes < 60) return `${diffMinutes}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}d`;
  return formatDate(dateString, { withYear: date.getFullYear() !== new Date().getFullYear() });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "6 Dec" or "6 Dec 2026". Written by hand: Intl is not complete on every phone. */
export function formatDate(value: string | null | undefined, options: { withYear?: boolean } = {}) {
  if (!value) return "";
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (!Number.isFinite(date.getTime())) return "";
  const text = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  return options.withYear === false ? text : `${text} ${date.getFullYear()}`;
}

/** "6 Dec 2026, 14:05" */
export function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${formatDate(value)}, ${hours}:${minutes}`;
}

/** "14:05" for today, "Mon" this week, "6 Dec" otherwise (chat lists). */
export function formatChatTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  }
  const days = Math.floor((now.getTime() - date.getTime()) / 86400000);
  if (days < 7) return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getDay()];
  return formatDate(value, { withYear: date.getFullYear() !== now.getFullYear() });
}

export function formatFileSize(bytes: number | null | undefined) {
  if (!bytes || bytes <= 0) return "Unknown size";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function formatDuration(totalSeconds: number | null | undefined) {
  const seconds = Math.max(0, Math.round(Number(totalSeconds) || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** "general_post" → "general post" */
export function formatLabel(value: string | null | undefined) {
  return (value || "general_post").replace(/_/g, " ");
}

export function capitalize(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

export function initials(name: string | null | undefined) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "U";
}

export function colorFromString(value: string) {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  return avatarPalette[Math.abs(hash) % avatarPalette.length];
}

type Named = { full_name?: string | null; email?: string | null } | null | undefined;

/** The name to show for a member: full name, else the part of the email before @. */
export function displayName(profile: Named, fallback = "Researcher") {
  return profile?.full_name?.trim() || profile?.email?.split("@")[0] || fallback;
}

export function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}
