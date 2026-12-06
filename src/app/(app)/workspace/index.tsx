import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";

import { Button, Chip, ChipRow, TextField } from "@/components/ui/Controls";
import { DateField } from "@/components/ui/DateField";
import { Calendar, FolderKanban, Lock, Plus, Users, X } from "@/components/ui/icons";
import { EmptyState, Header, LoadingView, RowLine, Screen } from "@/components/ui/Screen";
import { IconButton } from "@/components/ui/Controls";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { friendlyError, notify } from "@/lib/feedback";
import { formatDate } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";
import type { Workspace, WorkspaceType } from "@/lib/workspace";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Workspaces (the website's /workspace, left column): your
 * personal and shared research workspaces, and a new one (create_workspace).
 */

export default function WorkspacesScreen() {
  const router = useRouter();
  const { userId } = useSession();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [type, setType] = useState<WorkspaceType>("personal");
  const [title, setTitle] = useState("");
  const [area, setArea] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("workspaces").select("*").order("created_at", { ascending: false });
    if (error) {
      logDev("LOAD WORKSPACES ERROR:", error);
      notify(friendlyError(error, "Could not load your workspaces."), "error");
      return;
    }
    setWorkspaces((data || []) as Workspace[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const create = async () => {
    if (creating) return;
    if (!title.trim()) {
      notify("Add a workspace title.", "info");
      return;
    }
    setCreating(true);
    const { data, error } = await supabase.rpc("create_workspace", {
      p_title: title.trim(),
      p_description: description.trim() || null,
      p_research_area: area.trim() || null,
      p_due_date: dueDate || null,
      p_workspace_type: type,
    });
    setCreating(false);
    if (error || !data) {
      logDev("CREATE WORKSPACE ERROR:", error);
      notify(friendlyError(error, "Could not create workspace."), "error");
      return;
    }
    setTitle("");
    setArea("");
    setDescription("");
    setDueDate("");
    setType("personal");
    setFormOpen(false);
    notify("Workspace created.", "success");
    router.push(`/workspace/${String(data)}`);
  };

  const form = formOpen ? (
    <View style={styles.form}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <T weight="bold" size={18} style={{ flex: 1 }}>
          New workspace
        </T>
        <IconButton icon={X} label="Close" onPress={() => setFormOpen(false)} />
      </View>
      <ChipRow>
        <Chip label="Personal" selected={type === "personal"} onPress={() => setType("personal")} />
        <Chip label="Shared" selected={type === "shared"} onPress={() => setType("shared")} />
      </ChipRow>
      <T size={13.5} color={colors.muted} leading={1.4}>
        {type === "personal"
          ? "Only you can see a personal workspace. You can make it shared later."
          : "Add connected researchers; the team gets a group chat in Messages."}
      </T>
      <TextField label="Title" value={title} onChangeText={setTitle} placeholder="Project title" />
      <TextField label="Research area" value={area} onChangeText={setArea} placeholder="Research area (AI, IoT, NLP…)" />
      <TextField label="Description" value={description} onChangeText={setDescription} placeholder="Short description…" multiline />
      <DateField label="Due date (optional)" value={dueDate} onChange={setDueDate} />
      <Button label={creating ? "Creating…" : "Create workspace"} loading={creating} onPress={() => void create()} />
    </View>
  ) : (
    <Pressable onPress={() => setFormOpen(true)} accessibilityRole="button" style={({ pressed }) => [styles.newRow, pressed && { backgroundColor: colors.fill }]}>
      <View style={styles.plus}>
        <Plus size={22} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <T weight="semibold" size={16}>
          New workspace
        </T>
        <T size={13.5} color={colors.muted}>
          Tasks, files and meetings with your team
        </T>
      </View>
    </Pressable>
  );

  return (
    <Screen>
      <Header title="Workspaces" subtitle="Tasks, files and meetings with your team" />
      {loading ? (
        <LoadingView />
      ) : (
        <FlatList
          data={workspaces}
          keyExtractor={(workspace) => workspace.id}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={<View style={{ marginBottom: 8 }}>{form}</View>}
          renderItem={({ item }) => {
            const shared = item.workspace_type === "shared";
            return (
              <Pressable onPress={() => router.push(`/workspace/${item.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fill }]}>
                <View style={[styles.icon, { backgroundColor: shared ? colors.successSoft : colors.primarySoft }]}>
                  {shared ? <Users size={22} color={colors.success} /> : <Lock size={20} color={colors.primary} />}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T weight="semibold" size={16} numberOfLines={1}>
                    {item.title}
                  </T>
                  <T size={13.5} color={colors.muted} numberOfLines={1}>
                    {shared ? "Shared" : "Personal"}
                    {item.research_area ? ` · ${item.research_area}` : ""}
                    {item.owner_id === userId ? "" : " · Member"}
                  </T>
                  {item.due_date ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Calendar size={13} color={colors.faint} />
                      <T size={12.5} color={colors.faint}>
                        Due {formatDate(item.due_date, { withYear: true })}
                      </T>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <RowLine inset={80} />}
          ListEmptyComponent={
            <View style={{ backgroundColor: colors.sheet }}>
              <EmptyState icon={FolderKanban} title="No workspaces yet" text="Create a workspace for a paper, thesis or project. Shared workspaces from your team appear here too." />
            </View>
          }
          ListFooterComponent={<View style={{ height: 32 }} />}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} colors={[colors.primary]} tintColor={colors.primary} />}
          style={{ backgroundColor: colors.paper }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
  newRow: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 14 },
  plus: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 13 },
  icon: { width: 50, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
