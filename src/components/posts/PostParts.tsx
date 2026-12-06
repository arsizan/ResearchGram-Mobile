import { Image } from "expo-image";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import {
  BookOpen,
  ChartColumn,
  Code,
  Database,
  Download,
  FileText,
  ImageIcon,
  Lock,
  type LucideIcon,
  MessageSquareText,
  Presentation,
  ScrollText,
} from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { formatFileSize, formatLabel } from "@/lib/format";
import { postTypeInfo, postTypeLabel, type PostTypeTone } from "@/lib/posts/postTypes";
import type { Attachment, PostPreview } from "@/lib/posts/types";

/*
 * 6 Dec 2026: the small pieces of a post, after the website's
 * components/posts/PostParts.tsx: the kind-of-post label, text that folds
 * after a few lines with "Show more", file rows and preview pictures.
 */

const TONE_COLOR: Record<PostTypeTone, string> = {
  paper: colors.primary,
  output: colors.success,
  talk: colors.orbitInk,
  community: "#485064",
};

const TONE_ICON: Record<PostTypeTone, LucideIcon> = {
  paper: ScrollText,
  output: Database,
  talk: Presentation,
  community: MessageSquareText,
};

export function TypeBadge({ postType }: { postType: string | null }) {
  const info = postTypeInfo(postType);
  const Icon = TONE_ICON[info.tone];
  const color = TONE_COLOR[info.tone];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon size={14} color={color} strokeWidth={2.2} />
      <T weight="semibold" size={11.5} color={color} uppercase tracking={0.9} leading={1.2}>
        {postTypeLabel(postType)}
      </T>
    </View>
  );
}

/**
 * Text cut to a few lines with "Show more" under it, like a Facebook post
 * (the abstract shows 2 lines, the post text 6). The button shows only when
 * the text really is longer on this screen.
 */
export function ClampedText({
  text,
  lines,
  size = 16,
  color = colors.text,
}: {
  text: string;
  lines: number;
  size?: number;
  color?: string;
}) {
  const [open, setOpen] = useState(false);
  const [fullLines, setFullLines] = useState(0);
  // The browser build cannot measure lines; it guesses from the length.
  const cut =
    Platform.OS === "web" ? text.length > lines * 70 || text.split("\n").length > lines : fullLines > lines;
  return (
    <View>
      {/* Measures the whole text once, invisibly, to know whether it is cut. */}
      {Platform.OS !== "web" ? (
        <View
          style={{ position: "absolute", left: 0, right: 0, opacity: 0 }}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <T size={size} leading={1.55} onTextLayout={(event) => setFullLines(event.nativeEvent.lines.length)}>
            {text}
          </T>
        </View>
      ) : null}
      <T size={size} leading={1.55} color={color} numberOfLines={open ? undefined : lines} selectable>
        {text}
      </T>
      {cut ? (
        <T
          weight="semibold"
          size={15}
          color={colors.primary}
          style={{ marginTop: 4, alignSelf: "flex-start" }}
          onPress={() => setOpen((value) => !value)}
          accessibilityRole="button"
        >
          {open ? "Show less" : "Show more"}
        </T>
      ) : null}
    </View>
  );
}

const ATTACHMENT_ICONS: Record<string, LucideIcon> = {
  presentation: Presentation,
  spreadsheet: ChartColumn,
  image: ImageIcon,
  code: Code,
  archive: Database,
};

/** 6 Dec 2026: the small sign on a file row (a component, so the compiler can keep it). */
function AttachmentIcon({ type, fullPaper, color }: { type: string | null | undefined; fullPaper: boolean; color: string }) {
  const Icon = fullPaper ? BookOpen : (ATTACHMENT_ICONS[type || ""] ?? FileText);
  return <Icon size={12} color={color} />;
}

export function isImageAttachment(att: Attachment) {
  return att.attachment_type === "image" || Boolean(att.mime_type?.startsWith("image/"));
}

