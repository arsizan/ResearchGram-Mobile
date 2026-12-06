import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, ProgressBar, SelectField, SwitchRow, TextField } from "@/components/ui/Controls";
import { ErrorView, goBack, Header, LoadingView, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { chooseAction, confirmAction, friendlyError, notify } from "@/lib/feedback";
import { profileCompletion } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: "Complete your AcademicOrbit profile" (the website's
 * /onboarding): the same fields, rules and saving. New members come here
 * first; later it opens from the profile reminder.
 */

const ROLE_OPTIONS = [
  { value: "student", label: "Student" },
  { value: "faculty", label: "Faculty" },
  { value: "alumni", label: "Alumni" },
];

const WHY = [
  "Better researcher suggestions",
  "Better alumni recommendations",
  "Better mentor matching",
  "Better collaborator matching",
  "More trustworthy profile",
];

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <T weight="bold" size={19}>
        {title}
      </T>
      {text ? (
        <T size={14.5} color={colors.muted} leading={1.45} style={{ marginTop: 4 }}>
          {text}
        </T>
      ) : null}
      <View style={{ gap: 16, marginTop: 16 }}>{children}</View>
    </View>
  );
}

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId, email, needsOnboarding, refreshProfile, signOut } = useSession();
  // Whether this is the first setup (kept as it was when the screen opened).
  const [firstTime] = useState(needsOnboarding);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("");
  const [userRole, setUserRole] = useState("student");
  const [academicLevel, setAcademicLevel] = useState("");
  const [skills, setSkills] = useState("");
  const [interests, setInterests] = useState("");
  const [bio, setBio] = useState("");
  const [researchArea, setResearchArea] = useState("");
  const [expertise, setExpertise] = useState("");
  const [batch, setBatch] = useState("");
  const [session, setSession] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [currentPosition, setCurrentPosition] = useState("");
  const [companyOrInstitution, setCompanyOrInstitution] = useState("");
  const [officeHours, setOfficeHours] = useState("");
  const [profilePicUrl, setProfilePicUrl] = useState("");
  const [mentorshipAvailable, setMentorshipAvailable] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    void (async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "full_name, email, department, skills, interests, bio, user_role, academic_level, batch, session, graduation_year, current_position, company_or_institution, research_area, expertise, office_hours, mentorship_available, profile_pic_url",
        )
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;
      if (error) {
        logDev("LOAD ONBOARDING PROFILE ERROR:", error);
        setLoadError(true);
        setLoading(false);
        return;
      }
      if (data) {
        setFullName(data.full_name || "");
        setDepartment(data.department || "");
        setSkills(data.skills || "");
        setInterests(data.interests || "");
        setBio(data.bio || "");
        setUserRole(data.user_role || "student");
        setAcademicLevel(data.academic_level || "");
        setBatch(data.batch || "");
        setSession(data.session || "");
        setGraduationYear(data.graduation_year ? String(data.graduation_year) : "");
        setCurrentPosition(data.current_position || "");
        setCompanyOrInstitution(data.company_or_institution || "");
        setResearchArea(data.research_area || "");
        setExpertise(data.expertise || "");
        setOfficeHours(data.office_hours || "");
        setMentorshipAvailable(Boolean(data.mentorship_available));
        setProfilePicUrl(data.profile_pic_url || "");
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, attempt]);

  const completionScore = useMemo(
    () =>
      profileCompletion({
        full_name: fullName,
        department,
        user_role: userRole,
        academic_level: academicLevel,
        skills,
        interests,
        bio,
        research_area: researchArea,
        expertise: expertise || skills,
        profile_pic_url: profilePicUrl,
        batch,
        session,
        graduation_year: graduationYear,
        current_position: currentPosition,
        company_or_institution: companyOrInstitution,
      }).score,
    [fullName, department, userRole, academicLevel, skills, interests, bio, researchArea, expertise, profilePicUrl, batch, session, graduationYear, currentPosition, companyOrInstitution],
  );

  const validateForm = () => {
    if (!fullName.trim()) return "Full name is required.";
    if (!department.trim()) return "Department is required.";
    if (!userRole.trim()) return "User role is required.";
    if (!academicLevel.trim()) return "Academic level is required.";
    if (!skills.trim()) return "Skills are required.";
    if (!interests.trim()) return "Research interests are required.";
    if (userRole === "student") {
      if (!batch.trim()) return "Batch is required for students.";
      if (!session.trim()) return "Session is required for students.";
    }
    if (userRole === "alumni") {
      if (!graduationYear.trim()) return "Graduation year is required for alumni.";
      if (!currentPosition.trim()) return "Current position is required for alumni.";
      if (!companyOrInstitution.trim()) return "Company or institution is required for alumni.";
    }
    if (userRole === "faculty" && !companyOrInstitution.trim()) return "Institution is required for faculty.";
    if (graduationYear.trim()) {
      const year = Number(graduationYear.trim());
      const latest = new Date().getFullYear() + 10;
      if (!Number.isInteger(year) || year < 1950 || year > latest) {
        return `Graduation year must be a year between 1950 and ${latest}, for example 2022.`;
      }
    }
    return null;
  };

  const save = async () => {
    if (saving) return;
    const problem = validateForm();
    if (problem) {
      notify(problem, "error");
      return;
    }
    setSaving(true);
    const now = new Date().toISOString();
    const { error } = await supabase.from("profiles").upsert(
      {
        id: userId,
        email,
        full_name: fullName.trim(),
        department: department.trim(),
        skills: skills.trim(),
        interests: interests.trim(),
        bio: bio.trim() || null,
        user_role: userRole,
        academic_level: academicLevel.trim(),
        batch: batch.trim() || null,
        session: session.trim() || null,
        graduation_year: graduationYear.trim() ? Number(graduationYear.trim()) : null,
        current_position: currentPosition.trim() || null,
        company_or_institution: companyOrInstitution.trim() || null,
        research_area: researchArea.trim() || null,
        expertise: expertise.trim() || skills.trim(),
        office_hours: officeHours.trim() || null,
        mentorship_available: mentorshipAvailable,
        onboarding_completed: true,
        profile_completion_score: completionScore,
        profile_completed_at: completionScore >= 70 ? now : null,
        updated_at: now,
      },
      { onConflict: "id" },
    );
    if (error) {
      logDev("SAVE ONBOARDING ERROR:", error);
      notify(friendlyError(error, "Could not save your profile."), "error");
      setSaving(false);
      return;
    }
    await refreshProfile();
    setSaving(false);
    notify("Profile saved!", "success");
    if (firstTime) router.replace("/feed");
    else goBack("/profile");
  };

  const chooseRole = async () => {
    const choice = await chooseAction({
      title: "User type",
      options: ROLE_OPTIONS.map((option) => ({ ...option, selected: option.value === userRole })),
    });
    if (choice) setUserRole(choice);
  };

  const logOut = async () => {
    const ok = await confirmAction({ title: "Log out?", message: "You can finish your profile next time you log in.", confirmLabel: "Log out" });
    if (ok) await signOut();
  };

  const roleLabel = ROLE_OPTIONS.find((option) => option.value === userRole)?.label ?? userRole;

  return (
    <Screen>
      <Header
        title={firstTime ? "Welcome to AcademicOrbit" : "Complete your profile"}
        back={!firstTime}
        right={
          firstTime ? (
            <T weight="semibold" size={15} color={colors.primary} onPress={() => void logOut()} accessibilityRole="button" style={{ paddingHorizontal: 10 }}>
              Log out
            </T>
          ) : undefined
        }
      />
      {loading ? (
        <LoadingView label="Loading profile setup…" />
      ) : loadError ? (
        <ErrorView text="Could not load your profile." onRetry={() => setAttempt((count) => count + 1)} />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 32, gap: 8 }}>
            {/* Title and how complete the profile is */}
            <View style={styles.section}>
              <T weight="bold" size={25} leading={1.2}>
                Complete your AcademicOrbit profile
              </T>
              <T size={15} color={colors.muted} leading={1.45} style={{ marginTop: 8 }}>
                This information helps AcademicOrbit suggest better researchers, alumni, mentors, collaborators, papers, and workspaces for you.
              </T>
              {email ? (
                <T size={13.5} color={colors.faint} style={{ marginTop: 6 }}>
                  {email}
                </T>
              ) : null}
              <View style={styles.score}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                  <T weight="semibold" size={14} color={colors.primary}>
                    Profile completion
                  </T>
                  <T weight="bold" size={26} color={colors.primaryDark}>
                    {completionScore}%
                  </T>
                </View>
                <ProgressBar value={completionScore} color={colors.primary} />
              </View>
            </View>

            <Section title="Basic academic information">
              <TextField label="Full name *" value={fullName} onChangeText={setFullName} placeholder="Your full name" autoComplete="name" />
              <TextField label="Department *" value={department} onChangeText={setDepartment} placeholder="Computer Science and Engineering" />
              <SelectField label="User type *" value={roleLabel} onPress={() => void chooseRole()} />
              <TextField
                label="Academic level *"
                value={academicLevel}
                onChangeText={setAcademicLevel}
                placeholder="BSc, MSc, PhD, Lecturer, Professor…"
              />
              {userRole === "student" ? (
                <>
                  <TextField label="Batch *" value={batch} onChangeText={setBatch} placeholder="Example: 15th Batch" />
                  <TextField label="Session *" value={session} onChangeText={setSession} placeholder="Example: 2020-21" />
                </>
              ) : null}
              {userRole === "alumni" ? (
                <>
                  <TextField
                    label="Graduation year *"
                    value={graduationYear}
                    onChangeText={(value) => setGraduationYear(value.replace(/[^0-9]/g, "").slice(0, 4))}
                    placeholder="Example: 2022"
                    keyboardType="number-pad"
                    maxLength={4}
                  />
                  <TextField
                    label="Current position *"
                    value={currentPosition}
                    onChangeText={setCurrentPosition}
                    placeholder="Software Engineer, Researcher…"
                  />
                </>
              ) : null}
              {userRole === "alumni" || userRole === "faculty" ? (
                <TextField
                  label="Company / Institution *"
                  value={companyOrInstitution}
                  onChangeText={setCompanyOrInstitution}
                  placeholder="PUST, Google, University, Research Lab…"
                />
              ) : null}
            </Section>

            <Section title="Research profile">
              <TextField label="Skills *" value={skills} onChangeText={setSkills} placeholder="Python, Machine Learning, React, Data Mining" />
              <TextField
                label="Research interests *"
                value={interests}
                onChangeText={setInterests}
                placeholder="AI, NLP, IoT, Cybersecurity, Bioinformatics"
              />
              <TextField
                label="Research area"
                value={researchArea}
                onChangeText={setResearchArea}
                placeholder="Artificial Intelligence and Natural Language Processing"
              />
              <TextField label="Expertise" value={expertise} onChangeText={setExpertise} placeholder="Deep Learning, LLMs, Data Analysis…" />
              <TextField label="Bio" value={bio} onChangeText={setBio} placeholder="Write a short academic introduction…" multiline />
            </Section>

            <Section title="Mentorship" text="This helps students find faculty, alumni, and senior researchers.">
              <SwitchRow title="Available for mentorship" value={mentorshipAvailable} onChange={setMentorshipAvailable} />
              <TextField label="Office hours" value={officeHours} onChangeText={setOfficeHours} placeholder="Example: Friday 8 PM - 10 PM" />
            </Section>

            <View style={[styles.section, { backgroundColor: colors.ink }]}>
              <T weight="bold" size={19} color={colors.white}>
                Why this matters
              </T>
              <View style={{ gap: 6, marginTop: 12 }}>
                {WHY.map((line) => (
                  <T key={line} size={15} color="#dbe4ff" leading={1.4}>
                    • {line}
                  </T>
                ))}
              </View>
            </View>

            <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
              <Button label={saving ? "Saving…" : "Save and continue"} size="lg" full loading={saving} onPress={() => void save()} />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 20 },
  score: { marginTop: 18, gap: 10, borderRadius: 14, backgroundColor: colors.primarySoft, padding: 14 },
});
