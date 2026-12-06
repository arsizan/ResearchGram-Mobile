import "react-native-url-polyfill/auto";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./env";

/*
 * 6 Dec 2026: the app's one Supabase client (moved here from lib/supabase.ts).
 * It talks to the same project as the website (Mumbai), with the publishable
 * key and the signed-in member's session, so Row Level Security decides
 * what every request may see, exactly as on the website.
 *
 * The session is kept in AsyncStorage on the phone. The old `lock` option is
 * gone: supabase-js 2.120 coordinates refreshes by itself and warned about it.
 */

/** What is missing in .env.local, or "" when the app can start. */
export const CONFIG_PROBLEM = !SUPABASE_URL
  ? "EXPO_PUBLIC_SUPABASE_URL is missing in .env.local."
  : !SUPABASE_ANON_KEY
    ? "EXPO_PUBLIC_SUPABASE_ANON_KEY is missing in .env.local."
    : /^sb_secret_|service_role/i.test(SUPABASE_ANON_KEY)
      ? "The key in .env.local is a secret key. Use the publishable (anon) key."
      : "";

export const supabase = createClient(
  CONFIG_PROBLEM ? "https://example.invalid" : SUPABASE_URL,
  CONFIG_PROBLEM ? "missing" : SUPABASE_ANON_KEY,
  {
    auth: {
      ...(Platform.OS !== "web" ? { storage: AsyncStorage } : {}),
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

// Tokens refresh only while the app is open on screen, as Supabase advises
// for React Native.
if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
