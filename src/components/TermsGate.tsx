import { usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { friendlyError } from "@/lib/feedback";
import { openWebPage } from "@/lib/files";
import { MINIMUM_AGE, TERMS_DATE_LABEL, TERMS_VERSION } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

import { Button, CheckRow } from "./ui/Controls";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the website's TermsGate. Accounts made before the current
 * Terms and Privacy Policy accept them once. It asks only when the database
 * expects this version (current_terms_version()), and never when the check
 * itself fails, so an error cannot lock anyone out. Profile and Settings stay
 * open, so someone who does not agree can download their data or delete
 * their account.
 */

type Need = "none" | "first" | "updated";

export default function TermsGate() {
  const { userId, signOut } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [need, setNeed] = useState<Need>("none");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    Promise.all([
      supabase.from("user_consents").select("terms_version").eq("user_id", userId).maybeSingle(),
      supabase.rpc("current_terms_version"),
    ])
      .then(([consent, current]) => {
        if (cancelled) return;
        if (consent.error || current.error) {
          logDev("TERMS CHECK ERROR:", consent.error || current.error);
          return;
        }
        if (current.data !== TERMS_VERSION) return;
        if (!consent.data) setNeed("first");
        else if ((consent.data as { terms_version: string }).terms_version !== TERMS_VERSION) setNeed("updated");
      })
      .catch((error) => logDev("TERMS CHECK ERROR:", error));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const open = need !== "none" && !pathname.startsWith("/profile") && !pathname.startsWith("/settings");

  const handleAccept = async () => {
    if (saving) return;
    setProblem("");
    if (!ageConfirmed) {
      setProblem(`AcademicOrbit is for people aged ${MINIMUM_AGE} or older. Tick the box to confirm your age.`);
      return;
    }
    if (!accepted) {
      setProblem("Tick the box to accept the Terms of Service and the Privacy Policy.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("accept_terms", { p_version: TERMS_VERSION, p_age_confirmed: true });
    setSaving(false);
    if (error) {
      logDev("ACCEPT TERMS ERROR:", error);
      setProblem(friendlyError(error, "Could not save your answer. Please try again."));
      return;
    }
    setNeed("none");
  };

  const link = (label: string, path: string) => (
    <T weight="semibold" size={15} color={colors.primary} onPress={() => openWebPage(`${SITE_URL}${path}`)} accessibilityRole="link">
      {label}
    </T>
  );

  return (
    <Modal visible={open} animationType="slide" onRequestClose={() => undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.sheet }}
        contentContainerStyle={{ padding: 24, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, gap: 14 }}
      >
        <T weight="semibold" size={26} accessibilityRole="header">
          Our Terms and Privacy Policy
        </T>
        <T size={16} color={colors.muted} leading={1.55}>
          {need === "updated" ? (
            <>
              We updated our {link("Terms of Service", "/terms")} and our {link("Privacy Policy", "/privacy")} on{" "}
              {TERMS_DATE_LABEL}. Please read them and confirm to continue.
              {"\n\n"}New: your profile and the posts you publish as public get a public page that people without an
              account and search engines can read. Your email address, private posts and restricted papers are never
              shown, and you can switch the page off in Settings.
            </>
          ) : (
            <>
              AcademicOrbit now has {link("Terms of Service", "/terms")} and a {link("Privacy Policy", "/privacy")}. They
              explain what we store, who can see it and the rules for using AcademicOrbit. Please read them and confirm to
              continue.
            </>
          )}
        </T>
        <View style={{ gap: 6, marginTop: 6 }}>
          <CheckRow checked={ageConfirmed} onChange={setAgeConfirmed}>
            <T size={16}>I am {MINIMUM_AGE} years old or older.</T>
          </CheckRow>
          <CheckRow checked={accepted} onChange={setAccepted}>
            <T size={16}>I agree to the Terms of Service and the Privacy Policy.</T>
          </CheckRow>
        </View>
        {problem ? (
          <View style={{ backgroundColor: colors.dangerSoft, borderRadius: 12, padding: 12 }} accessibilityRole="alert">
            <T size={15} color={colors.dangerInk}>
              {problem}
            </T>
          </View>
        ) : null}
        <Button label={saving ? "Saving…" : "Agree and continue"} size="lg" full loading={saving} onPress={handleAccept} />
        <Button label="Log out" variant="outline" full onPress={() => void signOut()} />
        <T size={14} color={colors.muted} leading={1.5}>
          Do not agree? Log out, or open{" "}
          <T weight="semibold" size={14} color={colors.primary} onPress={() => router.push("/settings")} accessibilityRole="link">
            Settings
          </T>{" "}
          to download your data or delete your account.
        </T>
      </ScrollView>
    </Modal>
  );
}
