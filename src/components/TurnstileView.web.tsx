import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { colors } from "@/constants/theme";
import { TURNSTILE_SITE_KEY } from "@/lib/env";

import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the bot check when the app runs in a web browser (`npx expo
 * start --web`): the widget runs in the page itself, as on the website.
 * The phone version is TurnstileView.tsx.
 */

export const CAPTCHA_ENABLED = Boolean(TURNSTILE_SITE_KEY);

export const CAPTCHA_MISSING_MESSAGE = "Complete the security check first.";

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  const existing = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api);
      else reject(new Error("Turnstile did not start"));
    };
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error("Turnstile could not load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

export default function TurnstileView({
  action,
  onToken,
  resetKey,
}: {
  action: "login" | "signup" | "recover";
  onToken: (token: string) => void;
  resetKey: number;
}) {
  const holder = useRef<HTMLElement | null>(null);
  const tokenRef = useRef(onToken);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    tokenRef.current = onToken;
  });

  useEffect(() => {
    if (!CAPTCHA_ENABLED) return;
    const element = holder.current;
    if (!element) return;
    let cancelled = false;
    let widgetId = "";
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        widgetId = api.render(element, {
          sitekey: TURNSTILE_SITE_KEY,
          action,
          theme: "light",
          size: "flexible",
          callback: (token: string) => tokenRef.current(token),
          "expired-callback": () => tokenRef.current(""),
          "error-callback": () => {
            tokenRef.current("");
            setProblem("The security check could not load. Check your connection.");
          },
        });
      })
      .catch(() => setProblem("The security check could not load. Check your connection."));
    return () => {
      cancelled = true;
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (widgetId && api) api.remove(widgetId);
    };
  }, [action, resetKey]);

  if (!CAPTCHA_ENABLED) {
    return (
      <T size={13} color={colors.orbitInk}>
        The security check is not set up in this copy of the app (EXPO_PUBLIC_TURNSTILE_SITE_KEY in .env.local).
      </T>
    );
  }

  return (
    <View>
      {/* A plain element: the widget draws itself into it. */}
      <div ref={(element) => { holder.current = element; }} style={{ minHeight: 65 }} aria-label="Security check" />
      {problem ? (
        <T size={13} color={colors.dangerInk} style={{ marginTop: 6 }}>
          {problem}
        </T>
      ) : null}
    </View>
  );
}
