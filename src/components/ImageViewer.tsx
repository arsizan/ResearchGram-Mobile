import { Image } from "expo-image";
import { useState } from "react";
import { FlatList, Modal, Pressable, StatusBar, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hitSlop } from "@/constants/theme";
import { openRemoteFile } from "@/lib/files";

import { Download, X } from "./ui/icons";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: pictures from a post or a chat, full screen on black. Swipe
 * between them; the download button opens the picture in the phone's own
 * viewer, where it can be zoomed and saved.
 */

export type ViewerImage = { url: string; name: string; mimeType?: string | null };

export default function ImageViewer({
  images,
  startIndex,
  onClose,
}: {
  images: ViewerImage[];
  startIndex: number;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(startIndex);
  const current = images[index];

  return (
    <Modal visible={images.length > 0} animationType="fade" onRequestClose={onClose} transparent={false} statusBarTranslucent>
      <StatusBar barStyle="light-content" />
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        <FlatList
          data={images}
          horizontal
          pagingEnabled
          initialScrollIndex={startIndex}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item, i) => `${item.url}-${i}`}
          onMomentumScrollEnd={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height, alignItems: "center", justifyContent: "center" }}>
              <Image source={{ uri: item.url }} style={{ width, height: height * 0.82 }} contentFit="contain" accessibilityLabel={item.name} />
            </View>
          )}
        />
        <View
          style={{
            position: "absolute",
            top: insets.top + 8,
            left: 8,
            right: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Pressable
            onPress={onClose}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}
          >
            <X size={22} color="#fff" />
          </Pressable>
          <T size={15} color="#fff" style={{ flex: 1 }} numberOfLines={1}>
            {current?.name}
            {images.length > 1 ? `  ·  ${index + 1} / ${images.length}` : ""}
          </T>
          {current ? (
            <Pressable
              onPress={() => openRemoteFile(current.url, current.name, current.mimeType)}
              hitSlop={hitSlop}
              accessibilityRole="button"
              accessibilityLabel="Open or save this picture"
              style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}
            >
              <Download size={20} color="#fff" />
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

