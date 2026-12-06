import { Text as RNText, type TextProps, type TextStyle } from "react-native";

import { colors, type FontWeightName, fontFor } from "@/constants/theme";

/*
 * 6 Dec 2026: every text in the app goes through <T>, so all of it is set
 * in Newsreader (custom fonts on Android ignore fontWeight, so each weight
 * is its own font file).
 */

export type TProps = TextProps & {
  weight?: FontWeightName;
  italic?: boolean;
  size?: number;
  color?: string;
  align?: TextStyle["textAlign"];
  /** Line height as a multiple of the size (1.4 by default). */
  leading?: number;
  uppercase?: boolean;
  tracking?: number;
};

export function T({
  weight = "regular",
  italic = false,
  size = 15,
  color = colors.text,
  align,
  leading = 1.4,
  uppercase = false,
  tracking,
  style,
  ...props
}: TProps) {
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...props}
      style={[
        {
          fontFamily: fontFor(weight, italic),
          fontSize: size,
          lineHeight: Math.round(size * leading),
          color,
          textAlign: align,
          textTransform: uppercase ? "uppercase" : undefined,
          letterSpacing: tracking,
        },
        style,
      ]}
    />
  );
}
