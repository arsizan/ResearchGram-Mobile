import { Image } from "expo-image";
import { useState } from "react";
import { View, type ViewStyle } from "react-native";

import { colors } from "@/constants/theme";
import { colorFromString, initials } from "@/lib/format";

import { T } from "./Text";

/*
 * 6 Dec 2026: a member's photo, or their initials on a colour picked from
 * their name (the website's Avatar).
 */

export function Avatar({
  name,
  uri,
  size = 40,
  ring = false,
  style,
}: {
  name: string;
  uri?: string | null;
  size?: number;
  /** A white ring around it (on top of a cover photo). */
  ring?: boolean;
  style?: ViewStyle;
}) {
  // 6 Dec 2026: a new photo (another address) is tried again after a failed one.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showImage = Boolean(uri) && failedUri !== uri;
  const ringWidth = ring ? Math.max(3, Math.round(size / 22)) : 0;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: showImage ? colors.fill : colorFromString(name || "U"),
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          borderWidth: ringWidth,
          borderColor: colors.sheet,
        },
        style,
      ]}
      accessibilityLabel={name}
      accessible
    >
      {showImage ? (
        <Image
          source={{ uri: uri as string }}
          style={{ width: size - ringWidth * 2, height: size - ringWidth * 2, borderRadius: size / 2 }}
          contentFit="cover"
          transition={120}
          onError={() => setFailedUri(uri ?? null)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <T weight="semibold" size={Math.max(10, Math.round(size * 0.36))} color={colors.white} leading={1.1}>
          {initials(name)}
        </T>
      )}
    </View>
  );
}
