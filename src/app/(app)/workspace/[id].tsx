import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { Button, Chip, ChipRow, IconButton, ProgressBar, SelectField, Tag, TextField, UnderlineTabs } from "@/components/ui/Controls";
import { DateField } from "@/components/ui/DateField";
import {
  Calendar,
  CircleCheck,
  Copy,
  Ellipsis,
  FileText,
  Flag,
  FolderKanban,
  Lock,
  MessageCircle,
  Paperclip,
  Trash2,
  Upload,
  Users,
  Video,
} from "@/components/ui/icons";
import { EmptyState, ErrorView, goBack, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { chooseAction, confirmAction, friendlyError, notify } from "@/lib/feedback";
import { openRemoteFile, pickDocuments, uploadFile } from "@/lib/files";
import { capitalize, displayName, formatDate, formatDateTime, formatDuration, formatFileSize, formatPostTime } from "@/lib/format";
import { loadConversations } from "@/lib/messages";
import { fileExt, type PickedFile, storedType, uploadProblem } from "@/lib/rules";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import {
  fileCategory,
  loadTeam,
  loadWorkspaceDetails,
  MILESTONE_STATUSES,
  PRIORITIES,
  roomName,
  statusLabel,
  TASK_STATUSES,
  type Workspace,
  WORKSPACE_FILES_BUCKET,
  type WorkspaceFile,
  type WorkspaceMeeting,
  type WorkspaceMember,
  type WorkspaceMilestone,
  type WorkspaceProfile,
  type WorkspaceRecording,
  type WorkspaceTask,
  type WorkspaceUpdate,
  withSignedUrls,
} from "@/lib/workspace";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: one workspace (the website's /workspace, the same database
 * calls) with its eight tabs: Overview, Tasks, Milestones, Files, Members,
 * Meetings (Jitsi rooms; Join opens the Jitsi app or the browser),
 * Recordings (their details; recording is done on a computer) and Updates.
 */

type Tab = "overview" | "tasks" | "milestones" | "files" | "members" | "meetings" | "recordings" | "updates";

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "tasks", label: "Tasks" },
  { key: "milestones", label: "Milestones" },
  { key: "files", label: "Files" },
  { key: "members", label: "Members" },
  { key: "meetings", label: "Meetings" },
  { key: "recordings", label: "Recordings" },
  { key: "updates", label: "Updates" },
];

function statusTone(status: string) {
  if (status === "completed") return "green" as const;
  if (status === "in_progress") return "blue" as const;
  if (status === "review") return "violet" as const;
  return "neutral" as const;
}

function priorityTone(priority: string) {
  if (priority === "high") return "red" as const;
  if (priority === "medium") return "amber" as const;
  return "neutral" as const;
}

