import { usePreventRemove, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, TextField } from "@/components/ui/Controls";
import { ErrorView, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import { cleanOrcidId, isValidOrcidId } from "@/lib/profile";
import { type CompletionFields, profileCompletion } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: "Edit profile" (the website's profile edit mode, the same
 * save): name, department, skills, research interests, bio, ORCID iD and
 * the research profile links. The rest of the profile setup (role, level,
 * batch, …) is in "Complete your profile".
 */

type Form = {
  full_name: string;
  department: string;
  skills: string;
  interests: string;
  bio: string;
  orcid_id: string;
  google_scholar_url: string;
  researchgate_url: string;
  personal_website_url: string;
};

const EMPTY: Form = {
  full_name: "",
  department: "",
  skills: "",
  interests: "",
  bio: "",
  orcid_id: "",
  google_scholar_url: "",
  researchgate_url: "",
  personal_website_url: "",
};

export default function EditProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId, email, refreshProfile } = useSession();
  const [form, setForm] = useState<Form>(EMPTY);
  const [saved, setSaved] = useState<(CompletionFields & Form) | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const { data, error } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (cancelled) return;
      if (error) {
        logDev("LOAD PROFILE FOR EDIT ERROR:", error);
        setFailed(true);
        setLoading(false);
        return;
      }
      const row = (data || {}) as Partial<Form> & CompletionFields;
      const next: Form = {
        full_name: row.full_name ?? "",
        department: row.department ?? "",
        skills: row.skills ?? "",
        interests: row.interests ?? "",
        bio: row.bio ?? "",
        orcid_id: row.orcid_id ?? "",
        google_scholar_url: row.google_scholar_url ?? "",
        researchgate_url: row.researchgate_url ?? "",
        personal_website_url: row.personal_website_url ?? "",
      };
      setForm(next);
      setSaved({ ...row, ...next });
      setFailed(false);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  const changed = Boolean(saved) && (Object.keys(EMPTY) as (keyof Form)[]).some((key) => (saved?.[key] ?? "") !== form[key]);

  // After saving, `saving` stays true until the screen closes, so leaving does not ask.
  usePreventRemove(changed && !saving, ({ repeat }) => {
    void confirmAction({
      title: "Discard your changes?",
      message: "What you changed on this screen is not saved yet.",
      confirmLabel: "Discard",
      cancelLabel: "Keep editing",
      tone: "danger",
    }).then((discard) => {
      if (discard) repeat();
    });
  });

  const set = (key: keyof Form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  const save = async () => {
    if (saving || !userId) return;
    if (!isValidOrcidId(form.orcid_id)) {
      notify("Invalid ORCID iD. Example format: 0000-0002-1825-0097", "error");
      return;
    }
    setSaving(true);
    const completion = profileCompletion({
      ...(saved ?? {}),
      full_name: form.full_name,
      department: form.department,
      skills: form.skills,
      interests: form.interests,
      bio: form.bio,
    });
    const { error } = await supabase.from("profiles").upsert({
      id: userId,
      email,
      full_name: form.full_name,
      department: form.department,
      skills: form.skills,
      interests: form.interests,
      bio: form.bio,
      orcid_id: cleanOrcidId(form.orcid_id) || null,
      google_scholar_url: form.google_scholar_url.trim() || null,
      researchgate_url: form.researchgate_url.trim() || null,
      personal_website_url: form.personal_website_url.trim() || null,
      profile_completion_score: completion.score,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      logDev("SAVE PROFILE ERROR:", error);
      notify(friendlyError(error, "Could not save your profile."), "error");
      setSaving(false);
      return;
    }
    notify("Profile saved!", "success");
    void refreshProfile();
    router.back();
  };

  return (
    <Screen>
      <Header
        title="Edit profile"
        right={
          !loading && !failed ? (
            <Button label={saving ? "Saving…" : "Save"} size="sm" loading={saving} onPress={() => void save()} style={{ marginRight: 4, alignSelf: "center" }} />
          ) : undefined
        }
      />
      {loading ? (
        <LoadingView />
      ) : failed ? (
        <ErrorView text="Could not load your profile." onRetry={() => setAttempt((count) => count + 1)} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 8 }}>
            <View style={styles.section}>
              <T weight="bold" size={18}>
                About you
              </T>
              <TextField label="Full name" value={form.full_name} onChangeText={set("full_name")} placeholder="Your full name" autoComplete="name" />
              <TextField label="Department" value={form.department} onChangeText={set("department")} placeholder="Computer Science and Engineering" />
              <TextField label="Skills" value={form.skills} onChangeText={set("skills")} placeholder="Python, Machine Learning, React" hint="Separate them with commas." />
              <TextField
                label="Research interests"
                value={form.interests}
                onChangeText={set("interests")}
                placeholder="AI, NLP, IoT, Bioinformatics"
                hint="Separate them with commas."
              />
              <TextField label="Bio" value={form.bio} onChangeText={set("bio")} placeholder="Write a short academic introduction…" multiline />
            </View>

            <View style={styles.section}>
              <T weight="bold" size={18}>
                Research profiles
              </T>
              <TextField
                label="ORCID iD"
                value={form.orcid_id}
                onChangeText={set("orcid_id")}
                placeholder="0000-0002-1825-0097"
                hint="Enter only your ORCID iD or full ORCID URL."
                autoCapitalize="characters"
                autoCorrect={false}
              />
              <TextField
                label="Google Scholar profile URL"
                value={form.google_scholar_url}
                onChangeText={set("google_scholar_url")}
                placeholder="https://scholar.google.com/citations?user=..."
                autoCapitalize="none"
                keyboardType="url"
              />
              <TextField
                label="ResearchGate profile URL"
                value={form.researchgate_url}
                onChangeText={set("researchgate_url")}
                placeholder="https://www.researchgate.net/profile/..."
                autoCapitalize="none"
                keyboardType="url"
              />
              <TextField
                label="Personal website"
                value={form.personal_website_url}
                onChangeText={set("personal_website_url")}
                placeholder="https://your-website.com"
                autoCapitalize="none"
                keyboardType="url"
              />
            </View>

            <View style={styles.section}>
              <T size={14} color={colors.muted} leading={1.45}>
                Role, academic level, batch, research area, expertise and mentorship are in your profile setup.
              </T>
              <Button label="Open profile setup" variant="outline" onPress={() => router.push("/onboarding")} style={{ alignSelf: "flex-start" }} />
            </View>

            <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
              <Button label={saving ? "Saving…" : "Save changes"} size="lg" full loading={saving} onPress={() => void save()} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 18, gap: 16 },
});
