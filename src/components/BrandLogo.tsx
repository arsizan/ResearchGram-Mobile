import { useId } from "react";
import Svg, { Defs, Mask, Path, Rect } from "react-native-svg";

import { colors } from "@/constants/theme";

import { T } from "./ui/Text";

/*
 * 6 Dec 2026: the AcademicOrbit mark from the website (components/BrandLogo.tsx):
 * a navy "A" whose crossbar is an amber orbit ring passing behind one leg
 * and in front of the other.
 */

const LETTER = "M26.4 4H37.6L57.5 60H44.2L32 25L19.8 60H6.5Z";
const RING_BACK = "M3.4 44.6A29.5 9.6 -14 0 1 60.6 30.4";
const RING_FRONT = "M60.6 30.4A29.5 9.6 -14 0 1 3.4 44.6";

export default function BrandLogo({ size = 32, tone = "ink" }: { size?: number; tone?: "ink" | "white" }) {
  const maskId = `ao-mask-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <Mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <Rect width="64" height="64" fill="#fff" />
          <Path d={RING_FRONT} stroke="#000" strokeWidth={8.6} strokeLinecap="round" />
        </Mask>
      </Defs>
      <Path d={RING_BACK} stroke={colors.orbit} strokeWidth={4.8} strokeLinecap="round" />
      <Path d={LETTER} fill={tone === "white" ? "#ffffff" : colors.text} mask={`url(#${maskId})`} />
      <Path d={RING_FRONT} stroke={colors.orbit} strokeWidth={4.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * "Academic" in ink (or white), "Orbit" in the brand colour.
 * 6 Dec 2026: set a little tighter, like the website's tracking-tight, and
 * (being a logo) it grows only a little with the phone's text size.
 */
export function BrandName({
  size = 22,
  tone = "ink",
  numberOfLines,
}: {
  size?: number;
  tone?: "ink" | "white";
  numberOfLines?: number;
}) {
  const tracking = -0.02 * size;
  return (
    <T
      weight="semibold"
      size={size}
      color={tone === "white" ? colors.white : colors.text}
      leading={1.15}
      tracking={tracking}
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={1.2}
      accessibilityLabel="AcademicOrbit"
    >
      Academic
      <T
        weight="semibold"
        size={size}
        color={tone === "white" ? colors.orbitBright : colors.primary}
        leading={1.15}
        tracking={tracking}
        maxFontSizeMultiplier={1.2}
      >
        Orbit
      </T>
    </T>
  );
}
