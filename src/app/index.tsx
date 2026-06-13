import type { Session } from "@supabase/supabase-js";
import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../../lib/supabase";
import { AuthScreen } from "../components/AuthScreen";
import { CreatePostCard } from "../components/CreatePostCard";
import { PostCard } from "../components/PostCard";
import { DEFAULT_POST_TYPE, type PostType } from "../constants/postTypes";
import { createResearchPost, fetchResearchFeed } from "../services/feedService";
import type { AuthMode, FeedPost } from "../types/researchgram";

export default function ResearchGramMobile() {
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedLoading, setFeedLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [posting, setPosting] = useState(false);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [postType, setPostType] = useState<PostType>(DEFAULT_POST_TYPE);
  const [selectedFiles, setSelectedFiles] = useState<
    DocumentPicker.DocumentPickerAsset[]
  >([]);

  const currentUserName = useMemo(() => {
    const userEmail = session?.user?.email;
    if (!userEmail) return "Researcher";
    return userEmail.split("@")[0];
  }, [session]);

  const loadFeed = useCallback(async () => {
    try {
      setFeedLoading(true);
      const feed = await fetchResearchFeed();
      setPosts(feed);
    } catch (error: any) {
      Alert.alert("Feed error", error?.message ?? "Could not load feed.");
    } finally {
      setFeedLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      const { data } = await supabase.auth.getSession();

      if (!mounted) return;

      setSession(data.session);
      setLoading(false);

      if (data.session) {
        await loadFeed();
      }
    }

    loadSession();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      async (_event, newSession) => {
        setSession(newSession);

        if (newSession) {
          await loadFeed();
        } else {
          setPosts([]);
        }
      },
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [loadFeed]);

  async function login() {
    if (!email.trim() || !password.trim()) {
      Alert.alert(
        "Missing information",
        "Please enter your email and password.",
      );
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (error) {
      Alert.alert("Login failed", error.message);
    }
  }

  async function signup() {
    if (!email.trim() || !password.trim()) {
      Alert.alert(
        "Missing information",
        "Please enter your email and password.",
      );
      return;
    }

    if (password.length < 6) {
      Alert.alert("Weak password", "Password should be at least 6 characters.");
      return;
    }

    setLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });

    if (error) {
      setLoading(false);
      Alert.alert("Signup failed", error.message);
      return;
    }

    if (data.user) {
      const { error: profileError } = await supabase.from("profiles").upsert({
        id: data.user.id,
        email: data.user.email ?? email.trim(),
        full_name: "",
        department: "",
        skills: "",
        interests: "",
        bio: "",
      });

      if (profileError) {
        setLoading(false);
        Alert.alert(
          "Account created, profile issue",
          "Your account was created, but profile row could not be created: " +
            profileError.message,
        );
        return;
      }
    }

    setLoading(false);
    Alert.alert("Welcome to ResearchGram", "Your mobile account is ready.");
  }

  async function logout() {
    await supabase.auth.signOut();
  }

  async function refreshFeed() {
    setRefreshing(true);
    await loadFeed();
    setRefreshing(false);
  }

  async function pickFiles() {
    const result = await DocumentPicker.getDocumentAsync({
      multiple: true,
      copyToCacheDirectory: true,
      type: "*/*",
    });

    if (result.canceled) return;

    setSelectedFiles(result.assets);
  }

  function removeSelectedFile(index: number) {
    setSelectedFiles((prev) =>
      prev.filter((_file, fileIndex) => fileIndex !== index),
    );
  }

  async function handleCreatePost() {
    if (!session?.user) {
      Alert.alert("Login required", "Please login before posting.");
      return;
    }

    if (!title.trim() && !content.trim() && selectedFiles.length === 0) {
      Alert.alert("Empty post", "Add a title, text, or at least one file.");
      return;
    }

    setPosting(true);

    try {
      await createResearchPost({
        userId: session.user.id,
        title,
        content,
        postType,
        selectedFiles,
      });

      setTitle("");
      setContent("");
      setPostType(DEFAULT_POST_TYPE);
      setSelectedFiles([]);

      await loadFeed();

      Alert.alert("Published", "Your research post is now live.");
    } catch (error: any) {
      console.log("Create post error:", error);
      Alert.alert("Post problem", error?.message ?? "Something went wrong.");
    } finally {
      setPosting(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={styles.loadingText}>Loading ResearchGram mobile...</Text>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <AuthScreen
        authMode={authMode}
        email={email}
        password={password}
        loading={loading}
        onChangeAuthMode={setAuthMode}
        onChangeEmail={setEmail}
        onChangePassword={setPassword}
        onLogin={login}
        onSignup={signup}
      />
    );
  }

  return (
    <SafeAreaView style={styles.appScreen}>
      <StatusBar barStyle="light-content" />

      <View style={styles.topBar}>
        <View>
          <Text style={styles.topGreeting}>Welcome, {currentUserName}</Text>
          <Text style={styles.topTitle}>Research Feed</Text>
        </View>

        <Pressable style={styles.logoutButton} onPress={logout}>
          <Text style={styles.logoutButtonText}>Logout</Text>
        </Pressable>
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <PostCard post={item} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refreshFeed} />
        }
        ListHeaderComponent={
          <CreatePostCard
            title={title}
            content={content}
            postType={postType}
            selectedFiles={selectedFiles}
            posting={posting}
            onChangeTitle={setTitle}
            onChangeContent={setContent}
            onChangePostType={setPostType}
            onPickFiles={pickFiles}
            onRemoveSelectedFile={removeSelectedFile}
            onCreatePost={handleCreatePost}
          />
        }
        ListEmptyComponent={
          feedLoading ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator color="#2563eb" />
              <Text style={styles.emptyText}>Loading feed...</Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No posts yet</Text>
              <Text style={styles.emptyText}>
                Create the first ResearchGram mobile post.
              </Text>
            </View>
          )
        }
        contentContainerStyle={styles.feedContainer}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 12,
    color: "#475569",
    fontWeight: "600",
  },
  appScreen: {
    flex: 1,
    backgroundColor: "#e2e8f0",
  },
  topBar: {
    backgroundColor: "#0f172a",
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topGreeting: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "600",
  },
  topTitle: {
    color: "white",
    fontSize: 25,
    fontWeight: "900",
    marginTop: 2,
  },
  logoutButton: {
    backgroundColor: "#1e293b",
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 13,
  },
  logoutButtonText: {
    color: "white",
    fontWeight: "800",
  },
  feedContainer: {
    padding: 14,
    paddingBottom: 34,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 35,
  },
  emptyTitle: {
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    textAlign: "center",
  },
});
