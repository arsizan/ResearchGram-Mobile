import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: Messages, the same data as the website's
 * app/messages/MessagesClient.tsx: the chats you are a member of (direct,
 * collaboration and workspace group chats), their last message and unread
 * count (my_conversation_summaries), messages 30 at a time, pinned
 * messages, messages you deleted for yourself, and the private
 * chat-attachments bucket (signed links).
 */

export type ConversationDivision = "direct" | "collaboration" | "workspace_group";

export type ProfileLite = {
  id: string;
  full_name: string | null;
  email: string | null;
  department: string | null;
  profile_pic_url: string | null;
};

export type MemberView = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: string;
  last_read_at: string | null;
  muted: boolean | null;
  joined_at: string | null;
  profile: ProfileLite | null;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string | null;
  read_at: string | null;
  is_deleted: boolean | null;
  created_at: string | null;
  attachment_path?: string | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  attachment_size?: number | null;
  attachment_kind?: "file" | "image" | "voice" | null;
  attachment_duration_seconds?: number | null;
  /** Short-lived signed link to the attachment (private bucket). */
  attachment_url?: string | null;
  edited_at?: string | null;
  pinned_at?: string | null;
};

export type ConversationView = {
  id: string;
  participant_one_id: string | null;
  participant_two_id: string | null;
  conversation_type: ConversationDivision;
  title: string | null;
  content_id: string | null;
  request_id: string | null;
  workspace_id: string | null;
  created_by: string | null;
  last_message_at: string | null;
  created_at: string | null;
  display_title: string;
  members: MemberView[];
  workspace: { id: string; title: string | null; workspace_type: string | null } | null;
  content: { id: string; title: string | null } | null;
  last_message: MessageRow | null;
  unread_count: number;
  muted: boolean;
};

type ConversationRow = Omit<ConversationView, "display_title" | "members" | "workspace" | "content" | "last_message" | "unread_count" | "muted">;
type MemberRow = Omit<MemberView, "profile">;
type SummaryRow = {
  conversation_id: string;
  unread_count: number | string;
  last_message_id: string | null;
  last_message_body: string | null;
  last_message_sender_id: string | null;
  last_message_read_at: string | null;
  last_message_created_at: string | null;
};

export const CHAT_BUCKET = "chat-attachments";
export const MESSAGE_PAGE_SIZE = 30;
export const MAX_PINNED = 20;
export const MAX_VOICE_SECONDS = 120;
export const EDIT_WINDOW_MS = 5 * 60 * 1000;
const SIGNED_URL_SECONDS = 60 * 60;
const SIGNED_URL_REUSE_MS = (SIGNED_URL_SECONDS - 5 * 60) * 1000;

const MESSAGE_FIELDS_WITHOUT_EDITS =
  "id, conversation_id, sender_id, body, read_at, is_deleted, created_at, attachment_path, attachment_name, attachment_type, attachment_size, attachment_kind, attachment_duration_seconds, pinned_at";
const MESSAGE_FIELDS = `${MESSAGE_FIELDS_WITHOUT_EDITS}, edited_at`;
const MEMBER_FIELDS = "id, conversation_id, user_id, role, last_read_at, muted, joined_at";

export function personName(profile: ProfileLite | null | undefined) {
  return profile?.full_name || profile?.email?.split("@")[0] || "Researcher";
}

export function divisionLabel(type: ConversationDivision) {
  if (type === "direct") return "Direct";
  if (type === "collaboration") return "Collaboration";
  return "Workspace";
}

export function lastMessagePreview(conversation: ConversationView) {
  const body = conversation.last_message?.body?.trim();
  if (body) return body;
  if (conversation.last_message) return "Sent an attachment";
  if (conversation.conversation_type === "workspace_group") return "Workspace group chat is ready.";
  if (conversation.conversation_type === "collaboration") return "Collaboration chat is ready.";
  return "No messages yet.";
}

/** The other person of a direct chat. */
export function otherMember(conversation: ConversationView | null | undefined, me: string) {
  return conversation?.members.find((member) => member.user_id !== me) ?? null;
}

