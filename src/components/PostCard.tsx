import {
    Image,
    Linking,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";
import type { FeedPost } from "../types/researchgram";
import { attachmentIcon, formatDate, formatFileSize } from "../utils/fileUtils";

type PostCardProps = {
  post: FeedPost;
};

export function PostCard({ post }: PostCardProps) {
  const authorName =
    post.author?.full_name?.trim() ||
    post.author?.email?.split("@")[0] ||
    "Researcher";

  const authorDepartment =
    post.author?.department?.trim() || "Research community";

  return (
    <View style={styles.postCard}>
      <View style={styles.postHeader}>
        {post.author?.profile_pic_url ? (
          <Image
            source={{ uri: post.author.profile_pic_url }}
            style={styles.avatarImage}
          />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarText}>
              {authorName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={styles.authorInfo}>
          <Text style={styles.authorName}>{authorName}</Text>
          <Text style={styles.authorDepartment}>{authorDepartment}</Text>
        </View>

        <Text style={styles.postDate}>{formatDate(post.created_at)}</Text>
      </View>

      <View style={styles.postTypeBadge}>
        <Text style={styles.postTypeBadgeText}>
          {(post.post_type || "Research Post").replace(/_/g, " ")}
        </Text>
      </View>

      <Text style={styles.postTitle}>
        {post.title?.trim() || "Untitled research post"}
      </Text>

      {!!post.content?.trim() && (
        <Text style={styles.postContent}>{post.content}</Text>
      )}

      {post.attachments.length > 0 && (
        <View style={styles.attachmentArea}>
          {post.attachments.map((attachment) => {
            const isImage = attachment.mime_type?.startsWith("image/");

            return (
              <Pressable
                key={attachment.id}
                style={styles.attachmentCard}
                onPress={() => Linking.openURL(attachment.file_url)}
              >
                {isImage && (
                  <Image
                    source={{ uri: attachment.file_url }}
                    style={styles.previewImage}
                  />
                )}

                <View style={styles.attachmentRow}>
                  <Text style={styles.attachmentIcon}>
                    {attachmentIcon(attachment)}
                  </Text>

                  <View style={styles.attachmentInfo}>
                    <Text style={styles.attachmentName} numberOfLines={1}>
                      {attachment.original_name}
                    </Text>
                    <Text style={styles.attachmentMeta}>
                      {attachment.attachment_type.toUpperCase()}
                      {attachment.file_size
                        ? ` • ${formatFileSize(attachment.file_size)}`
                        : ""}
                    </Text>
                  </View>

                  <Text style={styles.openText}>Open</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  postCard: {
    backgroundColor: "white",
    borderRadius: 26,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  avatarImage: {
    width: 46,
    height: 46,
    borderRadius: 18,
    backgroundColor: "#e2e8f0",
  },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 18,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#1d4ed8",
    fontWeight: "900",
    fontSize: 18,
  },
  authorInfo: {
    flex: 1,
    marginLeft: 10,
  },
  authorName: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 15,
  },
  authorDepartment: {
    color: "#64748b",
    marginTop: 2,
    fontSize: 12,
  },
  postDate: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "700",
  },
  postTypeBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 10,
  },
  postTypeBadgeText: {
    color: "#1d4ed8",
    fontWeight: "900",
    fontSize: 12,
    textTransform: "capitalize",
  },
  postTitle: {
    color: "#0f172a",
    fontSize: 19,
    fontWeight: "900",
    lineHeight: 25,
  },
  postContent: {
    color: "#334155",
    lineHeight: 22,
    marginTop: 8,
  },
  attachmentArea: {
    marginTop: 14,
    gap: 10,
  },
  attachmentCard: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 18,
    overflow: "hidden",
  },
  previewImage: {
    width: "100%",
    height: 210,
    backgroundColor: "#e2e8f0",
  },
  attachmentRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
  },
  attachmentIcon: {
    fontSize: 22,
    marginRight: 10,
  },
  attachmentInfo: {
    flex: 1,
  },
  attachmentName: {
    color: "#0f172a",
    fontWeight: "900",
  },
  attachmentMeta: {
    color: "#64748b",
    marginTop: 2,
    fontSize: 12,
    fontWeight: "700",
  },
  openText: {
    color: "#2563eb",
    fontWeight: "900",
  },
});
