import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";

import { listenForPushTaps, pushAvailable, registerForPush } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: push notifications for the signed-in member. Saves this
 * phone's push token, and opens the right screen when a push is tapped
 * (a notification is marked as read on the way). Shows nothing; does
 * nothing in Expo Go or on the website.
 */
export default function PushHost({ userId }: { userId: string }) {
  const router = useRouter();
  // The latest router, so that the setup below runs once per member.
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    if (!userId || !pushAvailable()) return;
    let stopped = false;
    let stopListening: (() => void) | null = null;

    void (async () => {
      const stop = await listenForPushTaps((route, notificationId) => {
        if (notificationId) {
          void supabase
            .from("notifications")
            .update({ is_read: true, read_at: new Date().toISOString() })
            .eq("id", notificationId)
            .eq("recipient_id", userId)
            .then(({ error }) => {
              if (error) logDev("MARK PUSHED NOTIFICATION READ ERROR:", error);
            });
        }
        routerRef.current.push(route as never);
      });
      if (stopped) stop();
      else stopListening = stop;
      if (!stopped) await registerForPush();
    })();

    return () => {
      stopped = true;
      stopListening?.();
    };
  }, [userId]);

  return null;
}
