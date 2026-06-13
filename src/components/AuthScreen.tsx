import {
    KeyboardAvoidingView,
    Platform,
    Pressable,
    SafeAreaView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import type { AuthMode } from "../types/researchgram";

type AuthScreenProps = {
  authMode: AuthMode;
  email: string;
  password: string;
  loading: boolean;
  onChangeAuthMode: (mode: AuthMode) => void;
  onChangeEmail: (value: string) => void;
  onChangePassword: (value: string) => void;
  onLogin: () => void;
  onSignup: () => void;
};

export function AuthScreen({
  authMode,
  email,
  password,
  loading,
  onChangeAuthMode,
  onChangeEmail,
  onChangePassword,
  onLogin,
  onSignup,
}: AuthScreenProps) {
  return (
    <SafeAreaView style={styles.authScreen}>
      <StatusBar barStyle="light-content" />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.authWrapper}
      >
        <View style={styles.brandBadge}>
          <Text style={styles.brandBadgeText}>RG</Text>
        </View>

        <Text style={styles.authTitle}>ResearchGram</Text>
        <Text style={styles.authSubtitle}>
          A mobile research collaboration space for students, faculty, and
          alumni.
        </Text>

        <View style={styles.authCard}>
          <View style={styles.modeSwitch}>
            <Pressable
              style={[
                styles.modeButton,
                authMode === "login" && styles.modeButtonActive,
              ]}
              onPress={() => onChangeAuthMode("login")}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  authMode === "login" && styles.modeButtonTextActive,
                ]}
              >
                Login
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.modeButton,
                authMode === "signup" && styles.modeButtonActive,
              ]}
              onPress={() => onChangeAuthMode("signup")}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  authMode === "signup" && styles.modeButtonTextActive,
                ]}
              >
                Sign up
              </Text>
            </Pressable>
          </View>

          <TextInput
            placeholder="Email address"
            placeholderTextColor="#94a3b8"
            value={email}
            onChangeText={onChangeEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />

          <TextInput
            placeholder="Password"
            placeholderTextColor="#94a3b8"
            value={password}
            onChangeText={onChangePassword}
            secureTextEntry
            style={styles.input}
          />

          <Pressable
            style={[
              styles.primaryButton,
              loading && styles.primaryButtonDisabled,
            ]}
            onPress={authMode === "login" ? onLogin : onSignup}
            disabled={loading}
          >
            <Text style={styles.primaryButtonText}>
              {loading
                ? "Please wait..."
                : authMode === "login"
                  ? "Login to ResearchGram"
                  : "Create account"}
            </Text>
          </Pressable>

          <Text style={styles.authHint}>
            Use the same account you use on the ResearchGram website.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  authScreen: {
    flex: 1,
    backgroundColor: "#0f172a",
  },
  authWrapper: {
    flex: 1,
    padding: 22,
    justifyContent: "center",
  },
  brandBadge: {
    width: 76,
    height: 76,
    borderRadius: 24,
    backgroundColor: "#2563eb",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  brandBadgeText: {
    color: "white",
    fontSize: 28,
    fontWeight: "900",
  },
  authTitle: {
    color: "white",
    fontSize: 34,
    fontWeight: "900",
    textAlign: "center",
  },
  authSubtitle: {
    color: "#cbd5e1",
    textAlign: "center",
    lineHeight: 21,
    marginTop: 10,
    marginBottom: 26,
  },
  authCard: {
    backgroundColor: "white",
    borderRadius: 28,
    padding: 18,
  },
  modeSwitch: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderRadius: 18,
    padding: 4,
    marginBottom: 16,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: "center",
  },
  modeButtonActive: {
    backgroundColor: "#0f172a",
  },
  modeButtonText: {
    fontWeight: "800",
    color: "#64748b",
  },
  modeButtonTextActive: {
    color: "white",
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
    color: "#0f172a",
    fontSize: 15,
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: "white",
    fontWeight: "900",
    fontSize: 15,
  },
  authHint: {
    color: "#64748b",
    textAlign: "center",
    fontSize: 12,
    marginTop: 14,
    lineHeight: 18,
  },
});
