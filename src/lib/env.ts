/*
 * 6 Dec 2026: the app's settings, from .env.local (never committed).
 * Only public values belong there: the Supabase project address, its
 * publishable (anon) key and the Turnstile site key. The same values are in
 * every visitor's browser on the website. A service-role or secret key must
 * never be in the app.
 */

export const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL || "").trim();
export const SUPABASE_ANON_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "").trim();

/** Cloudflare Turnstile's public site key (the bot check Supabase asks for). */
export const TURNSTILE_SITE_KEY = (process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY || "").trim();

/** The website: links people share, legal pages, the research search and the AI assistant. */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || "https://www.academicorbit.com")
  .trim()
  .replace(/\/+$/, "");

export const SITE_NAME = "AcademicOrbit";
