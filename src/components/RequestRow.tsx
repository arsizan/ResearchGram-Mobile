import { useRouter } from "expo-router";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button, Tag } from "@/components/ui/Controls";
import { FileText, GitBranch, Lock, type LucideIcon, UserPlus } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { capitalize, displayName, formatPostTime } from "@/lib/format";
import { requestBody, requestKindLabel, requestTitle, type RequestStatus, type UnifiedRequest } from "@/lib/requests";

/*
 * 6 Dec 2026: one request, flat like a LinkedIn invitation: who, what kind,
 * the message, the post it is about, and Accept / Decline (Approve for a
 * paper), Message for a collaboration, or how a sent request stands.
 */

const KIND_STYLE: Record<string, { icon: LucideIcon; color: string }> = {
  "Paper access": { icon: Lock, color: colors.orbitInk },
  Collaboration: { icon: GitBranch, color: colors.primary },
  Mentorship: { icon: UserPlus, color: colors.success },
  Connection: { icon: UserPlus, color: colors.primary },
};

function statusTone(status: RequestStatus) {
  if (status === "pending") return "amber" as const;
  if (status === "accepted" || status === "approved") return "green" as const;
  return "red" as const;
}

function RequestRowBase({
  request,
  busy,
  opening,
  onRespond,
  onOpenChat,
  compact = false,
}: {
  request: UnifiedRequest;
  busy: boolean;
  opening: boolean;
  onRespond: (request: UnifiedRequest, status: RequestStatus) => void;
  onOpenChat: (request: UnifiedRequest) => void;
  /** The short form on the My Network tab (no post link, two lines of text). */
  compact?: boolean;
}) {
  const router = useRouter();
  const other = request.otherProfile;
  const name = displayName(other, "AcademicOrbit User");
  const kind = requestKindLabel(request);
  const style = KIND_STYLE[kind] ?? KIND_STYLE.Connection;
  const KindIcon = style.icon;
  const received = request.direction === "received";
  const canRespond = received && request.status === "pending";
  const acceptedResearch = request.kind === "research" && request.status === "accepted";
  const approvedPaper = request.kind === "paper_access" && request.status === "approved";

  const openProfile = () => {
    if (other?.id) router.push(`/researchers/${other.id}`);
  };
  const openPost = () => {
    if (request.content_id) router.push(`/post/${request.content_id}`);
  };

  return (
    <View style={styles.row}>
      <Pressable onPress={openProfile} disabled={!other?.id} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
        <Avatar name={name} uri={other?.profile_pic_url} size={56} />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <KindIcon size={13} color={style.color} strokeWidth={2.2} />
            <T weight="bold" size={11.5} color={style.color} uppercase tracking={0.8}>
              {kind}
            </T>
          </View>
          {!(compact && request.status === "pending") ? <Tag label={capitalize(request.status)} tone={statusTone(request.status)} /> : null}
          <T size={12.5} color={colors.faint}>
            {formatPostTime(request.created_at)}
          </T>
        </View>
        <T weight="semibold" size={16} leading={1.3} numberOfLines={2} onPress={openProfile}>
          {compact ? name : requestTitle(request)}
        </T>
        <T size={14} color={colors.muted} numberOfLines={1} onPress={compact ? undefined : openProfile}>
          {compact ? other?.department || requestTitle(request) : `${name}${other?.department ? ` · ${other.department}` : ""}`}
        </T>
        <T size={14.5} leading={1.42} numberOfLines={compact ? 2 : 6} style={{ marginTop: 2 }}>
          {requestBody(request, name)}
        </T>

        {!compact && request.contentPost ? (
          <Pressable onPress={openPost} accessibilityRole="button" style={({ pressed }) => [styles.post, pressed && { backgroundColor: colors.fillStrong }]}>
            <FileText size={15} color={colors.primary} />
            <T weight="medium" size={14} numberOfLines={1} style={{ flex: 1 }}>
              {request.contentPost.title || "Untitled post"}
            </T>
            <T weight="semibold" size={13.5} color={colors.primary}>
              Open post
            </T>
          </Pressable>
        ) : null}

        <View style={styles.actions}>
          {canRespond ? (
            <>
              <Button
                label={request.kind === "paper_access" ? "Approve" : "Accept"}
                size="sm"
                loading={busy}
                onPress={() => onRespond(request, request.kind === "paper_access" ? "approved" : "accepted")}
              />
              <Button
                label="Decline"
                size="sm"
                variant="outline"
                disabled={busy}
                onPress={() => onRespond(request, request.kind === "paper_access" ? "rejected" : "declined")}
              />
              {request.kind === "research" ? (
                <Button label={opening ? "Opening…" : "Message"} size="sm" variant="ghost" disabled={opening} onPress={() => onOpenChat(request)} />
              ) : null}
            </>
          ) : null}
          {acceptedResearch ? (
            <Button label={opening ? "Opening…" : "Open messages"} size="sm" variant="soft" disabled={opening} onPress={() => onOpenChat(request)} />
          ) : null}
          {!received && approvedPaper ? (
            <Button label="Approved — open the post to read the paper" size="sm" variant="soft" onPress={openPost} />
          ) : null}
          {!received && request.status === "pending" ? (
            <T size={13.5} color={colors.warningInk} weight="medium">
              Waiting for response
            </T>
          ) : null}
          {!received && (request.status === "declined" || request.status === "rejected") ? (
            <T size={13.5} color={colors.dangerInk} weight="medium">
              Request was not approved
            </T>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export default memo(RequestRowBase);

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
  post: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 6,
    borderRadius: 10,
    backgroundColor: colors.fill,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8 },
});
