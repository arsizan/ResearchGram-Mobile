import { useCallback, useEffect, useRef, useState } from "react";

import type { ViewerImage } from "@/components/ImageViewer";
import { hydratePosts, type PostRow, withoutHiddenPosts } from "@/lib/posts/loadPosts";
import type { Post } from "@/lib/posts/types";
import { usePostActions } from "@/lib/posts/usePostActions";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: a list of posts (Feed, a topic, a profile): loading, pull to
 * refresh, "load more", quick changes on screen and the post actions. The
 * rows come from `fetchRows`; files, comments, co-authors and counts are
 * added by hydratePosts (the website's lib/posts/loadPosts.ts).
 */

export type FetchRows = (limit: number) => Promise<{ rows: PostRow[] | null; more: boolean }>;

export function usePostList({
  userId,
  fullName,
  fetchRows,
  pageSize = 20,
  maxPosts = 150,
  skipHidden = true,
  enabled = true,
}: {
  userId: string;
  fullName: string;
  fetchRows: FetchRows;
  pageSize?: number;
  maxPosts?: number;
  /** Leave out posts the member hid (the Feed and topics do; profiles do not). */
  skipHidden?: boolean;
  enabled?: boolean;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [viewer, setViewer] = useState<{ images: ViewerImage[]; index: number } | null>(null);
  const limitRef = useRef(pageSize);
  const requestRef = useRef(0);
  const shownRef = useRef(0);
  const fetchRef = useRef(fetchRows);

  useEffect(() => {
    fetchRef.current = fetchRows;
  });

  /** True when the posts are on screen (or a newer load is showing them). */
  const load = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;
    const requestId = ++requestRef.current;
    try {
      const { rows, more } = await fetchRef.current(limitRef.current);
      if (requestId <= shownRef.current) return true;
      if (!rows) return false;
      const visible = skipHidden ? await withoutHiddenPosts(rows, userId) : rows;
      const hydrated = visible.length > 0 ? await hydratePosts(visible, userId) : [];
      if (!hydrated) return false;
      if (requestId <= shownRef.current) return true;
      shownRef.current = requestId;
      setPosts(hydrated);
      setHasMore(more && limitRef.current < maxPosts);
      setFailed(false);
      return true;
    } catch (error) {
      logDev("LOAD POSTS ERROR:", error);
      return false;
    }
  }, [userId, skipHidden, maxPosts]);

  useEffect(() => {
    if (!enabled || !userId) return;
    let cancelled = false;
    limitRef.current = pageSize;
    setLoading(true);
    void load().then((ok) => {
      if (cancelled) return;
      if (!ok && shownRef.current === 0) setFailed(true);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, userId, load, pageSize]);

  const refresh = useCallback(async () => {
    await load();
  }, [load]);

  const pullToRefresh = useCallback(async () => {
    setRefreshing(true);
    const ok = await load();
    setRefreshing(false);
    if (ok) setFailed(false);
  }, [load]);

  const retry = useCallback(async () => {
    setLoading(true);
    const ok = await load();
    setFailed(!ok);
    setLoading(false);
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    limitRef.current = Math.min(maxPosts, limitRef.current + pageSize);
    await load();
    setLoadingMore(false);
  }, [hasMore, loadingMore, load, maxPosts, pageSize]);

  const patchPost = useCallback((postId: string, patch: Partial<Post>) => {
    setPosts((current) => current.map((post) => (post.id === postId ? { ...post, ...patch } : post)));
  }, []);

  const actions = usePostActions({ userId, fullName, refresh, patchPost });

  return {
    posts,
    loading,
    failed,
    refreshing,
    hasMore,
    loadingMore,
    refresh,
    pullToRefresh,
    retry,
    loadMore,
    patchPost,
    actions,
    viewer,
    openViewer: (images: ViewerImage[], index: number) => setViewer({ images, index }),
    closeViewer: () => setViewer(null),
  };
}

export type PostListState = ReturnType<typeof usePostList>;
