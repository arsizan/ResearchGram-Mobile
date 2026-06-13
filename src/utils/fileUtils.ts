import type { Attachment } from "../types/researchgram";

export function getFileExtension(fileName: string) {
  const pieces = fileName.split(".");
  if (pieces.length < 2) return "";
  return pieces.pop()?.toLowerCase() ?? "";
}

export function getAttachmentType(mimeType?: string | null) {
  if (!mimeType) return "file";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === "application/pdf") return "pdf";

  if (
    mimeType.includes("word") ||
    mimeType.includes("document") ||
    mimeType.includes("presentation") ||
    mimeType.includes("spreadsheet")
  ) {
    return "document";
  }

  return "file";
}

export function formatFileSize(size?: number | null) {
  if (!size) return "";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(dateValue?: string | null) {
  if (!dateValue) return "";

  const date = new Date(dateValue);

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function attachmentIcon(attachment: Attachment) {
  if (attachment.attachment_type === "image") return "🖼️";
  if (attachment.attachment_type === "pdf") return "📄";
  if (attachment.attachment_type === "document") return "📘";
  return "📎";
}
