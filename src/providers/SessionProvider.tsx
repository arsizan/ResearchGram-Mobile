import type { Session } from "@supabase/supabase-js";
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { unregisterPush } from "@/lib/push";
import { COMPLETION_COLUMNS } from "@/lib/rules";
import { CONFIG_PROBLEM, supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: who is signed in, and the parts of their profile every screen
 * needs (name, photo, whether the profile setup is done). The session is
 * read from the phone once at start and then followed with
 * onAuthStateChange.
 */

export type MyProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  profile_pic_url: string | null;
  cover_photo_url: string | null;
  onboarding_completed: boolean | null;
  user_role: string | null;
  academic_level: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  research_area: string | null;
  expertise: string | null;
  batch: string | null;
  session: string | null;
  graduation_year: number | null;
  current_position: string | null;
  company_or_institution: string | null;
};

const PROFILE_COLUMNS = `id, email, cover_photo_url, onboarding_completed, ${COMPLETION_COLUMNS}`;

type SessionState = {
  /** The saved session has been read (until then the splash screen stays). */
  ready: boolean;
  session: Session | null;
  userId: string;
  email: string;
  profile: MyProfile | null;
  /** The profile could not be read (no connection); not the same as "no profile". */
  profileError: boolean;
  profileLoaded: boolean;
  needsOnboarding: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(Boolean(CONFIG_PROBLEM));
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const userId = session?.user?.id ?? "";
  const loadCounter = useRef(0);

  const loadProfile = useCallback(async (id: string) => {
    const load = ++loadCounter.current;
    if (!id) {
      setProfile(null);
      setProfileLoaded(false);
      setProfileError(false);
      return;
    }
    const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", id).maybeSingle();
    if (load !== loadCounter.current) return;
    if (error) {
      logDev("LOAD MY PROFILE ERROR:", error);
      setProfileError(true);
      setProfileLoaded(true);
      return;
    }
    setProfileError(false);
    setProfile((data as MyProfile | null) ?? null);
    setProfileLoaded(true);
  }, []);

  useEffect(() => {
    if (CONFIG_PROBLEM) return;
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setReady(true);
      })
      .catch((error) => {
        logDev("READ SESSION ERROR:", error);
        if (mounted) setReady(true);
      });

    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!mounted) return;
      setSession(next);
      setReady(true);
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // The profile follows the signed-in member. Never inside the auth callback
  // (Supabase asks for that): this runs after it.
  useEffect(() => {
    void loadProfile(userId);
  }, [userId, loadProfile]);

  const refreshProfile = useCallback(async () => {
    await loadProfile(userId);
  }, [loadProfile, userId]);

  const signOut = useCallback(async () => {
    // 6 Dec 2026: first this phone stops getting the member's push notifications.
    await unregisterPush();
    const { error } = await supabase.auth.signOut();
    if (error) await supabase.auth.signOut({ scope: "local" });
  }, []);

  const needsOnboarding =
    Boolean(userId) && profileLoaded && !profileError && (!profile || !profile.onboarding_completed || !profile.full_name);

  const value = useMemo<SessionState>(
    () => ({
      ready,
      session,
      userId,
      email: session?.user?.email ?? "",
      profile,
      profileError,
      profileLoaded,
      needsOnboarding,
      refreshProfile,
      signOut,
    }),
    [ready, session, userId, profile, profileError, profileLoaded, needsOnboarding, refreshProfile, signOut],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = use(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
