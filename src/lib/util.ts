import * as Crypto from "expo-crypto";

/*
 * 6 Dec 2026: small helpers shared by the app (the website's lib/log.ts,
 * lib/ids.ts and lib/searchTerm.ts).
 */

/** Developer logging: printed while developing, dropped in a release build. */
export function logDev(label: string, ...details: unknown[]) {
  if (__DEV__) console.log(label, ...details);
}

/** A random id (UUID v4). */
export function newId(): string {
  return Crypto.randomUUID();
}

/**
 * Typed text made safe for a PostgREST or() filter (audit RG-16): commas,
 * brackets, quotes, backslashes and wildcards become spaces.
 */
export function safeFilterTerm(input: string, maxLength = 60) {
  return input
    .replace(/[,()"'\\%_*:;]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/** Supabase returns a joined row as an object or a one-item list. */
export function firstOf<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** "a, b; c" → ["a", "b", "c"] */
export function splitList(value: string | null | undefined) {
  return (value || "")
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** The other person of a two-person row (connection, request, chat). */
export function otherOf(first: string | null | undefined, second: string | null | undefined, me: string) {
  if (!first || !second) return null;
  if (first === me) return second === me ? null : second;
  if (second === me) return first;
  return null;
}

let channelCount = 0;

/**
 * 6 Dec 2026: a realtime channel name used only once. supabase-js hands back
 * the open channel when a name is used twice (the same screen can be open
 * twice, or My Network and Requests together), and adding listeners to an
 * open channel throws.
 */
export function uniqueChannel(base: string) {
  channelCount += 1;
  return `${base}-${channelCount}`;
}
