import { useLocalSearchParams, useRouter, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { Button, SelectField, TextField } from "@/components/ui/Controls";
import { BookOpen, FileText, Globe, Paperclip, Plus, Search, Upload, X } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors, fonts, hitSlop } from "@/constants/theme";
import { chooseAction, confirmAction, friendlyError, isUnclearFailure, notify } from "@/lib/feedback";
import { pickDocuments, pickImage } from "@/lib/files";
import { uploadFile } from "@/lib/files";
import { displayName, formatFileSize } from "@/lib/format";
import { PUBLIC_BUCKET_NAME, RESTRICTED_BUCKET_NAME } from "@/lib/posts/loadPosts";
import { DEFAULT_POST_TYPE, POST_TYPE_GROUPS, POST_TYPES, postTypeInfo } from "@/lib/posts/postTypes";
import type { PlatformAuthor } from "@/lib/posts/types";
import { fileExt, type PickedFile, storedType, uploadProblem } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev, newId, safeFilterTerm } from "@/lib/util";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: "Create post", the website's pop-up post editor as a full
 * screen: what you are sharing (21 kinds in 4 groups), title, abstract (for
 * papers), text, topics, DOI, who can read it, the full paper and who may
 * open it, co-authors (members or names) and files. The files are uploaded
 * first, then the post, its co-authors and its files are saved in one
 * database call (create_post), so either all of it is saved or none.
 * Closing with something written asks first.
 */

const VISIBILITY_OPTIONS = [
  { value: "public", label: "Public", hint: "Everyone can read the full post" },
  { value: "abstract_only", label: "Abstract only", hint: "Readers see the abstract first" },
  { value: "private", label: "Private", hint: "Limited visibility" },
];

const PAPER_ACCESS_OPTIONS = [
  { value: "public", label: "Public full paper", hint: "Anyone who can see the post can open it" },
  { value: "request_required", label: "Request required", hint: "People ask you for the full paper" },
  { value: "private", label: "Private full paper", hint: "Only you can open it" },
];

const MAX_POST_FILES = 20;
const MAX_POST_AUTHORS = 50;

type PendingAttachment = {
  storage_path: string;
  bucket_name: string;
  file_url: string;
  original_name: string;
  mime_type: string | null;
  file_ext: string;
  file_size: number;
  attachment_type: string;
  file_role: "full_paper" | "attachment";
};

function detectAttachmentType(file: PickedFile) {
  const name = file.name.toLowerCase();
  const mime = file.mimeType.toLowerCase();
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (name.endsWith(".doc") || name.endsWith(".docx") || mime.includes("word")) return "document";
  if (name.endsWith(".txt") || name.endsWith(".md") || mime.startsWith("text/")) return "text";
  if (name.endsWith(".ppt") || name.endsWith(".pptx") || mime.includes("presentation")) return "presentation";
  if (name.endsWith(".xls") || name.endsWith(".xlsx") || name.endsWith(".csv") || mime.includes("spreadsheet")) return "spreadsheet";
  if (mime.startsWith("image/")) return "image";
  if (/\.(py|js|ts|java|cpp|c|cs|php|rb|go|rs)$/.test(name)) return "code";
  if (/\.(zip|rar|7z)$/.test(name)) return "archive";
  return "other";
}

