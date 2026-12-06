/*
 * 6 Dec 2026: the same rules as the website, in one place for the app:
 * passwords (lib/passwordPolicy.ts), profile completeness
 * (lib/profileCompletion.ts), the Terms version and age (lib/legal.ts) and
 * what may be uploaded (lib/uploadRules.ts).
 */

// ── Passwords (keep identical to Supabase Auth's settings) ──────────────────

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_HINT =
  "At least 8 characters, with an uppercase letter, a lowercase letter and a number.";

export function passwordProblem(password: string): string {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[A-Z]/.test(password)) return "Add at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Add at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Add at least one number.";
  return "";
}

// ── Terms and age ────────────────────────────────────────────────────────────

/** Must match public.current_terms_version() and the website's lib/legal.ts. */
export const TERMS_VERSION = "2026-11-16";

export const TERMS_DATE_LABEL = "16 November 2026";

/** Minimum age for an account (Bangladesh Personal Data Protection Act 2026, s.9). */
export const MINIMUM_AGE = 18;

// ── Profile completeness ─────────────────────────────────────────────────────

export type CompletionFields = {
  full_name?: string | null;
  department?: string | null;
  user_role?: string | null;
  academic_level?: string | null;
  skills?: string | null;
  interests?: string | null;
  bio?: string | null;
  research_area?: string | null;
  expertise?: string | null;
  profile_pic_url?: string | null;
  batch?: string | null;
  session?: string | null;
  graduation_year?: string | number | null;
  current_position?: string | null;
  company_or_institution?: string | null;
};

export const COMPLETION_COLUMNS =
  "full_name, department, user_role, academic_level, skills, interests, bio, research_area, expertise, profile_pic_url, batch, session, graduation_year, current_position, company_or_institution";

const filled = (value: string | number | null | undefined) =>
  value !== null && value !== undefined && String(value).trim().length > 0;

export function profileCompletion(profile: CompletionFields | null | undefined): {
  score: number;
  missing: string[];
} {
  const p = profile ?? {};
  const checks: [string, boolean][] = [
    ["Full name", filled(p.full_name)],
    ["Department", filled(p.department)],
    ["Role", filled(p.user_role)],
    ["Academic level", filled(p.academic_level)],
    ["Skills", filled(p.skills)],
    ["Research interests", filled(p.interests)],
    ["Bio", filled(p.bio)],
    ["Research area", filled(p.research_area)],
    ["Expertise", filled(p.expertise)],
    ["Profile photo", filled(p.profile_pic_url)],
  ];
  if (p.user_role === "student") checks.push(["Batch", filled(p.batch)], ["Session", filled(p.session)]);
  if (p.user_role === "alumni") {
    checks.push(
      ["Graduation year", filled(p.graduation_year)],
      ["Current position", filled(p.current_position)],
      ["Company or institution", filled(p.company_or_institution)],
    );
  }
  if (p.user_role === "faculty") checks.push(["Institution", filled(p.company_or_institution)]);
  const done = checks.filter(([, ok]) => ok).length;
  return {
    score: Math.round((done / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([name]) => name),
  };
}

// ── Uploads (the storage buckets check the same on the server) ───────────────

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024;

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];

const SAFE_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/zip",
  "application/x-zip-compressed",
  "application/json",
  "text/csv",
  "text/plain",
  "text/markdown",
  ...IMAGE_TYPES,
  "application/octet-stream",
]);

export const AUDIO_TYPES = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/aac"];

const AUDIO_ALIASES: Record<string, string> = {
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/mp3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-aac": "audio/aac",
};

/**
 * The type a file is stored with: known safe types keep theirs, the rest
 * become plain downloads, so nothing uploaded can open as a web page. In
 * chats audio keeps an audio type, so it plays.
 */
export function storedType(type: string | null | undefined, options: { allowAudio?: boolean } = {}) {
  const t = (type || "").toLowerCase();
  if (SAFE_TYPES.has(t)) return t;
  if (options.allowAudio) {
    const audio = AUDIO_ALIASES[t] || t;
    if (AUDIO_TYPES.includes(audio)) return audio;
  }
  return "application/octet-stream";
}

function megabytes(bytes: number) {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export type PickedFile = {
  uri: string;
  name: string;
  /** May be empty when the phone does not know it. */
  mimeType: string;
  size: number;
};

/** What is wrong with a file for a post or workspace, or "". */
export function uploadProblem(file: PickedFile, options: { imagesOnly?: boolean } = {}) {
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (options.imagesOnly) {
    if (!IMAGE_TYPES.includes(file.mimeType)) return `"${file.name}" is not a PNG, JPG, GIF or WebP image.`;
    if (file.size > MAX_IMAGE_BYTES) return `"${file.name}" is larger than ${megabytes(MAX_IMAGE_BYTES)}.`;
    return "";
  }
  if (file.size > MAX_FILE_BYTES) return `"${file.name}" is larger than ${megabytes(MAX_FILE_BYTES)}.`;
  return "";
}

/** What is wrong with a file for a chat message, or "". */
export function chatUploadProblem(file: PickedFile) {
  if (file.size === 0) return `"${file.name}" is empty.`;
  if (file.size > MAX_CHAT_FILE_BYTES) {
    return `"${file.name}" is larger than ${megabytes(MAX_CHAT_FILE_BYTES)}. Share bigger files in a workspace.`;
  }
  return "";
}

/** The extension for a storage path: letters and digits only. */
export function fileExt(name: string) {
  const parts = name.split(".");
  const ext = parts.length > 1 ? (parts.pop() || "").toLowerCase() : "";
  return /^[a-z0-9]{1,10}$/.test(ext) ? ext : "bin";
}

export function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file";
}
