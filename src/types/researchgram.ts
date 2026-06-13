import type { PostType } from "../constants/postTypes";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  department: string | null;
  skills: string | null;
  interests: string | null;
  bio: string | null;
  profile_pic_url: string | null;
  cover_photo_url: string | null;
};

export type Attachment = {
  id: string;
  content_id: string;
  file_url: string;
  storage_path: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  file_size: number | null;
  attachment_type: string;
  created_at?: string | null;
};

export type ContentRow = {
  id: string;
  user_id: string;
  title: string | null;
  content: string | null;
  post_type: string | null;
  created_at: string | null;
};

export type FeedPost = ContentRow & {
  author?: Profile | null;
  attachments: Attachment[];
};

export type AuthMode = "login" | "signup";

export type CreatePostInput = {
  userId: string;
  title: string;
  content: string;
  postType: PostType;
};