/** All chats you are a member of, newest activity first. Null when they could not be read. */
export async function loadConversations(me: string): Promise<ConversationView[] | null> {
  const { data: memberRows, error: memberError } = await supabase.from("conversation_members").select(MEMBER_FIELDS).eq("user_id", me);
  if (memberError) {
    logDev("LOAD CONVERSATION MEMBERSHIPS ERROR:", memberError);
    return null;
  }
  const mine = (memberRows || []) as MemberRow[];
  const ids = mine.map((row) => row.conversation_id);
  if (ids.length === 0) return [];

  const { data: conversationRows, error: conversationError } = await supabase
    .from("conversations")
    .select("id, participant_one_id, participant_two_id, conversation_type, title, content_id, request_id, workspace_id, created_by, last_message_at, created_at")
    .in("id", ids)
    .order("last_message_at", { ascending: false });
  if (conversationError) {
    logDev("LOAD CONVERSATIONS ERROR:", conversationError);
    return null;
  }
  const conversations = (conversationRows || []) as ConversationRow[];
  if (conversations.length === 0) return [];
  const shownIds = conversations.map((row) => row.id);

  const workspaceIds = Array.from(new Set(conversations.map((row) => row.workspace_id).filter(Boolean) as string[]));
  const contentIds = Array.from(new Set(conversations.map((row) => row.content_id).filter(Boolean) as string[]));

  const [allMembers, workspaces, contents, summaries] = await Promise.all([
    supabase.from("conversation_members").select(MEMBER_FIELDS).in("conversation_id", shownIds),
    workspaceIds.length > 0
      ? supabase.from("workspaces").select("id, title, workspace_type").in("id", workspaceIds)
      : Promise.resolve({ data: [], error: null }),
    contentIds.length > 0 ? supabase.from("contents").select("id, title").in("id", contentIds) : Promise.resolve({ data: [], error: null }),
    supabase.rpc("my_conversation_summaries"),
  ]);
  if (allMembers.error) logDev("LOAD CHAT MEMBERS ERROR:", allMembers.error);
  if (summaries.error) logDev("LOAD CHAT SUMMARIES ERROR:", summaries.error);
  const members = (allMembers.data || []) as MemberRow[];

  const profileIds = Array.from(new Set(members.map((member) => member.user_id).filter(Boolean)));
  const profileMap: Record<string, ProfileLite> = {};
  if (profileIds.length > 0) {
    const { data: profiles, error } = await supabase.from("profiles").select("id, full_name, email, department, profile_pic_url").in("id", profileIds);
    if (error) logDev("LOAD CHAT PROFILES ERROR:", error);
    ((profiles || []) as ProfileLite[]).forEach((profile) => {
      profileMap[profile.id] = profile;
    });
  }
  const workspaceMap: Record<string, ConversationView["workspace"]> = {};
  ((workspaces.data || []) as NonNullable<ConversationView["workspace"]>[]).forEach((workspace) => {
    workspaceMap[workspace.id] = workspace;
  });
  const contentMap: Record<string, ConversationView["content"]> = {};
  ((contents.data || []) as NonNullable<ConversationView["content"]>[]).forEach((content) => {
    contentMap[content.id] = content;
  });
  const lastMap: Record<string, MessageRow> = {};
  const unreadMap: Record<string, number> = {};
  ((summaries.data || []) as SummaryRow[]).forEach((row) => {
    unreadMap[row.conversation_id] = Number(row.unread_count) || 0;
    if (row.last_message_id) {
      lastMap[row.conversation_id] = {
        id: row.last_message_id,
        conversation_id: row.conversation_id,
        sender_id: row.last_message_sender_id || "",
        body: row.last_message_body,
        read_at: row.last_message_read_at,
        is_deleted: false,
        created_at: row.last_message_created_at,
      };
    }
  });

  return conversations.map((conversation) => {
    const chatMembers = members
      .filter((member) => member.conversation_id === conversation.id)
      .map((member) => ({ ...member, profile: profileMap[member.user_id] || null }));
    const other = chatMembers.find((member) => member.user_id !== me);
    const workspace = conversation.workspace_id ? workspaceMap[conversation.workspace_id] || null : null;
    const content = conversation.content_id ? contentMap[conversation.content_id] || null : null;
    let title = conversation.title || "Conversation";
    if (conversation.conversation_type === "direct") title = personName(other?.profile);
    if (conversation.conversation_type === "workspace_group") title = workspace?.title || conversation.title || "Workspace group";
    if (conversation.conversation_type === "collaboration") title = content?.title || conversation.title || "Research collaboration";
    return {
      ...conversation,
      display_title: title,
      members: chatMembers,
      workspace,
      content,
      last_message: lastMap[conversation.id] || null,
      unread_count: unreadMap[conversation.id] || 0,
      muted: Boolean(mine.find((row) => row.conversation_id === conversation.id)?.muted),
    };
  });
}

