import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import { Platform } from "react-native";

import { colors } from "@/constants/theme";

import { routeForLink } from "./notifications";
import { supabase } from "./supabase";
import { logDev } from "./util";

/*
 * 6 Dec 2026: push notifications on the phone. The installed app (APK) asks
 * once for permission, gets this phone's Expo push token and saves it with
 * register_push_token(). The database then sends a push for every new
 * notification and every new chat message (a trigger calls Expo's push
 * service; see supabase/migrations/20261206000000_push_notifications.sql in
 * the website project).
 *
 * Expo Go and the website cannot receive pushes, so there nothing here runs
 * and expo-notifications is never even loaded (it would only print warnings).
 */

type Notifications = typeof import("expo-notifications");
type NotificationResponse = import("expo-notifications").NotificationResponse;

/** Android notification channels: people can turn each one off in the phone's settings. */
const CHANNEL_ALERTS = "default";
const CHANNEL_MESSAGES = "messages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the database puts in a push (see send_push in the SQL file). */
type PushData = {
  kind?: unknown;
  id?: unknown;
  link?: unknown;
  conversationId?: unknown;
};

let loading: Promise<Notifications | null> | null = null;
let myToken: string | null = null;
let openConversationId: string | null = null;
const handled = new Set<string>();

/** True in the installed app on Android or iOS; false in Expo Go and on the web. */
export function pushAvailable() {
  return Platform.OS !== "web" && !isRunningInExpoGo();
}

function loadNotifications(): Promise<Notifications | null> {
  if (!pushAvailable()) return Promise.resolve(null);
  if (!loading) {
    loading = import("expo-notifications")
      .then((module) => {
        // A push that arrives while the app is open shows as a banner, except
        // a message for the chat that is open on the screen right now.
        module.setNotificationHandler({
          handleNotification: async (notification) => {
            const data = (notification.request.content.data || {}) as PushData;
            const inOpenChat = data.kind === "message" && typeof data.conversationId === "string" && data.conversationId === openConversationId;
            return {
              shouldShowBanner: !inOpenChat,
              shouldShowList: !inOpenChat,
              shouldPlaySound: !inOpenChat,
              shouldSetBadge: false,
            };
          },
        });
        return module;
      })
      .catch((error) => {
        logDev("PUSH MODULE ERROR:", error);
        return null;
      });
  }
  return loading;
}

function projectId(): string | null {
  const fromConfig = (Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined)?.eas?.projectId;
  const fromEas = Constants.easConfig?.projectId;
  const id = typeof fromConfig === "string" && fromConfig ? fromConfig : fromEas;
  return typeof id === "string" && id ? id : null;
}

/**
 * Asks for permission (once; Android 13 and newer show the question) and
 * saves this phone's push token for the signed-in member. Safe to call on
 * every start: the database only updates the row.
 */
export async function registerForPush(): Promise<void> {
  const Notifications = await loadNotifications();
  if (!Notifications) return;
  try {
    if (Platform.OS === "android") {
      // Android 13 asks for permission only after a channel exists.
      await Notifications.setNotificationChannelAsync(CHANNEL_ALERTS, {
        name: "Notifications",
        description: "Requests, comments and other activity",
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: colors.primary,
        vibrationPattern: [0, 250, 200, 250],
      });
      await Notifications.setNotificationChannelAsync(CHANNEL_MESSAGES, {
        name: "Messages",
        description: "New chat messages",
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: colors.primary,
        vibrationPattern: [0, 250, 200, 250],
      });
    }

    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) return;

    const id = projectId();
    if (!id) {
      logDev("PUSH: no EAS project id in app.json (run eas init)");
      return;
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    if (!token) return;

    const { error } = await supabase.rpc("register_push_token", { p_token: token, p_platform: Platform.OS });
    if (error) {
      logDev("REGISTER PUSH TOKEN ERROR:", error);
      return;
    }
    myToken = token;
  } catch (error) {
    // No Google Play services, offline, or Firebase not set up: the app works
    // as before, just without pushes.
    logDev("PUSH SETUP ERROR:", error);
  }
}

/** Before signing out: this phone stops getting the member's pushes. Never waits more than 4 seconds. */
export async function unregisterPush(): Promise<void> {
  const token = myToken;
  if (!token) return;
  myToken = null;
  const removal = Promise.resolve(supabase.rpc("unregister_push_token", { p_token: token }))
    .then(({ error }) => {
      if (error) logDev("UNREGISTER PUSH TOKEN ERROR:", error);
    })
    .catch((error: unknown) => logDev("UNREGISTER PUSH TOKEN ERROR:", error));
  await Promise.race([removal, new Promise((resolve) => setTimeout(resolve, 4000))]);
}

/** The app screen a tapped push leads to, or null. Only known, checked paths. */
export function routeForPush(data: PushData | null | undefined): string | null {
  if (!data) return null;
  if (data.kind === "message") {
    return typeof data.conversationId === "string" && UUID.test(data.conversationId) ? `/messages/${data.conversationId}` : "/messages";
  }
  if (data.kind === "notification") {
    return routeForLink(typeof data.link === "string" ? data.link : null) ?? "/notifications";
  }
  return null;
}

/**
 * Follows tapped pushes: the one that opened the app, and every later one.
 * `open` gets the screen to show and, for a notification, its id (to mark
 * it as read). Returns a function that stops listening.
 */
export async function listenForPushTaps(open: (route: string, notificationId: string | null) => void): Promise<() => void> {
  const Notifications = await loadNotifications();
  if (!Notifications) return () => {};

  const follow = (response: NotificationResponse | null) => {
    if (!response) return;
    const request = response.notification.request;
    if (handled.has(request.identifier)) return;
    handled.add(request.identifier);
    const data = (request.content.data || {}) as PushData;
    const route = routeForPush(data);
    if (!route) return;
    const notificationId = data.kind === "notification" && typeof data.id === "string" && UUID.test(data.id) ? data.id : null;
    open(route, notificationId);
  };

  try {
    follow(Notifications.getLastNotificationResponse());
    Notifications.clearLastNotificationResponse();
  } catch (error) {
    logDev("PUSH LAST RESPONSE ERROR:", error);
  }
  const subscription = Notifications.addNotificationResponseReceivedListener(follow);
  return () => subscription.remove();
}

async function dismissWhere(match: (data: PushData) => boolean) {
  const Notifications = await loadNotifications();
  if (!Notifications) return;
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    await Promise.all(
      shown
        .filter((item) => match((item.request.content.data || {}) as PushData))
        .map((item) => Notifications.dismissNotificationAsync(item.request.identifier)),
    );
  } catch (error) {
    logDev("PUSH DISMISS ERROR:", error);
  }
}

/** A chat is on the screen: no banners for it, and its old pushes leave the tray. */
export function enterConversation(conversationId: string) {
  openConversationId = conversationId;
  void dismissWhere((data) => data.kind === "message" && data.conversationId === conversationId);
}

export function leaveConversation(conversationId: string) {
  if (openConversationId === conversationId) openConversationId = null;
}

/** The Alerts tab is open: notification pushes leave the tray. */
export function clearAlertPushes() {
  void dismissWhere((data) => data.kind === "notification");
}
