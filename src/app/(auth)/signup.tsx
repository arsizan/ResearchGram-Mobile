import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import AuthShell from "@/components/AuthShell";
import TurnstileView, { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from "@/components/TurnstileView";
import { Button, CheckRow, TextField } from "@/components/ui/Controls";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { friendlyAuthError } from "@/lib/feedback";
import { openWebPage } from "@/lib/files";
import { MINIMUM_AGE, PASSWORD_HINT, passwordProblem, TERMS_VERSION } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: create an account, like the website's /auth/signup: name,
 * email, password, department and skills, the two consent boxes (18+, Terms
 * and Privacy Policy) and the bot check. The database makes the profile from
 * these details (the on_auth_user_created trigger) and stores the consent.
 */
export default function SignupScreen() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [department, setDepartment] = useState("");
  const [skills, setSkills] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [consentProblem, setConsentProblem] = useState<"" | "age" | "terms">("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(true);

  const showError = (text: string) => {
    setMessageIsError(true);
    setMessage(text);
  };

  const handleSignUp = async () => {
    if (loading) return;
    setMessage("");
    setConsentProblem("");
    if (!fullName.trim()) return showError("Please enter your full name.");
    if (!email.trim()) return showError("Please enter your email.");
    if (!password.trim()) return showError("Please enter your password.");
    const problem = passwordProblem(password);
    if (problem) return showError(problem);
    if (!ageConfirmed) {
      setConsentProblem("age");
      return showError(`AcademicOrbit accounts are for people aged ${MINIMUM_AGE} or older. Tick the box to confirm your age.`);
    }
    if (!termsAccepted) {
      setConsentProblem("terms");
      return showError("Accept the Terms of Service and the Privacy Policy to create an account.");
    }
    if (CAPTCHA_ENABLED && !captchaToken) return showError(CAPTCHA_MISSING_MESSAGE);

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            department: department.trim(),
            skills: skills.trim(),
            terms_version: TERMS_VERSION,
            age_confirmed: true,
          },
          ...(CAPTCHA_ENABLED ? { captchaToken } : {}),
        },
      });
      if (error) return showError(friendlyAuthError(error, "Signup failed. Please try again."));
      if (!data.user) return showError("Signup failed. Please try again.");
      if (!data.session) {
        setMessageIsError(false);
        setMessage("Account created. Check your email for the confirmation link, then log in.");
        return;
      }
      // Signed in straight away: the app opens the profile setup by itself.
    } catch (error) {
      logDev("SIGNUP ERROR:", error);
      showError(friendlyAuthError(error, "Signup failed. Please try again."));
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaReset((n) => n + 1);
    }
  };

  const link = (label: string, path: string) => (
    <T weight="semibold" size={15} color={colors.primary} onPress={() => openWebPage(`${SITE_URL}${path}`)} accessibilityRole="link">
      {label}
    </T>
  );

  return (
    <AuthShell title="Join AcademicOrbit" intro="Create your AcademicOrbit profile. It is free for students, faculty and alumni.">
      <View style={{ gap: 16 }}>
        <TextField label="Full name" value={fullName} onChangeText={setFullName} placeholder="Your full name" autoComplete="name" textContentType="name" />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@university.edu"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="Password"
          secret
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          hint={PASSWORD_HINT}
        />
        <TextField label="Department" value={department} onChangeText={setDepartment} placeholder="e.g. CSE" />
        <TextField label="Skills" value={skills} onChangeText={setSkills} placeholder="e.g. AI, Machine Learning, Java" />

        <View style={{ borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 10, gap: 4 }}>
          <T weight="semibold" size={15} style={{ marginBottom: 2 }}>
            Before you join
          </T>
          <CheckRow
            checked={ageConfirmed}
            invalid={consentProblem === "age"}
            onChange={(value) => {
              setAgeConfirmed(value);
              if (consentProblem === "age") setConsentProblem("");
            }}
          >
            <T size={15}>I am {MINIMUM_AGE} years old or older.</T>
          </CheckRow>
          <CheckRow
            checked={termsAccepted}
            invalid={consentProblem === "terms"}
            onChange={(value) => {
              setTermsAccepted(value);
              if (consentProblem === "terms") setConsentProblem("");
            }}
          >
            <T size={15}>
              I agree to the {link("Terms of Service", "/terms")} and the {link("Privacy Policy", "/privacy")}.
            </T>
          </CheckRow>
        </View>

        <TurnstileView action="signup" onToken={setCaptchaToken} resetKey={captchaReset} />

        {message ? (
          <View
            style={{ backgroundColor: messageIsError ? colors.dangerSoft : colors.successSoft, borderRadius: 12, padding: 12 }}
            accessibilityRole="alert"
          >
            <T size={15} color={messageIsError ? colors.dangerInk : colors.success}>
              {message}
            </T>
          </View>
        ) : null}

        <Button label={loading ? "Creating account…" : "Create account"} size="lg" full loading={loading} onPress={handleSignUp} />

        <T size={15} color={colors.muted} align="center">
          Already have an account?{" "}
          <Link href="/login" asChild>
            <T weight="semibold" size={15} color={colors.primary} accessibilityRole="link">
              Log in
            </T>
          </Link>
        </T>
      </View>
    </AuthShell>
  );
}
