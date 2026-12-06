import { useRouter } from "expo-router";
import { memo, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { ViewerImage } from "@/components/ImageViewer";
import { Avatar } from "@/components/ui/Avatar";
import {
  Bookmark,
  Ellipsis,
  FileLock,
  FileText,
  Globe,
  Handshake,
  Lock,
  type LucideIcon,
  MessageCircle,
  Share2,
  UserRound,
  Users,
} from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors, hitSlop } from "@/constants/theme";
import { notify } from "@/lib/feedback";
import { openRemoteFile } from "@/lib/files";
import { displayName, formatPostTime } from "@/lib/format";
import type { PostActions } from "@/lib/posts/usePostActions";
import type { Attachment, ContentAuthor, Post } from "@/lib/posts/types";
import { splitList } from "@/lib/util";

import { AttachmentRow, ClampedText, isImageAttachment, PostPreviews, previewName, TypeBadge } from "./PostParts";

/*
 * 6 Dec 2026: one post, flat across the whole width like a Facebook or
 * LinkedIn post (the website's post card, components/posts/PostList.tsx):
 * who and when, the kind of post, the title, co-authors, the abstract (2
 * lines) and text (6 lines) with "Show more", topics, preview pictures,
 * files, and one row of icon-only actions with their counts.
 */

function authorName(author: ContentAuthor) {
  return author.profile?.full_name || author.profile?.email?.split("@")[0] || author.manual_name || "Unnamed author";
}

function Action({
  icon: Icon,
  label,
  count = 0,
  onPress,
  active = false,
  activeColor = colors.primary,
  disabled = false,
  filled = false,
}: {
  icon: LucideIcon;
  label: string;
  count?: number;
  onPress?: () => void;
  active?: boolean;
  activeColor?: string;
  disabled?: boolean;
  filled?: boolean;
}) {
  const color = active ? activeColor : colors.muted;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || !onPress}
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
      accessibilityState={{ disabled: disabled || !onPress, selected: active }}
      style={({ pressed }) => [styles.action, pressed && { backgroundColor: colors.fill }]}
    >
      <Icon size={21} color={color} fill={filled ? color : "none"} strokeWidth={1.9} />
      {count > 0 ? (
        <T weight="medium" size={14} color={color} leading={1.2}>
          {count}
        </T>
      ) : null}
    </Pressable>
  );
}

type Props = {
  post: Post;
  userId: string;
  actions: PostActions;
  /** Opens the post with its comments (not given on the post's own screen). */
  onOpen?: (post: Post) => void;
  onViewImages: (images: ViewerImage[], index: number) => void;
  /** Tag of the topic screen, shown highlighted. */
  activeTag?: string;
  /** The post's own screen: longer texts. */
  detail?: boolean;
  /** 6 Dec 2026: the post's own screen: "Discuss" jumps to the comment box. */
  onDiscuss?: () => void;
  footer?: ReactNode;
};

