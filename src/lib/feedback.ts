/*
 * 6 Dec 2026: messages and questions for the member, shown by
 * <FeedbackHost /> (mounted once in the root layout). The same helpers as
 * the website's lib/feedback.ts, plus the two a phone needs: a list of
 * choices that slides up from the bottom (chooseAction) and a short text
 * question (askText).
 *
 *   notify("Post link copied.", "success");
 *   if (!(await confirmAction({ title: "Hide this post?" }))) return;
 *   const pick = await chooseAction({ options: [{ label: "Copy link", value: "copy" }] });
 */

export type NoticeKind = "success" | "error" | "info";

export type Notice = { id: number; kind: NoticeKind; message: string };

export type ConfirmRequest = {
  kind: "confirm";
  id: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: "default" | "danger";
  resolve: (confirmed: boolean) => void;
};

export type ActionOption<T extends string = string> = {
  label: string;
  value: T;
  /** One line under the label. */
  hint?: string;
  tone?: "default" | "danger";
  /** Shown with a check mark (the current choice of a picker). */
  selected?: boolean;
  disabled?: boolean;
  /** Starts a new group with this title above it. */
  group?: string;
};

export type ActionRequest = {
  kind: "actions";
  id: number;
  title?: string;
  message?: string;
  options: ActionOption[];
  resolve: (value: string | null) => void;
};

export type TextRequest = {
  kind: "text";
  id: number;
  title: string;
  message?: string;
  placeholder?: string;
  initial: string;
  confirmLabel: string;
  multiline: boolean;
  /** The answer may be empty (the caller uses a default then). */
  allowEmpty: boolean;
  maxLength?: number;
  resolve: (value: string | null) => void;
};

export type DialogRequest = ConfirmRequest | ActionRequest | TextRequest;

type NoticeListener = (notice: Notice) => void;
type DialogListener = (dialog: DialogRequest) => void;

const noticeListeners = new Set<NoticeListener>();
const dialogListeners = new Set<DialogListener>();
const pendingNotices: Notice[] = [];
const pendingDialogs: DialogRequest[] = [];
let nextId = 1;

export function notify(message: string, kind: NoticeKind = "info") {
  const notice: Notice = { id: nextId++, kind, message };
  if (noticeListeners.size === 0) {
    pendingNotices.push(notice);
    if (pendingNotices.length > 5) pendingNotices.shift();
    return;
  }
  noticeListeners.forEach((listener) => listener(notice));
}

export function subscribeToNotices(listener: NoticeListener) {
  noticeListeners.add(listener);
  pendingNotices.splice(0).forEach((notice) => listener(notice));
  return () => {
    noticeListeners.delete(listener);
  };
}

export function subscribeToDialogs(listener: DialogListener) {
  dialogListeners.add(listener);
  pendingDialogs.splice(0).forEach((dialog) => listener(dialog));
  return () => {
    dialogListeners.delete(listener);
  };
}

function openDialog(dialog: DialogRequest) {
  if (dialogListeners.size === 0) {
    pendingDialogs.push(dialog);
    return;
  }
  dialogListeners.forEach((listener) => listener(dialog));
}

export function confirmAction(options: {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
}) {
  return new Promise<boolean>((resolve) => {
    openDialog({
      kind: "confirm",
      id: nextId++,
      title: options.title,
      message: options.message ?? "",
      confirmLabel: options.confirmLabel ?? "OK",
      cancelLabel: options.cancelLabel ?? "Cancel",
      tone: options.tone ?? "default",
      resolve,
    });
  });
}

export function chooseAction<T extends string>(options: {
  title?: string;
  message?: string;
  options: ActionOption<T>[];
}) {
  return new Promise<T | null>((resolve) => {
    openDialog({
      kind: "actions",
      id: nextId++,
      title: options.title,
      message: options.message,
      options: options.options,
      resolve: resolve as (value: string | null) => void,
    });
  });
}