export default function WorkspaceScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const workspaceId = typeof id === "string" ? id : "";
  const { userId } = useSession();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [tasks, setTasks] = useState<WorkspaceTask[]>([]);
  const [files, setFiles] = useState<WorkspaceFile[]>([]);
  const [milestones, setMilestones] = useState<WorkspaceMilestone[]>([]);
  const [meetings, setMeetings] = useState<WorkspaceMeeting[]>([]);
  const [recordings, setRecordings] = useState<WorkspaceRecording[]>([]);
  const [updates, setUpdates] = useState<WorkspaceUpdate[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [candidates, setCandidates] = useState<WorkspaceProfile[]>([]);

  // Forms
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskAssignedTo, setTaskAssignedTo] = useState("");
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [milestoneDescription, setMilestoneDescription] = useState("");
  const [milestoneDueDate, setMilestoneDueDate] = useState("");
  const [meetingTitle, setMeetingTitle] = useState("");
  const [meetingStart, setMeetingStart] = useState("");
  const [updateText, setUpdateText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const isOwner = Boolean(workspace && workspace.owner_id === userId);
  const shared = workspace?.workspace_type === "shared";

  const loadTeamNow = useCallback(async () => {
    if (!workspaceId || !userId) return;
    const team = await loadTeam(workspaceId, userId);
    setMembers(team.members);
    setCandidates(team.candidates);
  }, [workspaceId, userId]);

  const loadAll = useCallback(async () => {
    if (!workspaceId || !userId) return;
    const { data, error } = await supabase.from("workspaces").select("*").eq("id", workspaceId).maybeSingle();
    if (error) {
      logDev("LOAD WORKSPACE ERROR:", error);
      setFailed(true);
      return;
    }
    if (!data) {
      setMissing(true);
      return;
    }
    setWorkspace(data as Workspace);
    const [details] = await Promise.all([loadWorkspaceDetails(workspaceId), loadTeamNow()]);
    setTasks(details.tasks);
    setFiles(details.files);
    setMilestones(details.milestones);
    setMeetings(details.meetings);
    setRecordings(details.recordings);
    setUpdates(details.updates);
    setFailed(details.failed);
  }, [workspaceId, userId, loadTeamNow]);

  useEffect(() => {
    void loadAll().finally(() => setLoading(false));
  }, [loadAll]);

  const refresh = async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  };

  const people = useMemo(() => {
    const map: Record<string, WorkspaceProfile> = {};
    members.forEach((member) => {
      if (member.profile) map[member.user_id] = member.profile;
    });
    return map;
  }, [members]);
  const nameOf = (personId: string | null | undefined) => (personId ? displayName(people[personId] ?? null, personId === userId ? "You" : "Member") : "");

  const completed = tasks.filter((task) => task.status === "completed").length;
  const progress = tasks.length === 0 ? 0 : Math.round((completed / tasks.length) * 100);
  const counts = {
    todo: tasks.filter((task) => task.status === "todo").length,
    in_progress: tasks.filter((task) => task.status === "in_progress").length,
    review: tasks.filter((task) => task.status === "review").length,
    completed,
  };

  // ── Actions (the same as the website) ──────────────────────────────────────

  const makeShared = async () => {
    if (!workspace) return;
    const ok = await confirmAction({
      title: "Make this workspace shared?",
      message: "You can then add collaborators, and a group chat is created for the team.",
      confirmLabel: "Make shared",
    });
    if (!ok) return;
    const { error } = await supabase.rpc("make_workspace_shared", { p_workspace_id: workspace.id });
    if (error) {
      logDev("MAKE SHARED ERROR:", error);
      notify(friendlyError(error, "Could not convert the workspace."), "error");
      return;
    }
    setWorkspace({ ...workspace, workspace_type: "shared", updated_at: new Date().toISOString() });
    notify("The workspace is shared now. Its group chat is in Messages.", "success");
  };

  const openGroupChat = async () => {
    const chats = await loadConversations(userId);
    const chat = chats?.find((row) => row.workspace_id === workspaceId && row.conversation_type === "workspace_group");
    if (!chat) {
      notify("The group chat appears in Messages once the workspace is shared.", "info");
      return;
    }
    router.push(`/messages/${chat.id}`);
  };

  const openMenu = async () => {
    const choice = await chooseAction({
      title: workspace?.title,
      options: [
        ...(isOwner && !shared ? [{ label: "Make shared", value: "share", hint: "Add collaborators and get a group chat" }] : []),
        ...(shared ? [{ label: "Open group chat", value: "chat" }] : []),
        { label: "Refresh", value: "refresh" },
      ],
    });
    if (choice === "share") await makeShared();
    if (choice === "chat") await openGroupChat();
    if (choice === "refresh") await refresh();
  };

  const addTask = async () => {
    if (busy) return;
    if (!taskTitle.trim()) {
      notify("Add a task title.", "info");
      return;
    }
    setBusy("task");
    const { data, error } = await supabase
      .from("workspace_tasks")
      .insert({
        workspace_id: workspaceId,
        title: taskTitle.trim(),
        description: taskDescription.trim() || null,
        status: "todo",
        priority: taskPriority,
        due_date: taskDueDate || null,
        assigned_to: taskAssignedTo || null,
        created_by: userId,
      })
      .select("*")
      .single();
    setBusy(null);
    if (error || !data) {
      logDev("ADD TASK ERROR:", error);
      notify(friendlyError(error, "Could not add the task."), "error");
      return;
    }
    setTaskTitle("");
    setTaskDescription("");
    setTaskPriority("medium");
    setTaskDueDate("");
    setTaskAssignedTo("");
    setTasks((current) => [data as WorkspaceTask, ...current]);
  };

  const changeTaskStatus = async (task: WorkspaceTask) => {
    const next = await chooseAction({
      title: task.title,
      options: TASK_STATUSES.map((status) => ({ ...status, selected: status.value === task.status })),
    });
    if (!next || next === task.status) return;
    const { data, error } = await supabase
      .from("workspace_tasks")
      .update({ status: next, updated_at: new Date().toISOString() })
      .eq("id", task.id)
      .select("*")
      .single();
    if (error || !data) {
      logDev("UPDATE TASK ERROR:", error);
      notify(friendlyError(error, "Could not update the task."), "error");
      return;
    }
    setTasks((current) => current.map((item) => (item.id === task.id ? (data as WorkspaceTask) : item)));
  };

  const addMilestone = async () => {
    if (busy) return;
    if (!milestoneTitle.trim()) {
      notify("Add a milestone title.", "info");
      return;
    }
    setBusy("milestone");
    const { data, error } = await supabase
      .from("workspace_milestones")
      .insert({
        workspace_id: workspaceId,
        created_by: userId,
        title: milestoneTitle.trim(),
        description: milestoneDescription.trim() || null,
        due_date: milestoneDueDate || null,
        status: "planned",
      })
      .select("*")
      .single();
    setBusy(null);
    if (error || !data) {
      logDev("ADD MILESTONE ERROR:", error);
      notify(friendlyError(error, "Could not add the milestone."), "error");
      return;
    }
    setMilestoneTitle("");
    setMilestoneDescription("");
    setMilestoneDueDate("");
    setMilestones((current) => [data as WorkspaceMilestone, ...current]);
  };

  const changeMilestoneStatus = async (milestone: WorkspaceMilestone) => {
    const next = await chooseAction({
      title: milestone.title,
      options: MILESTONE_STATUSES.map((status) => ({ ...status, selected: status.value === milestone.status })),
    });
    if (!next || next === milestone.status) return;
    const { data, error } = await supabase
      .from("workspace_milestones")
      .update({ status: next, updated_at: new Date().toISOString() })
      .eq("id", milestone.id)
      .select("*")
      .single();
    if (error || !data) {
      logDev("UPDATE MILESTONE ERROR:", error);
      notify(friendlyError(error, "Could not update the milestone."), "error");
      return;
    }
    setMilestones((current) => current.map((item) => (item.id === milestone.id ? (data as WorkspaceMilestone) : item)));
  };

  const uploadFiles = async () => {
    if (busy) return;
    const picked = await pickDocuments({ multiple: true });
    if (picked.length === 0) return;
    const problem = picked.map((file) => uploadProblem(file)).find(Boolean);
    if (problem) {
      notify(problem, "error");
      return;
    }
    setBusy("files");
    let saved = 0;
    try {
      for (let i = 0; i < picked.length; i++) {
        const file: PickedFile = picked[i];
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${workspaceId}/${userId}/${Date.now()}-${i}-${safeName}`;
        let bytes = 0;
        try {
          bytes = await uploadFile(WORKSPACE_FILES_BUCKET, path, file, storedType(file.mimeType));
        } catch (error) {
          logDev("WORKSPACE UPLOAD ERROR:", error);
          notify(friendlyError(error, "Could not upload the file."), "error");
          return;
        }
        const { error: insertError } = await supabase.from("workspace_files").insert({
          workspace_id: workspaceId,
          uploaded_by: userId,
          file_url: null,
          storage_path: path,
          original_name: file.name,
          mime_type: file.mimeType || null,
          file_ext: fileExt(file.name),
          file_size: file.size || bytes,
          file_category: fileCategory(file.name, file.mimeType),
        });
        if (insertError) {
          logDev("WORKSPACE FILE ROW ERROR:", insertError);
          notify(friendlyError(insertError, "Could not save the file."), "error");
          await supabase.storage.from(WORKSPACE_FILES_BUCKET).remove([path]);
          return;
        }
        saved += 1;
      }
    } finally {
      const { data } = await supabase.from("workspace_files").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false });
      setFiles(await withSignedUrls((data || []) as WorkspaceFile[]));
      setBusy(null);
      if (saved > 0) notify(saved === 1 ? "File uploaded." : `${saved} files uploaded.`, "success");
    }
  };

  const addMember = async () => {
    if (!workspace) return;
    if (!shared) {
      notify("Convert this personal workspace to shared first.", "info");
      return;
    }
    if (candidates.length === 0) {
      notify("Everyone you are connected with is already in this workspace, or you have no connections yet.", "info");
      return;
    }
    const choice = await chooseAction({
      title: "Add a collaborator",
      message: "Connected researchers you can add.",
      options: candidates.map((person) => ({ label: displayName(person), value: person.id, hint: person.department || person.email || undefined })),
    });
    if (!choice) return;
    const person = candidates.find((item) => item.id === choice);
    const ok = await confirmAction({
      title: "Add collaborator?",
      message: `Add ${person?.full_name || person?.email || "this collaborator"} to this workspace?`,
      confirmLabel: "Add",
    });
    if (!ok) return;
    setBusy("member");
    const { error } = await supabase.rpc("add_workspace_member", { p_workspace_id: workspaceId, p_user_id: choice });
    setBusy(null);
    if (error) {
      logDev("ADD MEMBER ERROR:", error);
      notify(friendlyError(error, "Could not add the member."), "error");
      return;
    }
    await loadTeamNow();
  };

  const removeMember = async (member: WorkspaceMember) => {
    if (member.role === "owner") {
      notify("Workspace owner cannot be removed.", "error");
      return;
    }
    const ok = await confirmAction({
      title: "Remove member?",
      message: `Remove ${member.profile?.full_name || member.profile?.email || "this member"} from this workspace?`,
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    const { error } = await supabase.rpc("remove_workspace_member", { p_member_id: member.id });
    if (error) {
      logDev("REMOVE MEMBER ERROR:", error);
      notify(friendlyError(error, "Could not remove the member."), "error");
      return;
    }
    await loadTeamNow();
  };

  const createMeeting = async () => {
    if (busy) return;
    if (!meetingTitle.trim()) {
      notify("Add a meeting title.", "info");
      return;
    }
    setBusy("meeting");
    const room = roomName();
    const { data, error } = await supabase
      .from("workspace_meetings")
      .insert({
        workspace_id: workspaceId,
        created_by: userId,
        title: meetingTitle.trim(),
        provider: "jitsi",
        room_name: room,
        meeting_url: `https://meet.jit.si/${room}`,
        starts_at: meetingStart ? new Date(meetingStart).toISOString() : null,
      })
      .select("*")
      .single();
    setBusy(null);
    if (error || !data) {
      logDev("CREATE MEETING ERROR:", error);
      notify(friendlyError(error, "Could not create the meeting."), "error");
      return;
    }
    setMeetingTitle("");
    setMeetingStart("");
    setMeetings((current) => [data as WorkspaceMeeting, ...current]);
    notify("Meeting room created. Tap Join to open it.", "success");
  };

  const joinMeeting = async (meeting: WorkspaceMeeting) => {
    if (!/^https:\/\/meet\.jit\.si\//.test(meeting.meeting_url)) {
      notify("This meeting link is not a Jitsi link.", "error");
      return;
    }
    try {
      await Linking.openURL(meeting.meeting_url);
    } catch (error) {
      logDev("JOIN MEETING ERROR:", error);
      notify("The meeting could not be opened.", "error");
    }
  };

  const postUpdate = async () => {
    if (busy) return;
    if (!updateText.trim()) {
      notify("Write an update first.", "info");
      return;
    }
    setBusy("update");
    const { data, error } = await supabase
      .from("workspace_updates")
      .insert({ workspace_id: workspaceId, author_id: userId, update_type: "note", body: updateText.trim() })
      .select("*")
      .single();
    setBusy(null);
    if (error || !data) {
      logDev("POST UPDATE ERROR:", error);
      notify(friendlyError(error, "Could not post the update."), "error");
      return;
    }
    setUpdateText("");
    setUpdates((current) => [data as WorkspaceUpdate, ...current]);
  };

  const chooseAssignee = async () => {
    const choice = await chooseAction({
      title: "Assign to",
      options: [
        { label: "Not assigned", value: "none", selected: !taskAssignedTo },
        ...members.map((member) => ({ label: displayName(member.profile, "Member"), value: member.user_id, selected: member.user_id === taskAssignedTo })),
      ],
    });
    if (choice === "none") setTaskAssignedTo("");
    else if (choice) setTaskAssignedTo(choice);
  };

  // ── Screens ────────────────────────────────────────────────────────────────

  if (!workspaceId || missing) {
    return (
      <Screen>
        <Header title="Workspace" onBack={() => goBack("/workspace")} />
        <EmptyState
          icon={FolderKanban}
          title="This workspace is not available"
          text="You are not a member of it, or it was deleted."
          actionLabel="All workspaces"
          onAction={() => router.replace("/workspace")}
        />
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen>
        <Header title="Workspace" onBack={() => goBack("/workspace")} />
        <LoadingView />
      </Screen>
    );
  }

  if (!workspace) {
    return (
      <Screen>
        <Header title="Workspace" onBack={() => goBack("/workspace")} />
        <ErrorView text="Could not load this workspace." onRetry={() => void loadAll()} />
      </Screen>
    );
  }

  const section = (children: React.ReactNode, style?: object) => <View style={[styles.section, style]}>{children}</View>;

  const overview = (
    <>
      {section(
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Tag label={shared ? "Shared" : "Personal"} tone={shared ? "green" : "blue"} />
            {workspace.research_area ? <Tag label={workspace.research_area} tone="neutral" /> : null}
            {workspace.due_date ? <Tag label={`Due ${formatDate(workspace.due_date, { withYear: true })}`} tone="amber" /> : null}
          </View>
          <T size={15} leading={1.5} color={workspace.description ? colors.text : colors.muted} style={{ marginTop: 10 }}>
            {workspace.description || "No description yet."}
          </T>
          {isOwner && !shared ? (
            <View style={{ marginTop: 14, gap: 8 }}>
              <T size={13.5} color={colors.muted} leading={1.4}>
                This is a personal workspace. Make it shared to add collaborators and get a group chat.
              </T>
              <Button label="Make shared" variant="outline" icon={Users} onPress={() => void makeShared()} style={{ alignSelf: "flex-start" }} />
            </View>
          ) : null}
          {shared ? (
            <Button label="Open group chat" variant="soft" icon={MessageCircle} onPress={() => void openGroupChat()} style={{ alignSelf: "flex-start", marginTop: 14 }} />
          ) : null}
        </>,
      )}
      {section(
        <>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <T weight="bold" size={17}>
              Progress
            </T>
            <T weight="bold" size={20} color={colors.primary}>
              {progress}%
            </T>
          </View>
          <ProgressBar value={progress} color={colors.primary} />
          <T size={13.5} color={colors.muted}>
            {completed} of {tasks.length} tasks completed
          </T>
          <View style={styles.grid}>
            {[
              { label: "To Do", value: counts.todo },
              { label: "In Progress", value: counts.in_progress },
              { label: "Review", value: counts.review },
              { label: "Completed", value: counts.completed },
            ].map((item) => (
              <Pressable key={item.label} onPress={() => setTab("tasks")} accessibilityRole="button" style={styles.cell}>
                <T weight="bold" size={22}>
                  {item.value}
                </T>
                <T size={12.5} color={colors.muted}>
                  {item.label}
                </T>
              </Pressable>
            ))}
          </View>
        </>,
        { gap: 10 },
      )}
      {section(
        <View style={styles.grid}>
          {[
            { label: "Members", value: members.length, tab: "members" as const },
            { label: "Milestones", value: milestones.length, tab: "milestones" as const },
            { label: "Meetings", value: meetings.length, tab: "meetings" as const },
            { label: "Files", value: files.length, tab: "files" as const },
          ].map((item) => (
            <Pressable key={item.label} onPress={() => setTab(item.tab)} accessibilityRole="button" style={styles.cell}>
              <T weight="bold" size={22} color={colors.primary}>
                {item.value}
              </T>
              <T size={12.5} color={colors.muted}>
                {item.label}
              </T>
            </Pressable>
          ))}
        </View>,
      )}
    </>
  );

  const taskList = (
    <>
      {section(
        <>
          <T weight="bold" size={17}>
            New task
          </T>
          <TextField value={taskTitle} onChangeText={setTaskTitle} placeholder="Task title" />
          <TextField value={taskDescription} onChangeText={setTaskDescription} placeholder="Description (optional)" multiline />
          <T weight="semibold" size={14}>
            Priority
          </T>
          <ChipRow>
            {PRIORITIES.map((priority) => (
              <Chip key={priority.value} label={priority.label} selected={taskPriority === priority.value} onPress={() => setTaskPriority(priority.value)} />
            ))}
          </ChipRow>
          <DateField label="Due date" value={taskDueDate} onChange={setTaskDueDate} />
          {members.length > 1 || shared ? (
            <SelectField label="Assign to" value={taskAssignedTo ? nameOf(taskAssignedTo) : "Not assigned"} onPress={() => void chooseAssignee()} />
          ) : null}
          <Button label={busy === "task" ? "Adding…" : "Add task"} loading={busy === "task"} onPress={() => void addTask()} />
        </>,
        { gap: 12 },
      )}
      {tasks.length === 0 ? (
        section(<EmptyState icon={CircleCheck} title="No tasks yet" text="Break the project into tasks and track them from To Do to Completed." />)
      ) : (
        <View style={{ backgroundColor: colors.sheet }}>
          {TASK_STATUSES.map((status) => {
            const group = tasks.filter((task) => (TASK_STATUSES.some((item) => item.value === task.status) ? task.status : "todo") === status.value);
            if (group.length === 0) return null;
            return (
              <View key={status.value}>
                <T weight="bold" size={12} color={colors.muted} uppercase tracking={1} style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
                  {status.label} ({group.length})
                </T>
                {group.map((task, index) => (
                  <View key={task.id}>
                    {index > 0 ? <RowLine inset={52} /> : null}
                    <Pressable onPress={() => void changeTaskStatus(task)} accessibilityRole="button" accessibilityHint="Change the status" style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.fill }]}>
                      <View style={[styles.check, task.status === "completed" && { backgroundColor: colors.success, borderColor: colors.success }]}>
                        {task.status === "completed" ? <CircleCheck size={16} color={colors.white} /> : null}
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                        <T weight="semibold" size={15.5} color={task.status === "completed" ? colors.muted : colors.text} style={task.status === "completed" ? { textDecorationLine: "line-through" } : null}>
                          {task.title}
                        </T>
                        {task.description ? (
                          <T size={14} color={colors.muted} numberOfLines={3}>
                            {task.description}
                          </T>
                        ) : null}
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                          <Tag label={statusLabel(task.status)} tone={statusTone(task.status)} />
                          <Tag label={capitalize(task.priority)} tone={priorityTone(task.priority)} />
                          {task.due_date ? <Tag label={`Due ${formatDate(task.due_date, { withYear: true })}`} tone="neutral" /> : null}
                          {task.assigned_to ? <Tag label={nameOf(task.assigned_to)} tone="blue" /> : null}
                        </View>
                      </View>
                    </Pressable>
                  </View>
                ))}
              </View>
            );
          })}
          <View style={{ height: 8 }} />
        </View>
      )}
    </>
  );

  const milestoneList = (
    <>
      {section(
        <>
          <T weight="bold" size={17}>
            New milestone
          </T>
          <TextField value={milestoneTitle} onChangeText={setMilestoneTitle} placeholder="Milestone title" />
          <TextField value={milestoneDescription} onChangeText={setMilestoneDescription} placeholder="What does completing this milestone mean?" multiline />
          <DateField label="Due date" value={milestoneDueDate} onChange={setMilestoneDueDate} />
          <Button label={busy === "milestone" ? "Adding…" : "Add milestone"} loading={busy === "milestone"} onPress={() => void addMilestone()} />
        </>,
        { gap: 12 },
      )}
      {milestones.length === 0
        ? section(<EmptyState icon={Flag} title="No milestones yet" text="Mark the big steps: data collected, first draft, submission." />)
        : (
          <View style={{ backgroundColor: colors.sheet }}>
            {milestones.map((milestone, index) => (
              <View key={milestone.id}>
                {index > 0 ? <RowLine inset={52} /> : null}
                <Pressable onPress={() => void changeMilestoneStatus(milestone)} accessibilityRole="button" accessibilityHint="Change the status" style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.fill }]}>
                  <Flag size={20} color={milestone.status === "completed" ? colors.success : milestone.status === "in_progress" ? colors.primary : colors.muted} />
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <T weight="semibold" size={15.5}>
                      {milestone.title}
                    </T>
                    {milestone.description ? (
                      <T size={14} color={colors.muted} numberOfLines={3}>
                        {milestone.description}
                      </T>
                    ) : null}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                      <Tag label={statusLabel(milestone.status)} tone={statusTone(milestone.status)} />
                      {milestone.due_date ? <Tag label={`Due ${formatDate(milestone.due_date, { withYear: true })}`} tone="neutral" /> : null}
                    </View>
                  </View>
                </Pressable>
              </View>
            ))}
          </View>
        )}
    </>
  );

  const fileList = (
    <>
      {section(
        <>
          <Button label={busy === "files" ? "Uploading…" : "Upload files"} icon={Upload} loading={busy === "files"} onPress={() => void uploadFiles()} />
          <T size={13} color={colors.muted} leading={1.4}>
            Papers, datasets, code and pictures, up to 50 MB each. Only the workspace members can open them.
          </T>
        </>,
        { gap: 10 },
      )}
      {files.length === 0
        ? section(<EmptyState icon={Paperclip} title="No files yet" text="Upload the papers, datasets and code of this project." />)
        : (
          <View style={{ backgroundColor: colors.sheet }}>
            {files.map((file, index) => (
              <View key={file.id}>
                {index > 0 ? <RowLine inset={52} /> : null}
                <Pressable
                  onPress={() => void openRemoteFile(file.file_url || "", file.original_name, file.mime_type)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.fill }]}
                >
                  <FileText size={22} color={colors.primary} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T weight="semibold" size={15} numberOfLines={2}>
                      {file.original_name}
                    </T>
                    <T size={13} color={colors.muted} numberOfLines={1}>
                      {[capitalize(file.file_category.replace(/_/g, " ")), formatFileSize(file.file_size), nameOf(file.uploaded_by), formatPostTime(file.created_at)].filter(Boolean).join(" · ")}
                    </T>
                  </View>
                </Pressable>
              </View>
            ))}
          </View>
        )}
    </>
  );

  const memberList = (
    <>
      {isOwner ? (
        section(
          <>
            {shared ? (
              <Button label={busy === "member" ? "Adding…" : "Add collaborator"} icon={Users} loading={busy === "member"} onPress={() => void addMember()} />
            ) : (
              <>
                <T size={14} color={colors.muted} leading={1.45}>
                  Convert this personal workspace to shared first, then add the researchers you are connected with.
                </T>
                <Button label="Make shared" variant="outline" onPress={() => void makeShared()} />
              </>
            )}
          </>,
          { gap: 10 },
        )
      ) : null}
      <View style={{ backgroundColor: colors.sheet }}>
        {members.map((member, index) => {
          const name = displayName(member.profile, "Member");
          return (
            <View key={member.id}>
              {index > 0 ? <RowLine inset={76} /> : null}
              <Pressable
                onPress={() => router.push(member.user_id === userId ? "/profile" : `/researchers/${member.user_id}`)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.item, { alignItems: "center" }, pressed && { backgroundColor: colors.fill }]}
              >
                <Avatar name={name} uri={member.profile?.profile_pic_url} size={46} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T weight="semibold" size={15.5} numberOfLines={1}>
                    {name}
                    {member.user_id === userId ? " (you)" : ""}
                  </T>
                  <T size={13.5} color={colors.muted} numberOfLines={1}>
                    {capitalize(member.role)}
                    {member.profile?.department ? ` · ${member.profile.department}` : ""}
                  </T>
                </View>
                {isOwner && member.role !== "owner" ? (
                  <IconButton icon={Trash2} label={`Remove ${name}`} color={colors.danger} onPress={() => void removeMember(member)} />
                ) : null}
              </Pressable>
            </View>
          );
        })}
      </View>
    </>
  );

  const meetingList = (
    <>
      {section(
        <>
          <T weight="bold" size={17}>
            New meeting
          </T>
          <T size={13.5} color={colors.muted} leading={1.4}>
            Creates a Jitsi room link. Anyone in the workspace can join it; Join opens the Jitsi app or the browser.
          </T>
          <TextField value={meetingTitle} onChangeText={setMeetingTitle} placeholder="Meeting title" />
          <DateField label="Start time (optional — leave blank for instant)" value={meetingStart} onChange={setMeetingStart} mode="datetime" placeholder="Now" />
          <Button label={busy === "meeting" ? "Creating…" : "Create meeting"} icon={Video} loading={busy === "meeting"} onPress={() => void createMeeting()} />
        </>,
        { gap: 12 },
      )}
      {meetings.length === 0
        ? section(<EmptyState icon={Video} title="No meetings yet" text="Create a Jitsi video room. Anyone in the workspace can join from AcademicOrbit." />)
        : (
          <View style={{ backgroundColor: colors.sheet }}>
            {meetings.map((meeting, index) => (
              <View key={meeting.id}>
                {index > 0 ? <RowLine inset={16} /> : null}
                <View style={[styles.item, { flexDirection: "column", alignItems: "stretch", gap: 8 }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <Video size={20} color={colors.primary} />
                    <T weight="semibold" size={15.5} style={{ flex: 1 }} numberOfLines={2}>
                      {meeting.title}
                    </T>
                  </View>
                  <T size={13.5} color={colors.muted}>
                    {meeting.starts_at ? `Starts ${formatDateTime(meeting.starts_at)}` : `Created ${formatPostTime(meeting.created_at)}`} · {nameOf(meeting.created_by)}
                  </T>
                  <T size={12.5} color={colors.faint} numberOfLines={1}>
                    {meeting.meeting_url}
                  </T>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <Button label="Join" size="sm" icon={Video} onPress={() => void joinMeeting(meeting)} />
                    <Button
                      label="Copy link"
                      size="sm"
                      variant="outline"
                      icon={Copy}
                      onPress={() => {
                        void Clipboard.setStringAsync(meeting.meeting_url).then(() => notify("Meeting link copied.", "success"));
                      }}
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}
    </>
  );

  const recordingList = (
    <>
      {section(
        <T size={13.5} color={colors.muted} leading={1.45}>
          Recording is done on a computer: the video file downloads to the recorder&apos;s computer, and AcademicOrbit stores only its details — file name,
          duration and who recorded it.
        </T>,
      )}
      {recordings.length === 0
        ? section(<EmptyState icon={Video} title="No recordings yet" text="Join a meeting on a computer, start local recording, stop recording. The details will appear here." />)
        : (
          <View style={{ backgroundColor: colors.sheet }}>
            {recordings.map((recording, index) => (
              <View key={recording.id}>
                {index > 0 ? <RowLine inset={52} /> : null}
                <View style={styles.item}>
                  <Lock size={18} color={colors.muted} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T weight="semibold" size={15}>
                      {recording.title}
                    </T>
                    <T size={13} color={colors.muted} numberOfLines={2}>
                      {recording.file_name}
                      {recording.duration_seconds ? ` · ${formatDuration(recording.duration_seconds)}` : ""} · {nameOf(recording.recorded_by)} · {formatPostTime(recording.created_at)}
                    </T>
                    <Tag label="Local file only" tone="neutral" />
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}
    </>
  );

  const updateList = (
    <>
      {section(
        <>
          <TextField value={updateText} onChangeText={setUpdateText} placeholder="What's the latest update on this project?" multiline />
          <Button label={busy === "update" ? "Posting…" : "Post update"} loading={busy === "update"} onPress={() => void postUpdate()} />
        </>,
        { gap: 10 },
      )}
      {updates.length === 0
        ? section(<EmptyState icon={Calendar} title="No updates yet" text="Post progress notes, meeting decisions, research findings, or next-step plans." />)
        : (
          <View style={{ backgroundColor: colors.sheet }}>
            {updates.map((update, index) => {
              const name = nameOf(update.author_id);
              return (
                <View key={update.id}>
                  {index > 0 ? <RowLine inset={64} /> : null}
                  <View style={styles.item}>
                    <Avatar name={name} uri={people[update.author_id]?.profile_pic_url} size={36} />
                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <T size={13.5} color={colors.muted}>
                        <T weight="semibold" size={14}>
                          {name}
                        </T>{" "}
                        · {formatPostTime(update.created_at)}
                      </T>
                      <T size={15} leading={1.45} selectable>
                        {update.body}
                      </T>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
    </>
  );

  const body: Record<Tab, React.ReactNode> = {
    overview,
    tasks: taskList,
    milestones: milestoneList,
    files: fileList,
    members: memberList,
    meetings: meetingList,
    recordings: recordingList,
    updates: updateList,
  };

  return (
    <Screen>
      <Header
        title={workspace.title}
        subtitle={`${shared ? "Shared" : "Personal"} workspace${workspace.research_area ? ` · ${workspace.research_area}` : ""}`}
        onBack={() => goBack("/workspace")}
        right={<IconButton icon={Ellipsis} label="Workspace options" onPress={() => void openMenu()} />}
        border={false}
      />
      <UnderlineTabs tabs={TABS} value={tab} onChange={setTab} scrollable />
      {failed ? <ErrorView text="Some parts of this workspace could not be loaded." onRetry={() => void refresh()} /> : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingTop: 8, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} tintColor={colors.primary} />}
        style={{ backgroundColor: colors.paper }}
      >
        {body[tab]}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
  cell: { width: "25%", alignItems: "center", paddingVertical: 8 },
  item: { flexDirection: "row", alignItems: "flex-start", gap: 14, paddingHorizontal: 16, paddingVertical: 13 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.lineStrong, alignItems: "center", justifyContent: "center", marginTop: 1 },
});
