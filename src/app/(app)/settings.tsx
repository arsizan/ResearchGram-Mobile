import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { Button, SwitchRow, TextField } from "@/components/ui/Controls";
import { Header, LoadingView, NavRow, SectionTitle, Screen } from "@/components/ui/Screen";
import { Download, ExternalLink, FileText, KeyRound, Lock, LogOut, ShieldCheck, Trash2, UserRound, UserRoundPen } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import { openWebPage, shareTextFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Settings (the website's /settings, the same database calls):
 * the profile pages, the public page switch, change password, download my
 * data, the admin console for admins, log out, the legal pages and
 * deleting the account.
 */

const REMOVE_BATCH = 100;

export default function SettingsScreen() {
  const router = useRouter();
  const { userId, signOut } = useSession();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [publicPage, setPublicPage] = useState<boolean | null>(null);
  const [savingPublicPage, setSavingPublicPage] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void (async () => {
      const [{ data: profile, error }, { data: adminFlag }] = await Promise.all([
        supabase.from("profiles").select("public_profile").eq("id", userId).maybeSingle(),
        supabase.rpc("is_admin"),
      ]);
      if (cancelled) return;
      if (error) logDev("SETTINGS PROFILE ERROR:", error);
      const value = (profile as { public_profile?: unknown } | null)?.public_profile;
      setPublicPage(typeof value === "boolean" ? value : null);
      setIsAdmin(adminFlag === true);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const togglePublicPage = async (next: boolean) => {
    if (!userId || publicPage === null || savingPublicPage) return;
    setPublicPage(next);
    setSavingPublicPage(true);
    const { error } = await supabase.from("profiles").update({ public_profile: next }).eq("id", userId);
    setSavingPublicPage(false);
    if (error) {
      logDev("PUBLIC PAGE ERROR:", error);
      setPublicPage(!next);
      notify(friendlyError(error, "Could not change your public page."), "error");
      return;
    }
    notify(
      next
        ? "Your public page is on. People without an account can now find your profile and public posts."
        : "Your public page is off. Only signed-in members can see your profile now.",
      "success",
    );
  };

  const downloadData = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { data, error } = await supabase.rpc("export_my_data");
      if (error || !data) {
        logDev("EXPORT DATA ERROR:", error);
        notify(friendlyError(error, "Could not prepare your data."), "error");
        return;
      }
      const day = new Date().toISOString().slice(0, 10);
      await shareTextFile(`academicorbit-data-${day}.json`, JSON.stringify(data, null, 2));
    } catch (error) {
      logDev("EXPORT DATA ERROR:", error);
      notify("Could not save your data on this phone.", "error");
    } finally {
      setDownloading(false);
    }
  };

  const deleteAccount = async () => {
    if (deleteText.trim() !== "DELETE") {
      notify("Type DELETE in capital letters to confirm.", "info");
      return;
    }
    const confirmed = await confirmAction({
      title: "Delete your account permanently?",
      message: "Your profile, posts, comments, messages, files and the workspaces you own are deleted for good. This cannot be undone.",
      confirmLabel: "Delete my account",
      tone: "danger",
    });
    if (!confirmed) return;
    setDeleting(true);
    try {
      // Files first (the database cannot remove them), then the account.
      const { data: files, error: listError } = await supabase.rpc("my_storage_objects");
      if (listError) throw listError;
      const byBucket = new Map<string, string[]>();
      ((files || []) as { bucket_id: string; name: string }[]).forEach((file) => {
        byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) || []), file.name]);
      });
      for (const [bucket, paths] of byBucket) {
        for (let start = 0; start < paths.length; start += REMOVE_BATCH) {
          const { error: removeError } = await supabase.storage.from(bucket).remove(paths.slice(start, start + REMOVE_BATCH));
          if (removeError) throw removeError;
        }
      }
      const { error } = await supabase.rpc("delete_my_account", { p_confirm: "DELETE" });
      if (error) throw error;
      await supabase.auth.signOut({ scope: "local" });
      notify("Your account was deleted. Thank you for using AcademicOrbit.", "success");
    } catch (error) {
      logDev("DELETE ACCOUNT ERROR:", error);
      notify(friendlyError(error, "Could not delete your account. Please try again."), "error");
      setDeleting(false);
    }
  };

  const logOut = async () => {
    const ok = await confirmAction({ title: "Log out?", message: "You will need to log in again on this phone.", confirmLabel: "Log out" });
    if (ok) await signOut();
  };

  return (
    <Screen>
      <Header title="Settings" />
      {loading ? (
        <LoadingView />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }}>
          <SectionTitle>Profile</SectionTitle>
          <View>
            <NavRow
              icon={UserRound}
              title="Your profile"
              text="Your posts, research, skills and interests, as other members see them."
              onPress={() => router.push("/profile")}
            />
            <NavRow
              icon={UserRoundPen}
              title="Profile details"
              text="Role, academic level, research area, expertise and the rest of your profile setup."
              onPress={() => router.push("/onboarding")}
              last
            />
          </View>

          {publicPage !== null ? (
            <>
              <SectionTitle>Visibility</SectionTitle>
              <View style={styles.block}>
                <SwitchRow
                  title="Public page"
                  text={
                    publicPage
                      ? "On: people without an account and search engines can see your profile and your public posts. Your email address and private posts are never shown."
                      : "Off: only signed-in members can see your profile and posts."
                  }
                  value={publicPage}
                  onChange={(next) => void togglePublicPage(next)}
                  disabled={savingPublicPage}
                />
                {publicPage ? (
                  <T
                    weight="semibold"
                    size={14.5}
                    color={colors.primary}
                    onPress={() => void openWebPage(`${SITE_URL}/scholar/${userId}`)}
                    accessibilityRole="link"
                    style={{ marginTop: 10 }}
                  >
                    View your public page ↗
                  </T>
                ) : null}
              </View>
            </>
          ) : null}

          <SectionTitle>Account</SectionTitle>
          <View>
            <NavRow icon={KeyRound} title="Change password" text="We email you a link to set a new password." onPress={() => router.push("/forgot-password")} />
            <NavRow
              icon={Download}
              title={downloading ? "Preparing your data…" : "Download my data"}
              text="Your profile, posts, comments, requests, connections and messages, as one JSON file."
              onPress={downloading ? undefined : () => void downloadData()}
            />
            {isAdmin ? (
              <NavRow icon={ShieldCheck} title="Admin console" text="Reported posts, error reports and the audit log." onPress={() => router.push("/admin")} />
            ) : null}
            <NavRow icon={LogOut} title="Log out" text="Sign out of AcademicOrbit on this device." onPress={() => void logOut()} right={<View />} last />
          </View>

          <SectionTitle>Legal</SectionTitle>
          <View>
            <NavRow
              icon={Lock}
              title="Privacy Policy"
              text="What we store about you and why."
              onPress={() => void openWebPage(`${SITE_URL}/privacy`)}
              right={<ExternalLink size={18} color={colors.faint} />}
            />
            <NavRow
              icon={FileText}
              title="Terms of Service"
              text="The rules for using AcademicOrbit."
              onPress={() => void openWebPage(`${SITE_URL}/terms`)}
              right={<ExternalLink size={18} color={colors.faint} />}
              last
            />
          </View>

          <SectionTitle>Delete account</SectionTitle>
          <View style={styles.block}>
            {!showDelete ? (
              <>
                <T size={14.5} color={colors.muted} leading={1.45}>
                  Deletes your profile, posts, comments, messages and files for good.
                </T>
                <Button label="Delete my account…" variant="dangerOutline" icon={Trash2} onPress={() => setShowDelete(true)} style={{ marginTop: 12, alignSelf: "flex-start" }} />
              </>
            ) : (
              <View style={{ gap: 12 }}>
                <T weight="bold" size={17} color={colors.dangerInk}>
                  Delete account
                </T>
                <T size={14.5} color={colors.text} leading={1.45}>
                  This permanently deletes your profile, posts, comments, messages, uploaded files and connections, and the workspaces you own (for all their members). Download your data first if you want a copy.
                </T>
                <TextField
                  label="Type DELETE to confirm"
                  value={deleteText}
                  onChangeText={setDeleteText}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  autoComplete="off"
                />
                <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
                  <Button
                    label={deleting ? "Deleting…" : "Delete my account permanently"}
                    variant="danger"
                    loading={deleting}
                    disabled={deleting || deleteText.trim() !== "DELETE"}
                    onPress={() => void deleteAccount()}
                  />
                  <Button
                    label="Cancel"
                    variant="outline"
                    disabled={deleting}
                    onPress={() => {
                      setShowDelete(false);
                      setDeleteText("");
                    }}
                  />
                </View>
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
});
