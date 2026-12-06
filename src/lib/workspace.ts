import { supabase } from "@/lib/supabase";
import { logDev, newId } from "@/lib/util";

/*
 * 6 Dec 2026: research workspaces, the same data as the website's
 * app/workspace/WorkspaceClient.tsx: tasks, milestones, files (private
 * workspace-files bucket, signed links), members, Jitsi meetings,
 * recordings (only their details; the video stays on the recorder's
 * computer) and updates.
 */

export type WorkspaceType = "personal" | "shared";

export type Workspace = {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  research_area: string | null;
  workspace_type: WorkspaceType | null;
  status: string;
  due_date: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkspaceTask = {
  id: string;
  workspace_id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkspaceFile = {
  id: string;
  workspace_id: string;
  uploaded_by: string;
  file_url: string | null;
  storage_path: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string | null;
  file_size: number | null;
  file_category: string;
  created_at: string | null;
};

export type WorkspaceMilestone = {
  id: string;
  workspace_id: string;
  created_by: string | null;
  title: string;
  description: string | null;
  status: string;
  due_date: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type WorkspaceMeeting = {
  id: string;
  workspace_id: string;
  created_by: string;
  title: string;
  provider: string;
  room_name: string;
  meeting_url: string;
  starts_at: string | null;
  created_at: string | null;
};

export type WorkspaceRecording = {
  id: string;
  workspace_id: string;
  meeting_id: string | null;
  recorded_by: string;
  title: string;
  file_name: string;
  file_type: string | null;
  duration_seconds: number | null;
  saved_location_note: string | null;
  created_at: string | null;
};

export type WorkspaceUpdate = {
  id: string;
  workspace_id: string;
  author_id: string;
  update_type: string;
  body: string;
  created_at: string | null;
};

export type WorkspaceProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  profile_pic_url: string | null;
  skills: string | null;
  interests: string | null;
};

export type WorkspaceMember = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: string;
  created_at: string | null;
  profile: WorkspaceProfile | null;
};

export const WORKSPACE_FILES_BUCKET = "workspace-files";
const LEGACY_PUBLIC_PREFIX = "workspace/";
const SIGNED_URL_SECONDS = 60 * 60;
const PROFILE_FIELDS = "id, email, full_name, department, profile_pic_url, skills, interests";

export const TASK_STATUSES = [
  { value: "todo", label: "To Do" },
  { value: "in_progress", label: "In Progress" },
  { value: "review", label: "Review" },
  { value: "completed", label: "Completed" },
];

export const MILESTONE_STATUSES = [
  { value: "planned", label: "Planned" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
];

export const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export function statusLabel(value: string) {
  return [...TASK_STATUSES, ...MILESTONE_STATUSES].find((item) => item.value === value)?.label ?? value;
}

/** Signed links for files in the private bucket (old public files keep their link). */
export async function withSignedUrls(files: WorkspaceFile[]) {
  const paths = files.map((file) => file.storage_path).filter((path) => path && !path.startsWith(LEGACY_PUBLIC_PREFIX));
  if (paths.length === 0) return files;
  const { data, error } = await supabase.storage.from(WORKSPACE_FILES_BUCKET).createSignedUrls(paths, SIGNED_URL_SECONDS);
  if (error) {
    logDev("WORKSPACE FILE LINKS ERROR:", error);
    return files;
  }
  const byPath = new Map<string, string>();
  (data || []).forEach((item) => {
    if (item.path && item.signedUrl) byPath.set(item.path, item.signedUrl);
  });
  return files.map((file) => (byPath.has(file.storage_path) ? { ...file, file_url: byPath.get(file.storage_path) ?? null } : file));
}

export function fileCategory(name: string, mime: string) {
  const lower = name.toLowerCase();
  const type = mime.toLowerCase();
  if (type.startsWith("image/")) return "image";
  if (type.includes("pdf") || lower.endsWith(".pdf")) return "paper";
  if (lower.endsWith(".csv") || lower.endsWith(".xlsx") || lower.endsWith(".xls")) return "dataset";
  if (/\.(py|js|ts|java|cpp|c)$/.test(lower)) return "code";
  return "research_file";
}

export function roomName() {
  return `AcademicOrbit-${newId().replace(/-/g, "")}`;
}

/** Everything inside one workspace. */
export async function loadWorkspaceDetails(workspaceId: string) {
  const [tasks, files, milestones, meetings, recordings, updates] = await Promise.all([
    supabase.from("workspace_tasks").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("workspace_files").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("workspace_milestones").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("workspace_meetings").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("workspace_recordings").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("workspace_updates").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
  ]);
  [tasks, files, milestones, meetings, recordings, updates].forEach((result, index) => {
    if (result.error) logDev(`WORKSPACE DETAILS ERROR (${index}):`, result.error);
  });
  return {
    failed: Boolean(tasks.error && files.error && milestones.error),
    tasks: (tasks.data || []) as WorkspaceTask[],
    files: await withSignedUrls((files.data || []) as WorkspaceFile[]),
    milestones: (milestones.data || []) as WorkspaceMilestone[],
    meetings: (meetings.data || []) as WorkspaceMeeting[],
    recordings: (recordings.data || []) as WorkspaceRecording[],
    updates: (updates.data || []) as WorkspaceUpdate[],
  };
}

/** The members of a workspace, and the connected researchers who could be added. */
export async function loadTeam(workspaceId: string, me: string) {
  const [memberResult, connections, research, profileRequests] = await Promise.all([
    supabase.from("workspace_members").select("id, workspace_id, user_id, role, created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: true }),
    supabase.from("user_connections").select("user_one_id, user_two_id").or(`user_one_id.eq.${me},user_two_id.eq.${me}`),
    supabase.from("research_requests").select("requester_id, receiver_id, status").eq("status", "accepted").or(`requester_id.eq.${me},receiver_id.eq.${me}`),
    supabase.from("profile_requests").select("requester_id, receiver_id, status").eq("status", "accepted").or(`requester_id.eq.${me},receiver_id.eq.${me}`),
  ]);
  if (memberResult.error) logDev("WORKSPACE MEMBERS ERROR:", memberResult.error);
  const rows = (memberResult.data || []) as Omit<WorkspaceMember, "profile">[];
  const memberIds = new Set(rows.map((row) => row.user_id));
  const candidates = new Set<string>();
  const add = (first: string | null | undefined, second: string | null | undefined) => {
    if (!first || !second) return;
    const other = first === me ? second : second === me ? first : null;
    if (!other || other === me || memberIds.has(other)) return;
    candidates.add(other);
  };
  ((connections.data || []) as { user_one_id: string; user_two_id: string }[]).forEach((row) => add(row.user_one_id, row.user_two_id));
  ((research.data || []) as { requester_id: string; receiver_id: string }[]).forEach((row) => add(row.requester_id, row.receiver_id));
  ((profileRequests.data || []) as { requester_id: string; receiver_id: string }[]).forEach((row) => add(row.requester_id, row.receiver_id));

  const ids = Array.from(new Set([...memberIds, ...candidates]));
  const profiles: Record<string, WorkspaceProfile> = {};
  let profileFailed = false;
  if (ids.length > 0) {
    const { data, error } = await supabase.from("profiles").select(PROFILE_FIELDS).in("id", ids);
    if (error) {
      logDev("WORKSPACE PROFILES ERROR:", error);
      profileFailed = true;
    }
    ((data || []) as WorkspaceProfile[]).forEach((profile) => {
      profiles[profile.id] = profile;
    });
  }
  return {
    members: rows.map((row) => ({ ...row, profile: profiles[row.user_id] || null })),
    candidates: profileFailed ? [] : Array.from(candidates).map((id) => profiles[id]).filter((profile): profile is WorkspaceProfile => Boolean(profile)),
  };
}
