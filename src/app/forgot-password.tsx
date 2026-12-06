import { Link, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import AuthShell from "@/components/AuthShell";
import TurnstileView, { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from "@/components/TurnstileView";
import { Button, TextField } from "@/components/ui/Controls";
import { goBack } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { friendlyAuthError, isCaptchaError } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: "Forgot password" and Settings' "Change password": Supabase
 * emails a link; the new password is set on the website's
 * /auth/reset-password page (the link opens in the browser). The answer never
 * says whether an account exists for the address.
 */
export default function ForgotPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { session, email: myEmail } = useSession();
  const [email, setEmail] = useState(typeof params.email === "string" && params.email ? params.email : myEmail);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  const handleSend = async () => {
    if (loading) return;
    setMessage("");
    setErrorMessage("");
    if (!email.trim()) {
      setErrorMessage("Please enter your email address.");
      return;
    }
    if (CAPTCHA_ENABLED && !captchaToken) {
      setErrorMessage(CAPTCHA_MISSING_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${SITE_URL}/auth/reset-password`,
        ...(CAPTCHA_ENABLED ? { captchaToken } : {}),
      });
      if (error && isCaptchaError(error)) {
        setErrorMessage(friendlyAuthError(error));
        return;
      }
      if (error) logDev("PASSWORD RESET REQUEST ERROR:", error);
      setMessage("If an account exists for this email, a password reset link has been sent. Open it on this phone or a computer.");
    } catch (error) {
      logDev("PASSWORD RESET ERROR:", error);
      setErrorMessage("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaReset((n) => n + 1);
    }
  };

  return (
    <AuthShell
      title={session ? "Change password" : "Reset your password"}
      intro="Enter your email address and we will send you a link to set a new password."
    >
      <View style={{ gap: 16 }}>
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@university.edu"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <TurnstileView action="recover" onToken={setCaptchaToken} resetKey={captchaReset} />
        {errorMessage ? (
          <View style={{ backgroundColor: colors.dangerSoft, borderRadius: 12, padding: 12 }} accessibilityRole="alert">
            <T size={15} color={colors.dangerInk}>
              {errorMessage}
            </T>
          </View>
        ) : null}
        {message ? (
          <View style={{ backgroundColor: colors.successSoft, borderRadius: 12, padding: 12 }} accessibilityRole="alert">
            <T size={15} color={colors.success}>
              {message}
            </T>
          </View>
        ) : null}
        <Button label={loading ? "Sending…" : "Send reset link"} size="lg" full loading={loading} onPress={handleSend} />
        {session ? (
          <Button label="Back" variant="outline" full onPress={() => goBack("/settings")} />
        ) : (
          <T size={15} color={colors.muted} align="center">
            Remembered it?{" "}
            <Link href="/login" asChild>
              <T weight="semibold" size={15} color={colors.primary} accessibilityRole="link">
                Log in
              </T>
            </Link>
          </T>
        )}
      </View>
    </AuthShell>
  );
}
