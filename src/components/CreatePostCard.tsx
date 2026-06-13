import * as DocumentPicker from "expo-document-picker";
import {
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";
import { POST_TYPES, type PostType } from "../constants/postTypes";
import { formatFileSize } from "../utils/fileUtils";

type CreatePostCardProps = {
  title: string;
  content: string;
  postType: PostType;
  selectedFiles: DocumentPicker.DocumentPickerAsset[];
  posting: boolean;
  onChangeTitle: (value: string) => void;
  onChangeContent: (value: string) => void;
  onChangePostType: (value: PostType) => void;
  onPickFiles: () => void;
  onRemoveSelectedFile: (index: number) => void;
  onCreatePost: () => void;
};

export function CreatePostCard({
  title,
  content,
  postType,
  selectedFiles,
  posting,
  onChangeTitle,
  onChangeContent,
  onChangePostType,
  onPickFiles,
  onRemoveSelectedFile,
  onCreatePost,
}: CreatePostCardProps) {
  return (
    <View style={styles.composerCard}>
      <Text style={styles.composerLabel}>Create research post</Text>
      <Text style={styles.composerSubtitle}>
        Share papers, project updates, datasets, ideas, and collaboration
        requests.
      </Text>

      <TextInput
        placeholder="Research title"
        placeholderTextColor="#94a3b8"
        value={title}
        onChangeText={onChangeTitle}
        style={styles.input}
      />

      <TextInput
        placeholder="Describe your research, idea, or question..."
        placeholderTextColor="#94a3b8"
        value={content}
        onChangeText={onChangeContent}
        multiline
        style={[styles.input, styles.textArea]}
      />

      <Text style={styles.smallLabel}>Post type</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {POST_TYPES.map((type) => (
          <Pressable
            key={type}
            style={[styles.chip, postType === type && styles.chipActive]}
            onPress={() => onChangePostType(type)}
          >
            <Text
              style={[
                styles.chipText,
                postType === type && styles.chipTextActive,
              ]}
            >
              {type}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <Pressable style={styles.fileButton} onPress={onPickFiles}>
        <Text style={styles.fileButtonText}>📎 Add PDF / image / document</Text>
      </Pressable>

      {selectedFiles.length > 0 && (
        <View style={styles.selectedFilesBox}>
          {selectedFiles.map((file, index) => (
            <View key={`${file.name}-${index}`} style={styles.selectedFileRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.selectedFileName} numberOfLines={1}>
                  {file.name}
                </Text>
                <Text style={styles.selectedFileMeta}>
                  {file.mimeType || "file"}
                  {file.size ? ` • ${formatFileSize(file.size)}` : ""}
                </Text>
              </View>

              <Pressable
                style={styles.removeFileButton}
                onPress={() => onRemoveSelectedFile(index)}
              >
                <Text style={styles.removeFileText}>Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <Pressable
        style={[styles.primaryButton, posting && styles.primaryButtonDisabled]}
        onPress={onCreatePost}
        disabled={posting}
      >
        <Text style={styles.primaryButtonText}>
          {posting ? "Publishing..." : "Publish research post"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  composerCard: {
    backgroundColor: "white",
    borderRadius: 26,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  composerLabel: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
  },
  composerSubtitle: {
    color: "#64748b",
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 14,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 12,
    color: "#0f172a",
    fontSize: 15,
  },
  textArea: {
    minHeight: 110,
    textAlignVertical: "top",
  },
  smallLabel: {
    color: "#334155",
    fontWeight: "800",
    marginBottom: 8,
  },
  chipRow: {
    gap: 8,
    paddingBottom: 12,
  },
  chip: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 999,
  },
  chipActive: {
    backgroundColor: "#2563eb",
    borderColor: "#2563eb",
  },
  chipText: {
    color: "#475569",
    fontWeight: "800",
  },
  chipTextActive: {
    color: "white",
  },
  fileButton: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
    marginBottom: 12,
  },
  fileButtonText: {
    color: "#1d4ed8",
    fontWeight: "900",
  },
  selectedFilesBox: {
    backgroundColor: "#f8fafc",
    borderRadius: 16,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  selectedFileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 7,
  },
  selectedFileName: {
    color: "#0f172a",
    fontWeight: "800",
  },
  selectedFileMeta: {
    color: "#64748b",
    fontSize: 12,
    marginTop: 2,
  },
  removeFileButton: {
    backgroundColor: "#fee2e2",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  removeFileText: {
    color: "#b91c1c",
    fontWeight: "800",
    fontSize: 12,
  },
  primaryButton: {
    backgroundColor: "#2563eb",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: "white",
    fontWeight: "900",
    fontSize: 15,
  },
});