export default function ComposeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ type?: string; pick?: string }>();
  const { userId, profile, email } = useSession();
  const name = displayName(profile ?? { email }, "You");

  const initialType = postTypeInfo(typeof params.type === "string" ? params.type : DEFAULT_POST_TYPE);
  const [postType, setPostType] = useState(initialType.value);
  const [contentCategory, setContentCategory] = useState(initialType.category);
  const [visibilityMode, setVisibilityMode] = useState(initialType.category === "research_paper" ? "abstract_only" : "public");
  const [fullPaperAccessMode, setFullPaperAccessMode] = useState(
    initialType.category === "research_paper" ? "request_required" : "public",
  );
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [abstract, setAbstract] = useState("");
  const [doi, setDoi] = useState("");
  const [keywords, setKeywords] = useState("");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fullPaperFile, setFullPaperFile] = useState<PickedFile | null>(null);
  const [coAuthorsOpen, setCoAuthorsOpen] = useState(false);
  const [coAuthorSearch, setCoAuthorSearch] = useState("");
  const [suggestions, setSuggestions] = useState<PlatformAuthor[]>([]);
  const [platformAuthors, setPlatformAuthors] = useState<PlatformAuthor[]>([]);
  const [manualName, setManualName] = useState("");
  const [manualAuthors, setManualAuthors] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const pickedOnStart = useRef(false);

  const isPaper = contentCategory === "research_paper";
  const typeInfo = postTypeInfo(postType);
  const hasText =
    Boolean(title.trim() || content.trim() || abstract.trim() || doi.trim() || keywords.trim()) ||
    files.length > 0 ||
    Boolean(fullPaperFile) ||
    platformAuthors.length > 0 ||
    manualAuthors.length > 0;

  // Closing with something written asks first ("Are you sure to close this post?").
  usePreventRemove(hasText && !publishing, ({ repeat }) => {
    void confirmAction({
      title: "Are you sure to close this post?",
      message: "What you have written so far will be lost.",
      confirmLabel: "Close",
      cancelLabel: "Continue editing",
      tone: "danger",
    }).then((close) => {
      if (close) repeat();
    });
  });

  // The bottom of the Feed's box: "add a picture" opens the gallery at once.
  useEffect(() => {
    if (params.pick !== "image" || pickedOnStart.current) return;
    pickedOnStart.current = true;
    void pickImage().then((file) => {
      if (file) setFiles((current) => [...current, file]);
    });
  }, [params.pick]);

  // Members as co-authors: search by name, email or department (audit RG-16).
  useEffect(() => {
    const query = safeFilterTerm(coAuthorSearch);
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, department, profile_pic_url")
        .or(`full_name.ilike.%${query}%,email.ilike.%${query}%,department.ilike.%${query}%`)
        .limit(8);
      if (cancelled) return;
      if (error) {
        logDev("AUTHOR SEARCH ERROR:", error);
        setSuggestions([]);
        return;
      }
      setSuggestions(
        ((data || []) as PlatformAuthor[]).filter(
          (person) => person.id !== userId && !platformAuthors.some((author) => author.id === person.id),
        ),
      );
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [coAuthorSearch, platformAuthors, userId]);

  const chooseType = async () => {
    const choice = await chooseAction({
      title: "What are you sharing?",
      options: POST_TYPE_GROUPS.flatMap((group) =>
        POST_TYPES.filter((type) => type.group === group).map((type) => ({
          label: type.label,
          value: type.value,
          hint: type.hint,
          group,
          selected: type.value === postType,
        })),
      ),
    });
    if (!choice) return;
    const info = postTypeInfo(choice);
    setPostType(info.value);
    if (info.category === contentCategory) return;
    setContentCategory(info.category);
    if (info.category === "research_paper") {
      setVisibilityMode("abstract_only");
      setFullPaperAccessMode("request_required");
    } else {
      setVisibilityMode("public");
      setFullPaperAccessMode("public");
      setFullPaperFile(null);
    }
  };

  const chooseVisibility = async () => {
    const choice = await chooseAction({
      title: "Who can read it?",
      options: VISIBILITY_OPTIONS.map((option) => ({ ...option, selected: option.value === visibilityMode })),
    });
    if (choice) setVisibilityMode(choice);
  };

  const choosePaperAccess = async () => {
    const choice = await chooseAction({
      title: "Full paper access",
      options: PAPER_ACCESS_OPTIONS.map((option) => ({ ...option, selected: option.value === fullPaperAccessMode })),
    });
    if (choice) setFullPaperAccessMode(choice);
  };

  const addFiles = async () => {
    const picked = await pickDocuments({ multiple: true });
    if (picked.length > 0) setFiles((current) => [...current, ...picked]);
  };

  const addManualAuthor = () => {
    const clean = manualName.trim();
    if (!clean) return;
    if (!manualAuthors.includes(clean)) setManualAuthors((current) => [...current, clean]);
    setManualName("");
  };

  const close = () => router.back();

  const upload = async (file: PickedFile, contentId: string, index: number, restricted: boolean, role: "full_paper" | "attachment") => {
    const ext = fileExt(file.name);
    const bucket = restricted ? RESTRICTED_BUCKET_NAME : PUBLIC_BUCKET_NAME;
    const path = `uploads/${userId}/${contentId}/${Date.now()}-${index}.${ext}`;
    const type = storedType(file.mimeType);
    const size = await uploadFile(bucket, path, file, type);
    const fileUrl = restricted ? "" : supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    const pending: PendingAttachment = {
      storage_path: path,
      bucket_name: bucket,
      file_url: fileUrl,
      original_name: file.name,
      mime_type: file.mimeType || null,
      file_ext: ext,
      file_size: file.size || size,
      attachment_type: detectAttachmentType(file),
      file_role: role,
    };
    return pending;
  };

  const removeUploads = async (uploaded: PendingAttachment[]) => {
    const byBucket = new Map<string, string[]>();
    uploaded.forEach((file) => byBucket.set(file.bucket_name, [...(byBucket.get(file.bucket_name) || []), file.storage_path]));
    for (const [bucket, paths] of byBucket) {
      const { error } = await supabase.storage.from(bucket).remove(paths);
      if (error) logDev("REMOVE UNUSED UPLOADS ERROR:", error);
    }
  };

  const publish = async () => {
    if (publishing) return;
    if (!title.trim()) return notify("Add a title first.", "info");
    if (!content.trim() && !abstract.trim()) return notify("Write the post text or an abstract first.", "info");
    if (isPaper && !abstract.trim()) return notify("For research paper posts, abstract is required.", "info");
    if (isPaper && fullPaperAccessMode === "request_required" && !fullPaperFile) {
      return notify("Upload the full paper file for request-based access.", "info");
    }
    const problem = [fullPaperFile, ...files]
      .filter((file): file is PickedFile => Boolean(file))
      .map((file) => uploadProblem(file))
      .find(Boolean);
    if (problem) return notify(problem, "error");
    if ((fullPaperFile ? 1 : 0) + files.length > MAX_POST_FILES) return notify(`A post can have up to ${MAX_POST_FILES} files.`, "info");
    if (platformAuthors.length + manualAuthors.length > MAX_POST_AUTHORS) {
      return notify(`A post can list up to ${MAX_POST_AUTHORS} co-authors.`, "info");
    }

    setPublishing(true);
    const contentId = newId();
    const uploaded: PendingAttachment[] = [];
    let askedDatabase = false;
    try {
      if (fullPaperFile) {
        const restricted = isPaper && (fullPaperAccessMode === "request_required" || fullPaperAccessMode === "private");
        uploaded.push(await upload(fullPaperFile, contentId, 0, restricted, "full_paper"));
      }
      for (let i = 0; i < files.length; i++) {
        uploaded.push(await upload(files[i], contentId, i + 1, false, "attachment"));
      }
      const authors = [
        ...platformAuthors.map((author) => ({ profile_id: author.id })),
        ...manualAuthors.map((authorName) => ({ manual_name: authorName })),
      ];
      askedDatabase = true;
      const { error } = await supabase.rpc("create_post", {
        p_id: contentId,
        p_title: title.trim(),
        p_content: content.trim(),
        p_abstract: abstract.trim() || null,
        p_post_type: postType,
        p_content_category: contentCategory,
        p_visibility_mode: visibilityMode,
        p_full_paper_access_mode: fullPaperAccessMode,
        p_doi: doi.trim() || null,
        p_keywords: keywords.trim() || null,
        p_authors: authors,
        p_attachments: uploaded,
      });
      if (error) throw error;
    } catch (error) {
      // No answer from the server: the post may be saved anyway; then its
      // files must stay. They are removed only when it certainly was not.
      let saved = false;
      let keepUploads = false;
      if (askedDatabase && isUnclearFailure(error)) {
        const { data, error: checkError } = await supabase.from("contents").select("id").eq("id", contentId).maybeSingle();
        if (data) saved = true;
        else if (checkError) keepUploads = true;
      }
      if (!saved) {
        logDev("CREATE POST ERROR:", error);
        if (!keepUploads) await removeUploads(uploaded);
        notify(friendlyError(error, "Could not create the post."), "error");
        setPublishing(false);
        return;
      }
    }
    notify("Your post is published.", "success");
    // publishing stays true, so leaving does not ask "close this post?".
    router.back();
  };

  const visibilityLabel = VISIBILITY_OPTIONS.find((option) => option.value === visibilityMode)?.label ?? visibilityMode;
  const paperAccessLabel = PAPER_ACCESS_OPTIONS.find((option) => option.value === fullPaperAccessMode)?.label ?? fullPaperAccessMode;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.sheet }} behavior="padding">
      {/* Title bar */}
      <View style={[styles.bar, { paddingTop: insets.top }]}>
        <View style={styles.barRow}>
          <Pressable onPress={close} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Close the post editor" style={styles.close}>
            <X size={24} color={colors.text} />
          </Pressable>
          <T weight="semibold" size={19} style={{ flex: 1 }} accessibilityRole="header">
            Create post
          </T>
          <Button
            label={publishing ? "Publishing…" : "Publish"}
            size="sm"
            loading={publishing}
            disabled={!title.trim()}
            onPress={() => void publish()}
            style={{ alignSelf: "center" }}
          />
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
        {/* Who is posting */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
          <Avatar name={name} uri={profile?.profile_pic_url} size={46} />
          <View style={{ flex: 1 }}>
            <T weight="semibold" size={16.5}>
              {name}
            </T>
            <Pressable onPress={() => void chooseVisibility()} accessibilityRole="button" style={styles.pill}>
              <Globe size={14} color={colors.muted} />
              <T weight="medium" size={13.5} color={colors.muted}>
                {visibilityLabel} ▾
              </T>
            </Pressable>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, gap: 16 }}>
          <SelectField label="What are you sharing?" value={typeInfo.label} hint={typeInfo.hint} onPress={() => void chooseType()} />

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Title"
            placeholderTextColor={colors.faint}
            multiline
            selectionColor={colors.primary}
            accessibilityLabel="Title"
            style={styles.title}
          />

          {isPaper ? (
            <TextField value={abstract} onChangeText={setAbstract} placeholder="Abstract (required for papers)…" multiline accessibilityLabel="Abstract" />
          ) : null}

          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder={isPaper ? "Body or introduction (optional)…" : "Share your update, findings or question…"}
            placeholderTextColor={colors.faint}
            multiline
            textAlignVertical="top"
            selectionColor={colors.primary}
            accessibilityLabel={isPaper ? "Body or introduction" : "Post text"}
            style={styles.body}
          />

          <TextField label="Topics" value={keywords} onChangeText={setKeywords} placeholder="NLP, Bangla, BERT, …" hint="Separate topics with commas." />
          {isPaper ? (
            <TextField label="DOI (optional)" value={doi} onChangeText={setDoi} placeholder="10.1234/abcd5678" autoCapitalize="none" />
          ) : null}

          <SelectField label="Visibility" value={visibilityLabel} onPress={() => void chooseVisibility()} />
          {isPaper ? <SelectField label="Full paper access" value={paperAccessLabel} onPress={() => void choosePaperAccess()} /> : null}

          {/* Co-authors */}
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <T weight="semibold" size={14}>
                Co-authors
                {platformAuthors.length + manualAuthors.length > 0 ? (
                  <T size={14} color={colors.muted}>
                    {" "}
                    ({platformAuthors.length + manualAuthors.length})
                  </T>
                ) : null}
              </T>
              <T weight="semibold" size={14} color={colors.primary} onPress={() => setCoAuthorsOpen((open) => !open)} accessibilityRole="button">
                {coAuthorsOpen ? "Done" : "Add co-authors"}
              </T>
            </View>
            {platformAuthors.length + manualAuthors.length > 0 ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {platformAuthors.map((author) => (
                  <View key={author.id} style={[styles.tag, { backgroundColor: colors.primarySoft }]}>
                    <Avatar name={displayName(author)} uri={author.profile_pic_url} size={22} />
                    <T weight="medium" size={14} color={colors.primary}>
                      {displayName(author)}
                    </T>
                    <Pressable
                      onPress={() => setPlatformAuthors((current) => current.filter((item) => item.id !== author.id))}
                      hitSlop={hitSlop}
                      accessibilityLabel={`Remove ${displayName(author)}`}
                    >
                      <X size={14} color={colors.primary} />
                    </Pressable>
                  </View>
                ))}
                {manualAuthors.map((authorName) => (
                  <View key={authorName} style={styles.tag}>
                    <T weight="medium" size={14}>
                      {authorName}
                    </T>
                    <Pressable
                      onPress={() => setManualAuthors((current) => current.filter((item) => item !== authorName))}
                      hitSlop={hitSlop}
                      accessibilityLabel={`Remove ${authorName}`}
                    >
                      <X size={14} color={colors.muted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}
            {coAuthorsOpen ? (
              <View style={{ gap: 10 }}>
                <TextField
                  icon={Search}
                  value={coAuthorSearch}
                  onChangeText={setCoAuthorSearch}
                  placeholder="Search AcademicOrbit members by name, email or department…"
                  autoCapitalize="none"
                />
                {suggestions.map((person) => (
                  <Pressable
                    key={person.id}
                    onPress={() => {
                      setPlatformAuthors((current) => [...current, person]);
                      setCoAuthorSearch("");
                      setSuggestions([]);
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: colors.fill }]}
                  >
                    <Avatar name={displayName(person)} uri={person.profile_pic_url} size={36} />
                    <View style={{ flex: 1 }}>
                      <T weight="semibold" size={15} numberOfLines={1}>
                        {displayName(person)}
                      </T>
                      <T size={13} color={colors.muted} numberOfLines={1}>
                        {person.department || person.email}
                      </T>
                    </View>
                    <Plus size={18} color={colors.primary} />
                  </Pressable>
                ))}
                <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                  <TextField
                    containerStyle={{ flex: 1 }}
                    value={manualName}
                    onChangeText={setManualName}
                    placeholder="Or the name of someone not on AcademicOrbit…"
                    onSubmitEditing={addManualAuthor}
                    returnKeyType="done"
                  />
                  <Button label="Add" variant="outline" onPress={addManualAuthor} style={{ height: 48, borderRadius: 12 }} />
                </View>
              </View>
            ) : null}
          </View>

          {/* Files */}
          <Pressable onPress={() => void addFiles()} accessibilityRole="button" style={({ pressed }) => [styles.addFiles, pressed && { backgroundColor: colors.fill }]}>
            <View style={styles.fileCircle}>
              <Paperclip size={19} color={colors.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight="semibold" size={15.5}>
                Add files
              </T>
              <T size={13.5} color={colors.muted}>
                PDF, images, datasets, code or slides.
              </T>
            </View>
          </Pressable>
          {files.length > 0 ? (
            <View style={{ gap: 8 }}>
              {files.map((file, index) => (
                <View key={`${file.uri}-${index}`} style={styles.fileRow}>
                  <FileText size={18} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <T weight="medium" size={14.5} numberOfLines={1}>
                      {file.name}
                    </T>
                    <T size={12.5} color={colors.muted}>
                      {formatFileSize(file.size)}
                    </T>
                  </View>
                  <Pressable
                    onPress={() => setFiles((current) => current.filter((_, i) => i !== index))}
                    hitSlop={hitSlop}
                    accessibilityLabel={`Remove ${file.name}`}
                  >
                    <X size={18} color={colors.muted} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          {/* The full paper (papers that are not public) */}
          {isPaper && fullPaperAccessMode !== "public" ? (
            <View style={styles.paperBox}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <BookOpen size={17} color={colors.primary} />
                <T weight="semibold" size={13} color={colors.primaryDark} uppercase tracking={0.6}>
                  Full paper file
                </T>
              </View>
              <T size={14} color={colors.primaryDark} leading={1.45}>
                Upload the restricted full paper. Other people will need to request access to view this file.
              </T>
              <Pressable
                onPress={async () => {
                  const [file] = await pickDocuments({ multiple: false });
                  if (file) setFullPaperFile(file);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [styles.fileRow, { backgroundColor: colors.sheet }, pressed && { opacity: 0.8 }]}
              >
                <BookOpen size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  {fullPaperFile ? (
                    <>
                      <T weight="semibold" size={14.5} numberOfLines={1}>
                        {fullPaperFile.name}
                      </T>
                      <T size={12.5} color={colors.muted}>
                        {formatFileSize(fullPaperFile.size)}
                      </T>
                    </>
                  ) : (
                    <T size={14.5} color={colors.muted}>
                      Choose the full paper file
                    </T>
                  )}
                </View>
                <Upload size={18} color={colors.primary} />
              </Pressable>
            </View>
          ) : null}

          <Button
            label={publishing ? "Publishing…" : "Publish post"}
            size="lg"
            full
            loading={publishing}
            disabled={!title.trim()}
            onPress={() => void publish()}
            style={{ marginTop: 6 }}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.sheet, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineStrong },
  barRow: { height: 56, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6, paddingRight: 12 },
  close: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    marginTop: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 23,
    lineHeight: 30,
    color: colors.text,
    paddingVertical: 4,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 17,
    lineHeight: 25,
    color: colors.text,
    minHeight: 140,
    paddingVertical: 4,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    backgroundColor: colors.fill,
    paddingLeft: 6,
    paddingRight: 10,
    paddingVertical: 4,
  },
  suggestion: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 10 },
  addFiles: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.lineStrong,
    padding: 12,
  },
  fileCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.fill, alignItems: "center", justifyContent: "center" },
  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  paperBox: {
    gap: 10,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primaryTint,
    padding: 14,
  },
});