export function askText(options: {
  title: string;
  message?: string;
  placeholder?: string;
  initial?: string;
  confirmLabel?: string;
  multiline?: boolean;
  allowEmpty?: boolean;
  maxLength?: number;
}) {
  return new Promise<string | null>((resolve) => {
    openDialog({
      kind: "text",
      id: nextId++,
      title: options.title,
      message: options.message,
      placeholder: options.placeholder,
      initial: options.initial ?? "",
      confirmLabel: options.confirmLabel ?? "Send",
      multiline: options.multiline ?? true,
      allowEmpty: options.allowEmpty ?? false,
      maxLength: options.maxLength,
      resolve,
    });
  });
}

type ErrorLike = {
  code?: unknown;
  message?: string;
  status?: unknown;
  statusCode?: unknown;
};

/** True when there was no answer from the server (the change may have happened anyway). */
export function isUnclearFailure(error: unknown) {
  if (!error || typeof error !== "object") return true;
  const code = (error as ErrorLike).code;
  return code === undefined || code === null || code === "";
}

/** True when Supabase refused a request because the bot check failed or was missing. */
export function isCaptchaError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === "captcha_failed" || String(message || "").toLowerCase().includes("captcha");
}

/**
 * A Supabase, Postgres, storage or network error as a sentence a member can
 * act on (the website's wording). Raw database messages are never shown.
 */
export function friendlyError(error: unknown, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  const e = (typeof error === "object" ? error : { message: String(error) }) as ErrorLike;
  const code = e.code === undefined || e.code === null ? "" : String(e.code);
  const message = (e.message || "").toLowerCase();
  const status = Number(e.status ?? e.statusCode ?? 0);

  if (code === "P0001" || code === "P0002") return e.message || fallback;

  if (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("network request failed") ||
    message.includes("load failed") ||
    message.includes("fetch failed")
  ) {
    return "Network problem. Check your internet connection and try again.";
  }

  if (
    code === "PGRST301" ||
    code === "PGRST303" ||
    message.includes("jwt expired") ||
    message.includes("invalid jwt") ||
    message.includes("refresh token")
  ) {
    return "Your session has expired. Please log in again.";
  }

  if (code === "23505" || message.includes("duplicate key")) return "This already exists.";

  if (
    code === "42501" ||
    status === 401 ||
    status === 403 ||
    message.includes("row-level security") ||
    message.includes("permission denied")
  ) {
    return "You don't have permission to do that.";
  }

  if (code === "23503") return "This item no longer exists, or something else depends on it.";
  if (code === "22001") return "Some of the text is too long.";
  if (["23502", "23514", "22P02", "22023", "22007"].includes(code)) {
    return "Some of the information is missing or not valid.";
  }
  if (code === "PGRST116") return "This item was not found.";
  if (code === "57014" || message.includes("timeout") || message.includes("timed out")) {
    return "This took too long. Please try again.";
  }
  if (status === 413 || message.includes("exceeded the maximum allowed size") || message.includes("payload too large")) {
    return "The file is too large.";
  }
  if (message.includes("mime type") || message.includes("invalid_mime_type")) {
    return "This file type is not allowed.";
  }
  if (status === 429 || message.includes("rate limit") || message.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  return fallback;
}

/** Sign-in, sign-up and password errors (their messages are written for people). */
export function friendlyAuthError(error: unknown, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  const e = (typeof error === "object" ? error : { message: String(error) }) as ErrorLike;
  const code = e.code === undefined || e.code === null ? "" : String(e.code);
  const message = (e.message || "").toLowerCase();

  if (isCaptchaError(e)) return "The security check failed or expired. Complete it again, then retry.";
  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "Email or password is incorrect.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Confirm your email first. Check your inbox for the link.";
  }
  if (code === "user_already_exists" || message.includes("already registered")) {
    return "An account with this email already exists. Log in instead.";
  }
  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    Number(e.status) === 429 ||
    message.includes("rate limit")
  ) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "Network problem. Check your internet connection and try again.";
  }
  return e.message || fallback;
}
