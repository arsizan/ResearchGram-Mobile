import { Link } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import AuthShell from "@/components/AuthShell";
import TurnstileView, { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from "@/components/TurnstileView";
import { Button, TextField } from "@/components/ui/Controls";
import { Mail } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { friendlyAuthError } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";

/*
 * 6 Dec 2026: log in with email and password and the bot check, like the
 * website's /auth/login. After logging in the app opens the Feed.
 */
export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  const handleLogin = async () => {
    if (loading) return;
    setErrorMessage("");
    if (!email.trim() || !password) {
      setErrorMessage("Enter your email and password.");
      return;
    }
    if (CAPTCHA_ENABLED && !captchaToken) {
      setErrorMessage(CAPTCHA_MISSING_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        ...(CAPTCHA_ENABLED ? { options: { captchaToken } } : {}),
      });
      if (error) setErrorMessage(friendlyAuthError(error, "Could not log in. Please try again."));
      // On success the session changes and the app opens the Feed by itself.
    } catch (error) {
      setErrorMessage(friendlyAuthError(error, "Could not log in. Please try again."));
    } finally {
      setLoading(false);
      setCaptchaToken("");
      setCaptchaReset((n) => n + 1);
    }
  };

  return (
    <AuthShell title="Welcome back" intro="Log in to pick up your research conversations where you left them.">
      <View style={{ gap: 16 }}>
        <TextField
          label="Email"
          icon={Mail}
          value={email}
          onChangeText={setEmail}
          placeholder="you@university.edu"
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
            <T weight="semibold" size={14}>
              Password
            </T>
            <Link href={{ pathname: "/forgot-password", params: { email: email.trim() } }} asChild>
              <T weight="semibold" size={14} color={colors.primary} accessibilityRole="link">
                Forgot password?
              </T>
            </Link>
          </View>
          <TextField
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            secret
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={handleLogin}
          />
        </View>

        <TurnstileView action="login" onToken={setCaptchaToken} resetKey={captchaReset} />

        {errorMessage ? (
          <View style={{ backgroundColor: colors.dangerSoft, borderRadius: 12, padding: 12 }} accessibilityRole="alert">
            <T size={15} color={colors.dangerInk}>
              {errorMessage}
            </T>
          </View>
        ) : null}

        <Button label={loading ? "Logging in…" : "Log in"} size="lg" full loading={loading} onPress={handleLogin} />

        <T size={15} color={colors.muted} align="center" style={{ marginTop: 4 }}>
          Don&apos;t have an account?{" "}
          <Link href="/signup" asChild>
            <T weight="semibold" size={15} color={colors.primary} accessibilityRole="link">
              Sign up
            </T>
          </Link>
        </T>
      </View>
    </AuthShell>
  );
}
