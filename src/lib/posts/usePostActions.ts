import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Share } from "react-native";

import { SITE_URL } from "../env";
import { askText, chooseAction, confirmAction, friendlyError, notify } from "../feedback";
import { createNotification } from "../notifications";
import { supabase } from "../supabase";
import { logDev } from "../util";
import { PUBLIC_BUCKET_NAME } from "./loadPosts";
import type { Post } from "./types";

/*
 * 6 Dec 2026: what a reader can do with a post (save, comment, ask to
 * collaborate, ask for the full paper, share, copy the link, hide, report,
 * remove preview pictures). The same database writes as the website's
 * lib/posts/usePostActions.ts; the forms are phone sheets instead of drawers.
 *
 * `patchPost` changes a post on screen at once; `refresh` reloads the list
 * afterwards so the numbers come from the database.
 */

export const REPORT_REASONS = [
  { value: "spam", label: "Spam or misleading" },
  { value: "plagiarism", label: "Plagiarism / academic misconduct" },
  { value: "harassment", label: "Harassment or abuse" },
  { value: "off_topic", label: "Off-topic or low quality" },
  { value: "copyright", label: "Copyright infringement" },
  { value: "other", label: "Other" },
] as const;

export function postLink(postId: string) {
  return `${SITE_URL}/feed?post=${postId}`;
}

