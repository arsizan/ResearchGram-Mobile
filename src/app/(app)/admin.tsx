import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { Button, Chip, ChipRow, Tag, TextField, UnderlineTabs } from "@/components/ui/Controls";
import { ShieldCheck } from "@/components/ui/icons";
import { EmptyState, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { confirmAction, friendlyError, notify } from "@/lib/feedback";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: the admin console (the website's /admin, admins only, the
 * same database calls): numbers, reported posts (dismiss the reports or
 * remove the post with a reason the author sees), the error log and the
 * audit log. The database checks that the caller is an admin.
 */

type Overview = {
  users: number;
  new_users_7d: number;
  posts: number;
  posts_7d: number;
  messages_7d: number;
  pending_reports: number;
  reported_posts: number;
  admins: number;
};

type ReportedPost = {
  content_id: string;
  post_title: string | null;
  post_excerpt: string | null;
  post_author_id: string | null;
  post_author_name: string | null;
  report_count: number | string;
  reasons: string[] | null;
  details: string[] | null;
  last_reported_at: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
};

type AuditEntry = {
  id: number;
  occurred_at: string;
  actor_name: string | null;
  action: string;
  target_type: string | null;
  details: Record<string, unknown> | null;
};

type ErrorReport = {
  id: number;
  source: "browser" | "server";
  message: string;
  path: string | null;
  signed_in: boolean;
  occurrences: number;
  first_seen: string;
  last_seen: string;
  resolved_at: string | null;
  open_count: number | string;
};

const QUEUE_PAGE = 20;
const AUDIT_PAGE = 30;

const ACTION_LABELS: Record<string, string> = {
  "admin.added": "Admin added",
  "admin.removed": "Admin removed",
  "post.removed": "Post removed",
  "reports.dismissed": "Reports dismissed",
  "account.deleted": "Account deleted",
  "account.exported": "Data downloaded",
  "orcid.verified": "ORCID iD verified",
  "paper_access.approved": "Paper access approved",
  "paper_access.rejected": "Paper access rejected",
  "workspace.member_added": "Workspace member added",
  "workspace.member_removed": "Workspace member removed",
  "error.fixed": "Error marked as fixed",
};

function describeDetails(entry: AuditEntry) {
  const details = entry.details || {};
  const parts: string[] = [];
  if (typeof details.title === "string" && details.title) parts.push(`“${details.title}”`);
  if (typeof details.reason === "string" && details.reason) parts.push(`reason: ${details.reason}`);
  if (typeof details.note === "string" && details.note) parts.push(`note: ${details.note}`);
  if (typeof details.reports === "number") parts.push(`${details.reports} report${details.reports === 1 ? "" : "s"}`);
  if (typeof details.posts === "number") parts.push(`${details.posts} post${details.posts === 1 ? "" : "s"}`);
  if (typeof details.orcid === "string") parts.push(details.orcid);
  return parts.join(" · ");
}

export default function AdminScreen() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState<"reports" | "errors" | "audit">("reports");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [queueTab, setQueueTab] = useState<"pending" | "resolved">("pending");
  const [queue, setQueue] = useState<ReportedPost[]>([]);
  const [queueMore, setQueueMore] = useState(false);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyPostId, setBusyPostId] = useState("");
  const [errors, setErrors] = useState<ErrorReport[]>([]);
  const [showFixed, setShowFixed] = useState(false);
  const [errorsProblem, setErrorsProblem] = useState(false);
  const [busyErrorId, setBusyErrorId] = useState<number | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [auditMore, setAuditMore] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const loadOverview = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_overview");
    if (error) logDev("ADMIN OVERVIEW ERROR:", error);
    else setOverview(data as Overview);
  }, []);

  const loadQueue = useCallback(async (status: "pending" | "resolved", offset: number) => {
    setLoadingQueue(true);
    const { data, error } = await supabase.rpc("admin_report_queue", { p_status: status, p_limit: QUEUE_PAGE + 1, p_offset: offset });
    setLoadingQueue(false);
    if (error) {
      logDev("ADMIN QUEUE ERROR:", error);
      notify(friendlyError(error, "Could not load the reports."), "error");
      return;
    }
    const rows = (data || []) as ReportedPost[];
    setQueueMore(rows.length > QUEUE_PAGE);
    const page = rows.slice(0, QUEUE_PAGE);
    setQueue((current) => (offset === 0 ? page : [...current, ...page]));
  }, []);

  const loadErrors = useCallback(async (includeFixed: boolean) => {
    const { data, error } = await supabase.rpc("admin_error_reports", { p_include_fixed: includeFixed, p_limit: 50 });
    if (error) {
      logDev("ADMIN ERRORS ERROR:", error);
      setErrorsProblem(true);
      return;
    }
    setErrorsProblem(false);
    setErrors((data || []) as ErrorReport[]);
  }, []);

  const loadAudit = useCallback(async (before: number | null) => {
    setLoadingAudit(true);
    const { data, error } = await supabase.rpc("admin_audit_log", { p_limit: AUDIT_PAGE + 1, p_before: before });
    setLoadingAudit(false);
    if (error) {
      logDev("ADMIN AUDIT ERROR:", error);
      notify(friendlyError(error, "Could not load the audit log."), "error");
      return;
    }
    const rows = (data || []) as AuditEntry[];
    setAuditMore(rows.length > AUDIT_PAGE);
    const page = rows.slice(0, AUDIT_PAGE);
    setAudit((current) => (before === null ? page : [...current, ...page]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.rpc("is_admin");
      if (cancelled) return;
      if (error) logDev("IS ADMIN ERROR:", error);
      const admin = data === true;
      setIsAdmin(admin);
      if (admin) await Promise.all([loadOverview(), loadQueue("pending", 0), loadErrors(false), loadAudit(null)]);
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadOverview, loadQueue, loadErrors, loadAudit]);

  const refreshAfterAction = () => Promise.all([loadOverview(), loadQueue(queueTab, 0), loadAudit(null)]);

  const switchQueue = (status: "pending" | "resolved") => {
    if (status === queueTab) return;
    setQueueTab(status);
    setQueue([]);
    void loadQueue(status, 0);
  };

  const dismiss = async (post: ReportedPost) => {
    const ok = await confirmAction({
      title: "Dismiss these reports?",
      message: `The post stays up and its ${Number(post.report_count)} open report(s) are closed.`,
      confirmLabel: "Dismiss reports",
    });
    if (!ok) return;
    setBusyPostId(post.content_id);
    const { error } = await supabase.rpc("admin_dismiss_reports", { p_content_id: post.content_id, p_note: reasons[post.content_id]?.trim() || null });
    setBusyPostId("");
    if (error) {
      logDev("DISMISS REPORTS ERROR:", error);
      notify(friendlyError(error, "Could not dismiss the reports."), "error");
      return;
    }
    notify("Reports dismissed.", "success");
    await refreshAfterAction();
  };

  const remove = async (post: ReportedPost) => {
    const reason = reasons[post.content_id]?.trim() || "";
    if (!reason) {
      notify("Write the reason first. The author will see it.", "info");
      return;
    }
    const ok = await confirmAction({
      title: "Remove this post?",
      message: "The post, its comments and its files are deleted for everyone. The author is told why. This cannot be undone.",
      confirmLabel: "Remove post",
      tone: "danger",
    });
    if (!ok) return;
    setBusyPostId(post.content_id);
    try {
      const { data, error } = await supabase.rpc("admin_remove_post", { p_content_id: post.content_id, p_reason: reason });
      if (error) {
        logDev("REMOVE POST ERROR:", error);
        notify(friendlyError(error, "Could not remove the post."), "error");
        return;
      }
      const files = (data as { files?: { bucket: string; path: string }[] } | null)?.files || [];
      const byBucket = new Map<string, string[]>();
      files.forEach((file) => byBucket.set(file.bucket, [...(byBucket.get(file.bucket) || []), file.path]));
      let left = 0;
      for (const [bucket, paths] of byBucket) {
        const { error: removeError } = await supabase.storage.from(bucket).remove(paths);
        if (removeError) {
          logDev("REMOVE POST FILES ERROR:", removeError);
          left += paths.length;
        }
      }
      notify(
        left > 0 ? `Post removed, but ${left} file(s) could not be deleted. Delete them in Supabase Storage.` : "Post removed. The author was told why.",
        left > 0 ? "error" : "success",
      );
      setReasons((current) => {
        const next = { ...current };
        delete next[post.content_id];
        return next;
      });
      await refreshAfterAction();
    } finally {
      setBusyPostId("");
    }
  };

  const fixError = async (report: ErrorReport) => {
    if (busyErrorId) return;
    setBusyErrorId(report.id);
    const { error } = await supabase.rpc("admin_resolve_error", { p_id: report.id });
    setBusyErrorId(null);
    if (error) {
      logDev("FIX ERROR ERROR:", error);
      notify(friendlyError(error, "Could not mark the error as fixed."), "error");
      return;
    }
    notify("Marked as fixed. If it happens again, it comes back to the list.", "success");
    await Promise.all([loadErrors(showFixed), loadAudit(null)]);
  };

  if (checking) {
    return (
      <Screen>
        <Header title="Admin console" />
        <LoadingView label="Loading the admin console…" />
      </Screen>
    );
  }

  if (!isAdmin) {
    return (
      <Screen>
        <Header title="Admin console" />
        <EmptyState
          icon={ShieldCheck}
          title="Admins only"
          text="This page is for AcademicOrbit moderators. If you should have access, ask the project owner."
          actionLabel="Back to the feed"
          onAction={() => router.replace("/feed")}
        />
      </Screen>
    );
  }

  const stats = overview
    ? [
        { label: "Researchers", value: overview.users, hint: `+${overview.new_users_7d} this week` },
        { label: "Posts", value: overview.posts, hint: `+${overview.posts_7d} this week` },
        { label: "Messages this week", value: overview.messages_7d, hint: "" },
        { label: "Open reports", value: overview.pending_reports, hint: `${overview.reported_posts} post(s)` },
      ]
    : [];

  return (
    <Screen>
      <Header title="Admin console" subtitle="Every action here is recorded." border={false} />
      <UnderlineTabs
        tabs={[
          { key: "reports", label: "Reports", badge: overview?.pending_reports || undefined },
          { key: "errors", label: "Errors" },
          { key: "audit", label: "Audit log" },
        ]}
        value={tab}
        onChange={setTab}
      />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingTop: 8, paddingBottom: 40 }} style={{ backgroundColor: colors.paper }}>
        {stats.length > 0 ? (
          <View style={[styles.block, styles.stats]}>
            {stats.map((item) => (
              <View key={item.label} style={styles.stat}>
                <T weight="bold" size={22}>
                  {item.value}
                </T>
                <T size={12.5} color={colors.muted}>
                  {item.label}
                </T>
                {item.hint ? (
                  <T size={12} color={colors.success}>
                    {item.hint}
                  </T>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {tab === "reports" ? (
          <>
            <View style={[styles.block, { paddingVertical: 4 }]}>
              <ChipRow>
                <Chip label="Open" selected={queueTab === "pending"} onPress={() => switchQueue("pending")} />
                <Chip label="Closed" selected={queueTab === "resolved"} onPress={() => switchQueue("resolved")} />
              </ChipRow>
            </View>
            {queue.length === 0 && !loadingQueue ? (
              <View style={styles.block}>
                <T size={14.5} color={colors.muted}>
                  {queueTab === "pending" ? "No open reports. All clear." : "No closed reports yet."}
                </T>
              </View>
            ) : (
              <View style={{ backgroundColor: colors.sheet }}>
                {queue.map((post, index) => (
                  <View key={post.content_id}>
                    {index > 0 ? <RowLine /> : null}
                    <View style={[styles.block, { gap: 6 }]}>
                      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                        <Tag label={`${Number(post.report_count)} report${Number(post.report_count) === 1 ? "" : "s"}`} tone="red" />
                        <T size={12.5} color={colors.faint}>
                          Last report {formatDateTime(post.last_reported_at)}
                        </T>
                      </View>
                      <T weight="semibold" size={16} onPress={() => router.push(`/post/${post.content_id}`)}>
                        {post.post_title || "Untitled post"}
                      </T>
                      {post.post_excerpt ? (
                        <T size={14} color={colors.muted} numberOfLines={3}>
                          {post.post_excerpt}
                        </T>
                      ) : null}
                      <T size={13.5} color={colors.muted}>
                        By {post.post_author_name || "Unknown"}
                      </T>
                      {(post.reasons || []).length > 0 ? (
                        <T size={13.5}>Reasons: {(post.reasons || []).join(", ")}</T>
                      ) : null}
                      {(post.details || []).filter(Boolean).map((detail, detailIndex) => (
                        <T key={`${post.content_id}-${detailIndex}`} size={13.5} color={colors.muted} italic>
                          “{detail}”
                        </T>
                      ))}
                      <T weight="semibold" size={14} color={colors.primary} onPress={() => router.push(`/post/${post.content_id}`)}>
                        Open post
                      </T>
                      {queueTab === "pending" ? (
                        <>
                          <TextField
                            label="Reason or note (the author sees the reason if the post is removed)"
                            value={reasons[post.content_id] || ""}
                            onChangeText={(value) => setReasons((current) => ({ ...current, [post.content_id]: value }))}
                            multiline
                          />
                          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                            <Button label="Dismiss reports" size="sm" variant="outline" disabled={busyPostId === post.content_id} onPress={() => void dismiss(post)} />
                            <Button label="Remove post" size="sm" variant="danger" loading={busyPostId === post.content_id} onPress={() => void remove(post)} />
                          </View>
                        </>
                      ) : (
                        <T size={13.5} color={colors.muted}>
                          Closed {formatDateTime(post.resolved_at)}
                          {post.resolution_note ? ` · ${post.resolution_note}` : ""}
                        </T>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            )}
            {queueMore ? (
              <View style={{ paddingHorizontal: 16 }}>
                <Button label={loadingQueue ? "Loading…" : "Load more"} variant="outline" full disabled={loadingQueue} onPress={() => void loadQueue(queueTab, queue.length)} />
              </View>
            ) : null}
          </>
        ) : null}

        {tab === "errors" ? (
          <>
            <View style={[styles.block, { gap: 10 }]}>
              <T size={13.5} color={colors.muted} leading={1.45}>
                Errors from people&rsquo;s browsers and from the server, grouped by message and page.
              </T>
              <Button
                label={showFixed ? "Hide fixed ones" : "Show fixed ones too"}
                size="sm"
                variant="outline"
                onPress={() => {
                  const next = !showFixed;
                  setShowFixed(next);
                  void loadErrors(next);
                }}
                style={{ alignSelf: "flex-start" }}
              />
            </View>
            {errorsProblem ? (
              <View style={styles.block}>
                <T size={14.5} color={colors.dangerInk}>
                  Could not load the error log.
                </T>
              </View>
            ) : errors.length === 0 ? (
              <View style={styles.block}>
                <T size={14.5} color={colors.muted}>
                  No errors. All clear.
                </T>
              </View>
            ) : (
              <View style={{ backgroundColor: colors.sheet }}>
                {errors.map((report, index) => (
                  <View key={report.id}>
                    {index > 0 ? <RowLine /> : null}
                    <View style={[styles.block, { gap: 5 }]}>
                      <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                        <Tag label={report.source === "server" ? "Server" : "Browser"} tone={report.source === "server" ? "violet" : "blue"} />
                        <Tag label={`${report.occurrences}×`} tone="neutral" />
                        {report.resolved_at ? <Tag label="Fixed" tone="green" /> : null}
                      </View>
                      <T weight="semibold" size={14.5} selectable>
                        {report.message}
                      </T>
                      <T size={13} color={colors.muted}>
                        {report.path || "—"} · last {formatDateTime(report.last_seen)}
                        {report.signed_in ? " · signed in" : ""}
                      </T>
                      {!report.resolved_at ? (
                        <Button
                          label={busyErrorId === report.id ? "Saving…" : "Mark as fixed"}
                          size="sm"
                          variant="soft"
                          disabled={busyErrorId === report.id}
                          onPress={() => void fixError(report)}
                          style={{ alignSelf: "flex-start", marginTop: 4 }}
                        />
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </>
        ) : null}

        {tab === "audit" ? (
          <>
            <View style={{ backgroundColor: colors.sheet }}>
              {audit.map((entry, index) => (
                <View key={entry.id}>
                  {index > 0 ? <RowLine /> : null}
                  <View style={[styles.block, { gap: 3, paddingVertical: 12 }]}>
                    <T weight="semibold" size={14.5}>
                      {ACTION_LABELS[entry.action] || entry.action}
                    </T>
                    <T size={13} color={colors.muted}>
                      {entry.actor_name || "System"} · {formatDateTime(entry.occurred_at)}
                    </T>
                    {describeDetails(entry) ? (
                      <T size={13.5} color={colors.text}>
                        {describeDetails(entry)}
                      </T>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
            {auditMore ? (
              <View style={{ paddingHorizontal: 16 }}>
                <Button
                  label={loadingAudit ? "Loading…" : "Load older entries"}
                  variant="outline"
                  full
                  disabled={loadingAudit}
                  onPress={() => void loadAudit(audit[audit.length - 1]?.id ?? null)}
                />
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
  stats: { flexDirection: "row", flexWrap: "wrap", rowGap: 12 },
  stat: { width: "50%", gap: 1 },
});