/** One file of a post: a picture is shown, other files get a row with a page drawing. */
export function AttachmentRow({ att, onOpen }: { att: Attachment; onOpen: () => void }) {
  const { width } = useWindowDimensions();
  const isRestricted = att.access_level === "restricted";
  const isFullPaper = Boolean(att.is_full_paper) || att.file_role === "full_paper";
  const isPdf = att.attachment_type === "pdf" || att.mime_type === "application/pdf" || att.file_ext === "pdf";

  if (isRestricted && !att.file_url) {
    return (
      <View style={[styles.fileRow, { backgroundColor: colors.orbitSoft, borderColor: "#f6d8b0" }]}>
        <View style={[styles.fileIcon, { backgroundColor: "#fbe3c3" }]}>
          <Lock size={20} color={colors.orbitInk} />
        </View>
        <View style={{ flex: 1 }}>
          <T weight="semibold" size={15} numberOfLines={2} color={colors.orbitInk}>
            {att.original_name || "Restricted full paper"}
          </T>
          <T size={13.5} color={colors.orbitInk} style={{ marginTop: 2 }}>
            Full paper restricted. Request access to view or download.
          </T>
        </View>
      </View>
    );
  }

  if (isImageAttachment(att) && att.file_url) {
    return (
      <Pressable onPress={onOpen} accessibilityRole="imagebutton" accessibilityLabel={att.original_name || "Picture"}>
        <Image
          source={{ uri: att.file_url }}
          style={{ width, height: Math.round(width * 0.75), backgroundColor: colors.fill }}
          contentFit="cover"
          transition={150}
        />
      </Pressable>
    );
  }

  const tint = isFullPaper ? colors.primary : isPdf ? colors.danger : "#485064";
  const tintBg = isFullPaper ? colors.primaryTint : isPdf ? "#fee2e2" : colors.fillStrong;
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`Open ${att.original_name || "file"}`}
      style={({ pressed }) => [
        styles.fileRow,
        isFullPaper && { backgroundColor: colors.primarySoft, borderColor: colors.primaryTint },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={styles.page}>
        <View style={{ gap: 3 }}>
          <View style={[styles.pageLine, { width: "100%" }]} />
          <View style={[styles.pageLine, { width: "80%" }]} />
          <View style={[styles.pageLine, { width: "100%" }]} />
          <View style={[styles.pageLine, { width: "60%" }]} />
        </View>
        <View style={{ height: 18, borderRadius: 4, backgroundColor: tintBg, alignItems: "center", justifyContent: "center" }}>
          {isPdf && !isFullPaper ? (
            <T weight="bold" size={9} color={tint} leading={1.1}>
              PDF
            </T>
          ) : (
            <AttachmentIcon type={att.attachment_type} fullPaper={isFullPaper} color={tint} />
          )}
        </View>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" size={15.5} numberOfLines={2} leading={1.3}>
          {att.original_name || "Research attachment"}
        </T>
        <T size={13.5} color={colors.muted} style={{ marginTop: 3 }}>
          {isFullPaper ? "Full paper · " : ""}
          {formatLabel(att.attachment_type)} · {formatFileSize(att.file_size)}
        </T>
      </View>
      <Download size={20} color={colors.muted} />
    </Pressable>
  );
}

export function previewName(preview: PostPreview, attachments: Attachment[], index: number) {
  const file = attachments.find((att) => att.id === preview.attachment_id)?.original_name;
  if (preview.page_number) return file ? `Page ${preview.page_number} of ${file}` : `Page ${preview.page_number}`;
  return file ? `Picture ${index + 1} from ${file}` : `Preview picture ${index + 1}`;
}

/** Up to four preview pictures made from the post's files: one wide, or side by side. */
export function PostPreviews({
  previews,
  attachments,
  onOpen,
}: {
  previews: PostPreview[];
  attachments: Attachment[];
  onOpen: (index: number) => void;
}) {
  const { width } = useWindowDimensions();
  const shown = previews.slice(0, 4);
  if (shown.length === 0) return null;
  const count = shown.length;
  const gap = 3;
  const columns = count === 1 ? 1 : count === 3 ? 3 : 2;
  const tile = (width - gap * (columns - 1)) / columns;
  const fileIds = Array.from(new Set(shown.map((preview) => preview.attachment_id)));
  const fileName = fileIds.length === 1 ? attachments.find((att) => att.id === fileIds[0])?.original_name : undefined;

  return (
    <View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>
        {shown.map((preview, index) => {
          const isPage = Boolean(preview.page_number);
          const height = count === 1 ? width * 0.62 : isPage ? tile * (4 / 3) : tile * 0.75;
          return (
            <Pressable
              key={preview.id}
              onPress={() => onOpen(index)}
              accessibilityRole="imagebutton"
              accessibilityLabel={previewName(preview, attachments, index)}
              style={{ width: tile, height, backgroundColor: colors.sheet }}
            >
              <Image
                source={{ uri: preview.image_url }}
                style={{ width: "100%", height: "100%" }}
                contentFit={isPage ? "cover" : "contain"}
                contentPosition={isPage ? "top" : "center"}
                transition={150}
              />
              {isPage ? (
                <View style={styles.pageBadge}>
                  <T weight="medium" size={11} color={colors.white} leading={1.2}>
                    Page {preview.page_number}
                  </T>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingTop: 8 }}>
        <ImageIcon size={14} color={colors.muted} />
        <T size={13} color={colors.muted} numberOfLines={1} style={{ flex: 1 }}>
          {fileName ? `Preview from ${fileName}` : "Previews from the attached files"}
        </T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  fileIcon: { width: 42, height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  page: {
    width: 46,
    height: 58,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    padding: 6,
    justifyContent: "space-between",
  },
  pageLine: { height: 3, borderRadius: 2, backgroundColor: colors.fillStrong },
  pageBadge: {
    position: "absolute",
    left: 8,
    bottom: 8,
    backgroundColor: "rgba(15,26,51,0.75)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
});