export function usePostActions({
  userId,
  fullName,
  refresh,
  patchPost,
}: {
  userId: string;
  fullName: string;
  refresh: () => Promise<void> | void;
  patchPost?: (postId: string, patch: Partial<Post>) => void;
}) {
  const router = useRouter();
  const [busyPostId, setBusyPostId] = useState<string | null>(null);

  const reload = async () => {
    try {
      await refresh();
    } catch (error) {
      logDev("POST REFRESH ERROR:", error);
    }
  };

  const toggleSave = async (post: Post) => {
    if (!userId || busyPostId === post.id) return;
    setBusyPostId(post.id);
    const saved = post.is_saved;
    patchPost?.(post.id, {
      is_saved: !saved,
      save_count: Math.max(0, post.save_count + (saved ? -1 : 1)),
    });
    const { error } = saved
      ? await supabase.from("saved_posts").delete().eq("user_id", userId).eq("content_id", post.id)
      : await supabase.from("saved_posts").insert({ user_id: userId, content_id: post.id });
    setBusyPostId(null);
    if (error) {
      logDev("SAVE POST ERROR:", error);
      patchPost?.(post.id, { is_saved: saved, save_count: post.save_count });
      notify(
        friendlyError(error, saved ? "Could not remove the post from your saved list." : "Could not save the post."),
        "error",
      );
      return;
    }
    await reload();
  };

  /** Resolves true when the comment was posted. */
  const addComment = async (post: Post, text: string) => {
    const commentText = text.trim();
    if (!commentText) {
      notify("Write a comment first.", "info");
      return false;
    }
    if (!userId) return false;
    const { error } = await supabase.from("comments").insert({
      content_id: post.id,
      user_id: userId,
      comment_text: commentText,
    });
    if (error) {
      logDev("COMMENT INSERT ERROR:", error);
      notify(friendlyError(error, "Could not post your comment."), "error");
      return false;
    }
    await reload();
    if (post.user_id && post.user_id !== userId) {
      await createNotification({
        recipientId: post.user_id,
        actorId: userId,
        notificationType: "comment",
        title: "New comment on your post",
        body: `${fullName || "A researcher"} commented on your post: ${post.title || "Untitled post"}`,
        linkUrl: `/feed?post=${post.id}`,
        contentId: post.id,
      });
    }
    return true;
  };

  const askToCollaborate = async (post: Post) => {
    if (!userId || !post.user_id) return;
    if (post.user_id === userId) {
      notify("You cannot request collaboration on your own post.", "info");
      return;
    }
    if (post.has_requested) {
      notify("You already sent a collaboration request for this post.", "info");
      return;
    }
    const draft = await askText({
      title: "Ask to collaborate",
      message: post.title || undefined,
      placeholder: "Briefly describe your interest, your background, and how you'd like to collaborate…",
      confirmLabel: "Send request",
      allowEmpty: true,
      maxLength: 2000,
    });
    if (draft === null) return;
    const message = draft.trim() || "I am interested in collaborating on this research work.";
    setBusyPostId(post.id);
    const { data: inserted, error } = await supabase
      .from("research_requests")
      .insert({
        content_id: post.id,
        requester_id: userId,
        receiver_id: post.user_id,
        request_type: "collaboration",
        message,
        status: "pending",
      })
      .select("id")
      .single();
    setBusyPostId(null);
    if (error) {
      logDev("COLLABORATION REQUEST ERROR:", error);
      notify(
        error.code === "23505"
          ? "You already sent a collaboration request for this post."
          : friendlyError(error, "Could not send the collaboration request."),
        "error",
      );
      return;
    }
    patchPost?.(post.id, { has_requested: true, request_count: post.request_count + 1 });
    notify("Collaboration request sent.", "success");
    await reload();
    await createNotification({
      recipientId: post.user_id,
      actorId: userId,
      notificationType: "collaboration_request",
      title: "New collaboration request",
      body: `${fullName || "A researcher"} requested to collaborate on: ${post.title || "Untitled post"}`,
      linkUrl: "/requests",
      contentId: post.id,
      requestId: inserted?.id,
      requestKind: "research",
    });
  };

  const requestFullPaper = async (post: Post) => {
    if (!userId || !post.user_id) return;
    if (post.user_id === userId) {
      notify("This is your own paper.", "info");
      return;
    }
    if (post.paper_access_request_status) {
      notify(`Access request already ${post.paper_access_request_status}.`, "info");
      return;
    }
    const draft = await askText({
      title: "Request full paper access",
      message: post.title || undefined,
      placeholder: "Why do you need the full paper? (research purpose, citation, peer review, etc.)",
      confirmLabel: "Request access",
      allowEmpty: true,
      maxLength: 2000,
    });
    if (draft === null) return;
    const reason = draft.trim() || "I would like to read the full paper for academic/research purpose.";
    setBusyPostId(post.id);
    const { data: inserted, error } = await supabase
      .from("paper_access_requests")
      .insert({
        content_id: post.id,
        requester_id: userId,
        owner_id: post.user_id,
        reason,
        status: "pending",
      })
      .select("id")
      .single();
    setBusyPostId(null);
    if (error) {
      logDev("PAPER ACCESS REQUEST ERROR:", error);
      notify(
        error.code === "23505"
          ? "You already asked for access to this paper."
          : friendlyError(error, "Could not send the access request."),
        "error",
      );
      return;
    }
    patchPost?.(post.id, { paper_access_request_status: "pending" });
    notify("Full paper access request sent.", "success");
    await reload();
    await createNotification({
      recipientId: post.user_id,
      actorId: userId,
      notificationType: "paper_access_request",
      title: "New full paper access request",
      body: `${fullName || "A researcher"} requested access to your paper: ${post.title || "Untitled paper"}`,
      linkUrl: "/requests",
      contentId: post.id,
      requestId: inserted?.id,
      requestKind: "paper_access",
    });
  };

  const sharePost = async (post: Post) => {
    try {
      await Share.share({
        message: `${post.title || "A post on AcademicOrbit"}\n${postLink(post.id)}`,
        url: postLink(post.id),
      });
    } catch (error) {
      logDev("SHARE POST ERROR:", error);
    }
  };

  const copyLink = async (post: Post) => {
    await Clipboard.setStringAsync(postLink(post.id));
    notify("Post link copied.", "success");
  };

  const hidePost = async (post: Post) => {
    if (!userId) return;
    const confirmed = await confirmAction({
      title: "Hide this post?",
      message: "It will no longer appear in your feed. You can still open it from a direct link.",
      confirmLabel: "Hide post",
    });
    if (!confirmed) return;
    const { error } = await supabase.from("hidden_posts").insert({ content_id: post.id, user_id: userId });
    if (error && error.code !== "23505") {
      logDev("HIDE POST ERROR:", error);
      notify(friendlyError(error, "Could not hide the post."), "error");
      return;
    }
    await reload();
    notify("Post hidden from your feed.", "success");
  };

  const reportPost = async (post: Post) => {
    if (!userId) return;
    if (post.user_id === userId) {
      notify("You cannot report your own post.", "info");
      return;
    }
    const reason = await chooseAction({
      title: "Report this post",
      message: "Why are you reporting it?",
      options: REPORT_REASONS.map((item) => ({ label: item.label, value: item.value })),
    });
    if (!reason) return;
    const details = await askText({
      title: "Details (optional)",
      placeholder: "Add any context that will help our team review this report…",
      confirmLabel: "Submit report",
      allowEmpty: true,
      maxLength: 2000,
    });
    if (details === null) return;
    const { error } = await supabase.from("post_reports").insert({
      content_id: post.id,
      reporter_id: userId,
      reason,
      details: details.trim() || null,
      status: "pending",
    });
    if (error) {
      if (error.code === "23505") {
        notify("You have already reported this post.", "info");
        return;
      }
      logDev("REPORT POST ERROR:", error);
      notify(friendlyError(error, "Could not send the report."), "error");
      return;
    }
    notify("Report submitted. Thank you for helping keep AcademicOrbit safe.", "success");
  };

  const removePreviews = async (post: Post) => {
    if (!userId || post.user_id !== userId) return;
    const confirmed = await confirmAction({
      title: "Remove the preview pictures?",
      message: "The pictures made from your files are taken off this post. The post and its files stay as they are.",
      confirmLabel: "Remove pictures",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusyPostId(post.id);
    try {
      const { data, error } = await supabase
        .from("paper_extracted_images")
        .delete()
        .eq("content_id", post.id)
        .select("storage_path");
      if (error) throw error;
      const paths = ((data || []) as { storage_path: string | null }[])
        .map((row) => row.storage_path)
        .filter((path): path is string => Boolean(path));
      if (paths.length > 0) {
        const { error: removeError } = await supabase.storage.from(PUBLIC_BUCKET_NAME).remove(paths);
        if (removeError) logDev("REMOVE PREVIEW FILES ERROR:", removeError);
      }
      patchPost?.(post.id, { previews: [] });
      await reload();
      notify("The preview pictures were removed.", "success");
    } catch (error) {
      logDev("REMOVE PREVIEWS ERROR:", error);
      notify(friendlyError(error, "Could not remove the preview pictures."), "error");
    } finally {
      setBusyPostId(null);
    }
  };

  /** The "…" menu of a post. */
  const openMenu = async (post: Post) => {
    const own = post.user_id === userId;
    const options = [
      { label: "Copy post link", value: "copy" },
      { label: "Share post", value: "share" },
      own
        ? { label: "Find collaborators", value: "similar", hint: "Members whose skills match this post" }
        : { label: "Similar research", value: "similar", hint: "Published papers on the same topic" },
      ...(own && (post.previews?.length ?? 0) > 0 ? [{ label: "Remove preview pictures", value: "previews" }] : []),
      ...(!own
        ? [
            { label: "Hide from feed", value: "hide" },
            { label: "Report post", value: "report", tone: "danger" as const },
          ]
        : []),
    ];
    const choice = await chooseAction({ title: post.title || "Post options", options });
    if (choice === "copy") await copyLink(post);
    else if (choice === "share") await sharePost(post);
    else if (choice === "similar") {
      router.push(
        own
          ? `/recommendations?postId=${post.id}`
          : `/discover?q=${encodeURIComponent((post.title || post.keywords || "").slice(0, 200))}`,
      );
    }
    else if (choice === "previews") await removePreviews(post);
    else if (choice === "hide") await hidePost(post);
    else if (choice === "report") await reportPost(post);
  };

  return {
    busyPostId,
    toggleSave,
    addComment,
    askToCollaborate,
    requestFullPaper,
    sharePost,
    copyLink,
    hidePost,
    reportPost,
    removePreviews,
    openMenu,
  };
}

export type PostActions = ReturnType<typeof usePostActions>;
