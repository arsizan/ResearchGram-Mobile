import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import TopBar from "@/components/TopBar";
import { Avatar } from "@/components/ui/Avatar";
import { CountBadge } from "@/components/ui/Controls";
import { NavRow, SectionTitle, Screen } from "@/components/ui/Screen";
import {
  Compass,
  FolderKanban,
  GraduationCap,
  Handshake,
  Lock,
  LogOut,
  MessageSquare,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { confirmAction } from "@/lib/feedback";
import { openWebPage } from "@/lib/files";
import { displayName } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { useCounts } from "@/providers/CountsProvider";
import { useSession } from "@/providers/SessionProvider";

/*
 * 6 Dec 2026: Menu, like the LinkedIn and Facebook apps: your profile and
 * every page that is not in the bottom bar (the website's page menu),
 * help and legal pages, and Log out.
 */

export default function MenuScreen() {
  const router = useRouter();
  const { profile, email, signOut } = useSession();
  const { pendingRequests, unreadMessages } = useCounts();
  const [isAdmin, setIsAdmin] = useState(false);
  const name = displayName(profile ?? { email }, "You");

  useEffect(() => {
    let cancelled = false;
    void supabase.rpc("is_admin").then(({ data }) => {
      if (!cancelled) setIsAdmin(data === true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const logOut = async () => {
    const ok = await confirmAction({ title: "Log out?", message: "You will need to log in again on this phone.", confirmLabel: "Log out" });
    if (ok) await signOut();
  };

  const badge = (count: number) => (count > 0 ? <CountBadge count={count} style={{ borderWidth: 0 }} /> : undefined);

  return (
    <Screen>
      <TopBar title="Menu" />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        {/* You */}
        <Pressable
          onPress={() => router.push("/profile")}
          accessibilityRole="button"
          accessibilityLabel="View your profile"
          style={({ pressed }) => [styles.me, pressed && { backgroundColor: colors.fill }]}
        >
          <Avatar name={name} uri={profile?.profile_pic_url} size={60} ring />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="bold" size={19} numberOfLines={1}>
              {name}
            </T>
            {profile?.department ? (
              <T size={14} color={colors.muted} numberOfLines={1}>
                {profile.department}
              </T>
            ) : null}
            <T weight="semibold" size={14.5} color={colors.primary} style={{ marginTop: 2 }}>
              View your profile
            </T>
          </View>
        </Pressable>

        <SectionTitle>Pages</SectionTitle>
        <View>
          <NavRow icon={Compass} title="Discover" text="Search published research" onPress={() => router.push("/discover")} />
          <NavRow icon={Users} title="Researchers" text="Find people by field or skill" onPress={() => router.push("/researchers")} />
          <NavRow
            icon={Handshake}
            title="Requests"
            text="Collaboration, connection and paper requests"
            onPress={() => router.push("/requests")}
            badge={badge(pendingRequests)}
          />
          <NavRow icon={MessageSquare} title="Messages" text="Chats and group chats" onPress={() => router.push("/messages")} badge={badge(unreadMessages)} />
          <NavRow icon={Search} title="Search" text="Researchers, papers and topics" onPress={() => router.push("/search")} last />
        </View>

        <SectionTitle>Your space</SectionTitle>
        <View>
          <NavRow icon={FolderKanban} title="Workspaces" text="Tasks, files and meetings with your team" onPress={() => router.push("/workspace")} />
          <NavRow icon={GraduationCap} title="Mentorship" text="Faculty and alumni mentors" onPress={() => router.push("/mentorship")} />
          <NavRow icon={Target} title="Find collaborators" text="Members whose skills match your posts" onPress={() => router.push("/recommendations")} />
          <NavRow icon={Sparkles} title="Research assistant" text="Ask about research, papers and AcademicOrbit" onPress={() => router.push("/assistant")} />
          <NavRow icon={Settings} title="Settings" text="Public page, password and your data" onPress={() => router.push("/settings")} last={!isAdmin} />
          {isAdmin ? (
            <NavRow icon={ShieldCheck} title="Admin console" text="Reported posts, error reports and the audit log." onPress={() => router.push("/admin")} last />
          ) : null}
        </View>

        <SectionTitle>Help and legal</SectionTitle>
        <View>
          <NavRow icon={Lock} title="Privacy Policy" text="What we store about you and why." onPress={() => void openWebPage(`${SITE_URL}/privacy`)} />
          <NavRow icon={ScrollText} title="Terms of Service" text="The rules for using AcademicOrbit." onPress={() => void openWebPage(`${SITE_URL}/terms`)} last />
        </View>

        <View style={{ marginTop: 24 }}>
          <NavRow icon={LogOut} title="Log out" text="Sign out of AcademicOrbit on this device." onPress={() => void logOut()} tone="danger" right={<View />} last />
        </View>

        <T size={13} color={colors.faint} align="center" style={{ marginTop: 20 }}>
          AcademicOrbit {Constants.expoConfig?.version ?? ""}
        </T>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  me: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
});