/** Connected researchers you can start a direct chat with. */
export async function loadConnectedProfiles(me: string) {
  const ids = new Set<string>();
  const add = (first: string | null | undefined, second: string | null | undefined) => {
    if (!first || !second) return;
    const other = first === me ? second : second === me ? first : null;
    if (other && other !== me) ids.add(other);
  };
  const [connections, profileRequests, researchRequests] = await Promise.all([
    supabase.from("user_connections").select("user_one_id, user_two_id").or(`user_one_id.eq.${me},user_two_id.eq.${me}`),
    supabase.from("profile_requests").select("requester_id, receiver_id, status").eq("status", "accepted").or(`requester_id.eq.${me},receiver_id.eq.${me}`),
    supabase.from("research_requests").select("requester_id, receiver_id, status").eq("status", "accepted").or(`requester_id.eq.${me},receiver_id.eq.${me}`),
  ]);
  ((connections.data || []) as { user_one_id: string; user_two_id: string }[]).forEach((row) => add(row.user_one_id, row.user_two_id));
  ((profileRequests.data || []) as { requester_id: string; receiver_id: string }[]).forEach((row) => add(row.requester_id, row.receiver_id));
  ((researchRequests.data || []) as { requester_id: string; receiver_id: string }[]).forEach((row) => add(row.requester_id, row.receiver_id));
  if (ids.size === 0) return [] as ProfileLite[];
  const { data, error } = await supabase.from("profiles").select("id, full_name, email, department, profile_pic_url").in("id", Array.from(ids));
  if (error) {
    logDev("LOAD CONNECTED PROFILES ERROR:", error);
    return [] as ProfileLite[];
  }
  return ((data || []) as ProfileLite[]).sort((a, b) => personName(a).localeCompare(personName(b)));
}

/** Marks a chat read for you (the unread badge counts from last_read_at). */
export async function markConversationRead(conversationId: string, me: string) {
  if (!conversationId || !me) return;
  const now = new Date().toISOString();
  const { error } = await supabase.from("conversation_members").update({ last_read_at: now }).eq("conversation_id", conversationId).eq("user_id", me);
  if (error) logDev("MARK CHAT READ ERROR:", error);
  const { error: messageError } = await supabase
    .from("messages")
    .update({ read_at: now })
    .eq("conversation_id", conversationId)
    .neq("sender_id", me)
    .is("read_at", null);
  if (messageError) logDev("MARK MESSAGES READ ERROR:", messageError);
}

const signedUrls = new Map<string, { url: string; at: number }>();

/** Adds short-lived links to the attachments of these messages. */
export async function withAttachmentUrls(rows: MessageRow[]) {
  const now = Date.now();
  const missing = Array.from(
    new Set(
      rows
        .map((row) => row.attachment_path)
        .filter((path): path is string => {
          if (!path) return false;
          const cached = signedUrls.get(path);
          return !cached || now - cached.at > SIGNED_URL_REUSE_MS;
        }),
    ),
  );
  if (missing.length > 0) {
    const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(missing, SIGNED_URL_SECONDS);
    if (error) logDev("CHAT ATTACHMENT LINKS ERROR:", error);
    (data || []).forEach((item) => {
      if (item.path && item.signedUrl) signedUrls.set(item.path, { url: item.signedUrl, at: now });
    });
  }
  return rows.map((row) => (row.attachment_path ? { ...row, attachment_url: signedUrls.get(row.attachment_path)?.url ?? null } : row));
}

/** One page of a chat: the newest `limit` messages (oldest first), the pinned ones, and whether older ones exist. */
export async function loadMessages(conversationId: string, limit: number) {
  const fetchAll = (fields: string) =>
    Promise.all([
      supabase
        .from("messages")
        .select(fields)
        .eq("conversation_id", conversationId)
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(limit + 1),
      supabase
        .from("messages")
        .select(fields)
        .eq("conversation_id", conversationId)
        .eq("is_deleted", false)
        .not("pinned_at", "is", null)
        .order("pinned_at", { ascending: false })
        .limit(MAX_PINNED),
      supabase.from("message_hidden").select("message_id").eq("conversation_id", conversationId),
    ]);
  let [page, pinnedPage, hiddenPage] = await fetchAll(MESSAGE_FIELDS);
  // The database before message editing has no edited_at column yet.
  if (page.error?.code === "42703") [page, pinnedPage, hiddenPage] = await fetchAll(MESSAGE_FIELDS_WITHOUT_EDITS);
  if (page.error) {
    logDev("LOAD MESSAGES ERROR:", page.error);
    return { error: page.error, messages: [] as MessageRow[], pinned: [] as MessageRow[], hasOlder: false };
  }
  const hidden = new Set(hiddenPage.error ? [] : ((hiddenPage.data || []) as { message_id: string }[]).map((row) => row.message_id));
  const visible = (row: MessageRow) => !hidden.has(row.id);
  const rows = (page.data || []) as unknown as MessageRow[];
  const pinned = pinnedPage.error ? [] : ((pinnedPage.data || []) as unknown as MessageRow[]).filter(visible).reverse();
  const messages = await withAttachmentUrls(rows.slice(0, limit).filter(visible).reverse());
  return { error: null, messages, pinned, hasOlder: rows.length > limit };
}

/** Own text message sent less than 5 minutes ago. */
export function canEditMessage(message: MessageRow, me: string, now = Date.now()) {
  if (!me || message.sender_id !== me || !message.body || !message.created_at || message.id.startsWith("temp-")) return false;
  const sent = new Date(message.created_at).getTime();
  return Number.isFinite(sent) && now - sent < EDIT_WINDOW_MS;
}

export function safeStorageName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file";
}