function PostItemBase({ post, userId, actions, onOpen, onViewImages, activeTag = "", detail = false, onDiscuss, footer }: Props) {
  const router = useRouter();
  const isOwn = post.user_id === userId;
  const name = displayName(post.profiles, "Researcher");
  const department = post.profiles?.department || "";
  const isAbstractOnly = post.visibility_mode === "abstract_only" && !isOwn && !post.has_full_paper_access;
  const text = !isAbstractOnly ? post.content || "" : "";
  const tags = splitList(post.keywords);
  const previews = post.previews || [];
  const paperOnRequest = !isOwn && post.content_category === "research_paper" && post.full_paper_access_mode === "request_required";
  const paperStatus = post.paper_access_request_status;
  const busy = actions.busyPostId === post.id;
  const VisibilityIcon = post.visibility_mode === "private" ? Lock : post.visibility_mode === "abstract_only" ? FileText : Globe;

  const openAuthor = () => {
    if (!post.user_id) return;
    router.push(isOwn ? "/profile" : `/researchers/${post.user_id}`);
  };

  const imageAttachments = post.attachments.filter((att) => isImageAttachment(att) && Boolean(att.file_url));
  const openAttachment = (att: Attachment) => {
    if (isImageAttachment(att) && att.file_url) {
      const index = imageAttachments.findIndex((item) => item.id === att.id);
      onViewImages(
        imageAttachments.map((item) => ({ url: item.file_url, name: item.original_name || "Picture", mimeType: item.mime_type })),
        Math.max(0, index),
      );
      return;
    }
    void openRemoteFile(att.file_url, att.original_name || `file.${att.file_ext || "bin"}`, att.mime_type);
  };

  const openPreviews = (index: number) =>
    onViewImages(
      previews.slice(0, 4).map((preview, i) => ({
        url: preview.image_url,
        name: previewName(preview, post.attachments, i),
        mimeType: /\.jpe?g$/i.test(preview.image_url) ? "image/jpeg" : "image/webp",
      })),
      index,
    );

  const paperLabel =
    paperStatus === "approved"
      ? "Full paper: access granted"
      : paperStatus === "pending"
        ? "Full paper: request pending"
        : paperStatus === "rejected"
          ? "Full paper: request declined"
          : "Request the full paper";
  const paperColor =
    paperStatus === "approved" ? colors.success : paperStatus === "pending" ? colors.orbitInk : paperStatus === "rejected" ? colors.dangerInk : colors.primary;

  const body = (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12, rowGap: 4 }}>
        <TypeBadge postType={post.post_type} />
        {post.doi ? (
          <T size={12} color={colors.muted} selectable>
            DOI: {post.doi}
          </T>
        ) : null}
      </View>
      <T weight="semibold" size={21} leading={1.28} accessibilityRole="header">
        {post.title || "Untitled post"}
      </T>
    </View>
  );

  return (
    <View style={styles.post}>
      {/* Who and when */}
      <View style={styles.head}>
        <Pressable onPress={openAuthor} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
          <Avatar name={name} uri={post.profiles?.profile_pic_url} size={46} />
        </Pressable>
        <Pressable onPress={openAuthor} style={{ flex: 1, minWidth: 0 }} accessibilityRole="button">
          <T weight="semibold" size={16.5} numberOfLines={1}>
            {name}
          </T>
          {/* 6 Dec 2026: the department on its own line, so a long one never hides the time (as on LinkedIn) */}
          {department ? (
            <T size={13.5} color={colors.muted} numberOfLines={1}>
              {department}
            </T>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <T size={13} color={colors.muted} numberOfLines={1}>
              {formatPostTime(post.created_at)} ·
            </T>
            <VisibilityIcon size={12.5} color={colors.muted} />
          </View>
        </Pressable>
        <Pressable
          onPress={() => void actions.openMenu(post)}
          hitSlop={hitSlop}
          accessibilityRole="button"
          accessibilityLabel="Post options"
          style={({ pressed }) => [styles.more, pressed && { backgroundColor: colors.fill }]}
        >
          <Ellipsis size={21} color={colors.muted} />
        </Pressable>
      </View>

      {onOpen ? (
        <Pressable onPress={() => onOpen(post)} accessibilityRole="button" accessibilityHint="Opens the post and its comments">
          {body}
        </Pressable>
      ) : (
        body
      )}

      <View style={{ paddingHorizontal: 16, gap: 10, paddingTop: 8 }}>
        {post.authors.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 4, rowGap: 2 }}>
            <Users size={14} color={colors.muted} />
            <T size={14.5} color={colors.muted}>
              Co-authors:
            </T>
            {post.authors.map((author, index) => {
              const memberId = author.profile_id && author.profile ? author.profile_id : null;
              return (
                <T
                  key={author.id}
                  weight="medium"
                  size={14.5}
                  color={colors.text}
                  style={memberId ? undefined : { textDecorationLine: "underline", textDecorationStyle: "dotted" }}
                  onPress={() =>
                    memberId
                      ? router.push(memberId === userId ? "/profile" : `/researchers/${memberId}`)
                      : notify("This person has no account in AcademicOrbit", "info")
                  }
                  accessibilityRole="button"
                >
                  {authorName(author)}
                  {index < post.authors.length - 1 ? "," : ""}
                </T>
              );
            })}
          </View>
        ) : null}

        {post.abstract ? (
          <View style={styles.abstract}>
            <T weight="semibold" size={11.5} color={colors.muted} uppercase tracking={0.9}>
              Abstract
            </T>
            <View style={{ marginTop: 4 }}>
              <ClampedText text={post.abstract} lines={detail ? 12 : 2} size={15.5} />
            </View>
          </View>
        ) : null}

        {text ? <ClampedText text={text} lines={detail ? 40 : 6} /> : null}

        {tags.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 }}>
            {tags.map((tag) => {
              const active = Boolean(activeTag) && tag.toLowerCase() === activeTag.toLowerCase();
              return (
                <T
                  key={tag}
                  weight="semibold"
                  size={14.5}
                  color={active ? colors.white : colors.primary}
                  style={active ? { backgroundColor: colors.primary, borderRadius: 6, paddingHorizontal: 5, overflow: "hidden" } : undefined}
                  onPress={() => router.push(`/topic/${encodeURIComponent(tag)}`)}
                  accessibilityRole="link"
                >
                  #{tag}
                </T>
              );
            })}
          </View>
        ) : null}
      </View>

      {previews.length > 0 ? (
        <View style={{ marginTop: 12 }}>
          <PostPreviews previews={previews} attachments={post.attachments} onOpen={openPreviews} />
        </View>
      ) : null}

      {post.attachments.length > 0 ? (
        <View style={{ marginTop: 12, gap: 10 }}>
          {post.attachments.map((att) =>
            isImageAttachment(att) && att.file_url ? (
              <AttachmentRow key={att.id} att={att} onOpen={() => openAttachment(att)} />
            ) : (
              <View key={att.id} style={{ paddingHorizontal: 16 }}>
                <AttachmentRow att={att} onOpen={() => openAttachment(att)} />
              </View>
            ),
          )}
        </View>
      ) : null}

      {/* Icon-only actions; the number is the count. */}
      <View style={styles.actions}>
        <Action
          icon={Bookmark}
          label={post.is_saved ? "Remove from saved" : "Save post"}
          count={post.save_count}
          onPress={() => void actions.toggleSave(post)}
          active={post.is_saved}
          activeColor={colors.orbitInk}
          filled={post.is_saved}
          disabled={busy}
        />
        <Action
          icon={MessageCircle}
          label="Discuss"
          count={post.comments.length}
          onPress={onDiscuss ?? (onOpen ? () => onOpen(post) : undefined)}
        />
        {isOwn ? (
          post.request_count > 0 ? (
            <Action icon={Handshake} label="Collaboration requests" count={post.request_count} onPress={() => router.push("/requests")} />
          ) : null
        ) : (
          <Action
            icon={Handshake}
            label={post.has_requested ? "Collaboration requested" : "Ask to collaborate"}
            count={post.request_count}
            onPress={() => void actions.askToCollaborate(post)}
            active={post.has_requested}
            activeColor={colors.success}
            disabled={busy || post.has_requested}
          />
        )}
        {paperOnRequest ? (
          <Action
            icon={FileLock}
            label={paperLabel}
            onPress={() => void actions.requestFullPaper(post)}
            active={Boolean(paperStatus)}
            activeColor={paperColor}
            disabled={busy || Boolean(paperStatus)}
          />
        ) : null}
        <View style={{ flex: 1 }} />
        {!isOwn ? <Action icon={UserRound} label={`View ${name}'s profile`} onPress={openAuthor} /> : null}
        <Action icon={Share2} label="Share this post" onPress={() => void actions.sharePost(post)} />
      </View>
      {footer}
    </View>
  );
}

const PostItem = memo(PostItemBase);
export default PostItem;

const styles = StyleSheet.create({
  post: {
    backgroundColor: colors.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 11, paddingLeft: 16, paddingRight: 8, paddingTop: 14 },
  more: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  abstract: {
    borderLeftWidth: 3,
    borderLeftColor: colors.orbit,
    backgroundColor: colors.paper,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  action: {
    height: 42,
    minWidth: 44,
    paddingHorizontal: 10,
    borderRadius: 21,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
});
