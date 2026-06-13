import type * as DocumentPicker from "expo-document-picker";
import { supabase } from "../../lib/supabase";
import type { PostType } from "../constants/postTypes";
import { CONTENT_BUCKET_NAME } from "../constants/storage";
import type {
    Attachment,
    ContentRow,
    FeedPost,
    Profile,
} from "../types/researchgram";
import { getAttachmentType, getFileExtension } from "../utils/fileUtils";

export async function fetchResearchFeed(): Promise<FeedPost[]> {
  const { data: contentRows, error: contentError } = await supabase
    .from("contents")
    .select("id, user_id, title, content, post_type, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (contentError) {
    throw new Error(contentError.message);
  }

  const safeContentRows = (contentRows ?? []) as ContentRow[];

  if (safeContentRows.length === 0) {
    return [];
  }

  const postIds = safeContentRows.map((post) => post.id);
  const userIds = Array.from(
    new Set(safeContentRows.map((post) => post.user_id)),
  );

  const { data: attachmentRows, error: attachmentError } = await supabase
    .from("content_attachments")
    .select(
      "id, content_id, file_url, storage_path, original_name, mime_type, file_ext, file_size, attachment_type, created_at",
    )
    .in("content_id", postIds)
    .order("created_at", { ascending: true });

  if (attachmentError) {
    throw new Error(attachmentError.message);
  }

  const { data: profileRows, error: profileError } = await supabase
    .from("profiles")
    .select(
      "id, email, full_name, department, skills, interests, bio, profile_pic_url, cover_photo_url",
    )
    .in("id", userIds);

  if (profileError) {
    console.log("Profile fetch error:", profileError.message);
  }

  const attachments = (attachmentRows ?? []) as Attachment[];
  const profiles = (profileRows ?? []) as Profile[];

  const profileMap = new Map<string, Profile>();
  profiles.forEach((profile) => {
    profileMap.set(profile.id, profile);
  });

  const attachmentMap = new Map<string, Attachment[]>();
  attachments.forEach((attachment) => {
    const current = attachmentMap.get(attachment.content_id) ?? [];
    current.push(attachment);
    attachmentMap.set(attachment.content_id, current);
  });

  return safeContentRows.map((post) => ({
    ...post,
    author: profileMap.get(post.user_id) ?? null,
    attachments: attachmentMap.get(post.id) ?? [],
  }));
}

type CreateResearchPostParams = {
  userId: string;
  title: string;
  content: string;
  postType: PostType;
  selectedFiles: DocumentPicker.DocumentPickerAsset[];
};

export async function createResearchPost({
  userId,
  title,
  content,
  postType,
  selectedFiles,
}: CreateResearchPostParams) {
  let createdPostId: string | null = null;

  try {
    const { data: newPost, error: postError } = await supabase
      .from("contents")
      .insert({
        user_id: userId,
        title: title.trim() || null,
        content: content.trim() || null,
        post_type: postType,
      })
      .select("id")
      .single();

    if (postError || !newPost) {
      throw new Error(postError?.message ?? "Could not create post.");
    }

    createdPostId = newPost.id;

    const attachmentRows = [];

    for (let index = 0; index < selectedFiles.length; index++) {
      const file = selectedFiles[index];

      const originalName = file.name || `research-file-${Date.now()}`;
      const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const fileExt = getFileExtension(safeName);
      const mimeType = file.mimeType || "application/octet-stream";

      const storagePath = `${userId}/${newPost.id}/${Date.now()}-${index}-${safeName}`;

      const response = await fetch(file.uri);

      if (!response.ok) {
        throw new Error(`Could not read file: ${originalName}`);
      }

      const arrayBuffer = await response.arrayBuffer();

      if (!arrayBuffer || arrayBuffer.byteLength === 0) {
        throw new Error(`File is empty or unreadable: ${originalName}`);
      }

      const { error: uploadError } = await supabase.storage
        .from(CONTENT_BUCKET_NAME)
        .upload(storagePath, arrayBuffer, {
          contentType: mimeType,
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError) {
        throw new Error(
          `Upload failed for ${originalName}: ${uploadError.message}`,
        );
      }

      const { data: publicUrlData } = supabase.storage
        .from(CONTENT_BUCKET_NAME)
        .getPublicUrl(storagePath);

      attachmentRows.push({
        content_id: newPost.id,
        file_url: publicUrlData.publicUrl,
        storage_path: storagePath,
        original_name: originalName,
        mime_type: mimeType,
        file_ext: fileExt,
        file_size: file.size ?? null,
        attachment_type: getAttachmentType(mimeType),
      });
    }

    if (attachmentRows.length > 0) {
      const { error: attachmentError } = await supabase
        .from("content_attachments")
        .insert(attachmentRows);

      if (attachmentError) {
        throw new Error(
          `File uploaded, but metadata was not saved: ${attachmentError.message}`,
        );
      }
    }

    return newPost.id;
  } catch (error) {
    if (createdPostId && selectedFiles.length > 0) {
      await supabase.from("contents").delete().eq("id", createdPostId);
    }

    throw error;
  }
}
