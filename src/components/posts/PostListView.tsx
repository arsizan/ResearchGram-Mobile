import { useRouter } from "expo-router";
import type { ReactElement } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";

import ImageViewer from "@/components/ImageViewer";
import { EmptyState, ErrorView, LoadingView } from "@/components/ui/Screen";
import { FileText } from "@/components/ui/icons";
import { colors, SECTION_GAP } from "@/constants/theme";
import type { Post } from "@/lib/posts/types";

import PostItem from "./PostItem";
import type { PostListState } from "./usePostList";

/*
 * 6 Dec 2026: posts one under the other with a thin paper-coloured band
 * between them (like the Facebook and LinkedIn apps), pull to refresh and
 * more posts at the end.
 */

export default function PostListView({
  list,
  userId,
  header,
  emptyTitle = "No posts yet",
  emptyText,
  emptyAction,
  activeTag,
}: {
  list: PostListState;
  userId: string;
  header?: ReactElement | null;
  emptyTitle?: string;
  emptyText?: string;
  emptyAction?: { label: string; onPress: () => void };
  activeTag?: string;
}) {
  const router = useRouter();
  const openPost = (post: Post) => router.push(`/post/${post.id}`);

  return (
    <>
      <FlatList
        data={list.loading || list.failed ? [] : list.posts}
        keyExtractor={(post) => post.id}
        renderItem={({ item }) => (
          <PostItem
            post={item}
            userId={userId}
            actions={list.actions}
            onOpen={openPost}
            onViewImages={list.openViewer}
            activeTag={activeTag}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: SECTION_GAP }} />}
        ListHeaderComponent={header ? <View style={{ marginBottom: SECTION_GAP }}>{header}</View> : undefined}
        ListEmptyComponent={
          list.loading ? (
            <View style={{ paddingTop: 40 }}>
              <LoadingView />
            </View>
          ) : list.failed ? (
            <ErrorView onRetry={() => void list.retry()} />
          ) : (
            <EmptyState
              icon={FileText}
              title={emptyTitle}
              text={emptyText}
              actionLabel={emptyAction?.label}
              onAction={emptyAction?.onPress}
            />
          )
        }
        ListFooterComponent={
          list.loadingMore ? (
            <View style={{ padding: 24 }}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <View style={{ height: 24 }} />
          )
        }
        onEndReached={() => void list.loadMore()}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl refreshing={list.refreshing} onRefresh={() => void list.pullToRefresh()} colors={[colors.primary]} tintColor={colors.primary} />
        }
        removeClippedSubviews
        windowSize={9}
        initialNumToRender={4}
        style={{ backgroundColor: colors.paper }}
      />
      {list.viewer ? <ImageViewer images={list.viewer.images} startIndex={list.viewer.index} onClose={list.closeViewer} /> : null}
    </>
  );
}
