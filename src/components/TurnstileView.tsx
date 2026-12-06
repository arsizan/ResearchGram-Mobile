import { useState } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";

import { colors } from "@/constants/theme";
import { SITE_URL, TURNSTILE_SITE_KEY } from "@/lib/env";

import { T } from "./ui/Text";

/*
 * 6 Dec 2026: Cloudflare Turnstile, the bot check Supabase asks for on
 * sign-up, login and "forgot password" (the website's TurnstileWidget).
 * A phone app cannot run the widget directly, so it runs in a small web
 * view that says it is www.academicorbit.com (the widget only works on the
 * site's own address). It hands the form a token; a token works once, so
 * the form changes `resetKey` after every attempt to get a new one.
 */

export const CAPTCHA_ENABLED = Boolean(TURNSTILE_SITE_KEY);

export const CAPTCHA_MISSING_MESSAGE = "Complete the security check first.";

function widgetPage(action: string) {
  const options = JSON.stringify({ sitekey: TURNSTILE_SITE_KEY, action, theme: "light", size: "flexible" });
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}#w{display:flex;justify-content:center}</style></head>
<body><div id="w"></div>
<script>
function send(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m));}
function go(){try{var o=${options};o.callback=function(t){send({type:"token",token:t});};
o["expired-callback"]=function(){send({type:"expired"});};o["timeout-callback"]=function(){send({type:"expired"});};
o["error-callback"]=function(){send({type:"error"});};window.turnstile.render("#w",o);}catch(e){send({type:"error"});}}
</script>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer onload="go()" onerror="send({type:'error'})"></script>
</body></html>`;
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
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);

  if (!CAPTCHA_ENABLED) {
    return (
      <T size={13} color={colors.orbitInk}>
        The security check is not set up in this copy of the app (EXPO_PUBLIC_TURNSTILE_SITE_KEY in .env.local).
      </T>
    );
  }

  const onMessage = (event: WebViewMessageEvent) => {
    let message: { type?: string; token?: string } = {};
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message.type === "token" && message.token) {
      setProblem("");
      onToken(message.token);
    } else if (message.type === "expired") {
      onToken("");
    } else if (message.type === "error") {
      onToken("");
      setProblem("The security check could not load. Check your connection.");
    }
  };

  return (
    <View>
      <View style={{ height: 72, borderRadius: 12, overflow: "hidden", backgroundColor: colors.paper }}>
        <WebView
          key={`${resetKey}-${attempt}`}
          source={{ html: widgetPage(action), baseUrl: `${SITE_URL}/` }}
          originWhitelist={["*"]}
          onMessage={onMessage}
          javaScriptEnabled
          scrollEnabled={false}
          setSupportMultipleWindows={false}
          style={{ backgroundColor: "transparent" }}
          accessibilityLabel="Security check"
        />
      </View>
      {problem ? (
        <T
          size={13}
          color={colors.dangerInk}
          style={{ marginTop: 6 }}
          onPress={() => {
            setProblem("");
            setAttempt((value) => value + 1);
          }}
          accessibilityRole="button"
        >
          {problem} Tap to try again.
        </T>
      ) : null}
    </View>
  );
}
