/*
 * 6 Dec 2026: AcademicOrbit mobile design, taken from the website's
 * "paper and ink" design (app/globals.css on the web): warm paper behind
 * white sheets, navy ink for text, one royal blue for actions and the amber
 * of the logo's orbit ring for brand moments. One font everywhere:
 * Newsreader (the website's 3 Dec 2026 decision).
 *
 * The mobile app is flat like the Facebook, LinkedIn and Instagram apps:
 * full-width white sections on the paper background, thin lines between
 * rows, no floating cards.
 */

export const colors = {
  paper: "#f5f4f0",
  sheet: "#ffffff",
  ink: "#0c1530",
  inkSoft: "#16224a",
  text: "#0f1a33",
  muted: "#5a6272",
  faint: "#8d94a4",
  line: "rgba(15, 26, 51, 0.1)",
  lineStrong: "rgba(15, 26, 51, 0.18)",
  fill: "#f1f0eb",
  fillStrong: "#e4e3dc",

  primary: "#1d3fa8",
  primaryDark: "#1a3285",
  primarySoft: "#eff3fc",
  primaryTint: "#dfe7f9",

  orbit: "#f28a1c",
  orbitBright: "#f7a531",
  orbitSoft: "#fdf1e0",
  orbitInk: "#a64b08",

  success: "#047857",
  successSoft: "#ecfdf5",
  danger: "#dc2626",
  dangerInk: "#b91c1c",
  dangerSoft: "#fef2f2",
  warningInk: "#a64b08",
  warningSoft: "#fdf1e0",

  white: "#ffffff",
  overlay: "rgba(8, 15, 34, 0.5)",
} as const;

/** One family per weight: custom fonts on Android do not follow fontWeight. */
export const fonts = {
  regular: "Newsreader_400Regular",
  regularItalic: "Newsreader_400Regular_Italic",
  medium: "Newsreader_500Medium",
  mediumItalic: "Newsreader_500Medium_Italic",
  semibold: "Newsreader_600SemiBold",
  semiboldItalic: "Newsreader_600SemiBold_Italic",
  bold: "Newsreader_700Bold",
  boldItalic: "Newsreader_700Bold_Italic",
} as const;

export type FontWeightName = "regular" | "medium" | "semibold" | "bold";

export function fontFor(weight: FontWeightName = "regular", italic = false): string {
  if (!italic) return fonts[weight];
  return fonts[`${weight}Italic` as keyof typeof fonts];
}

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

/** The gap between two posts in the Feed (like Facebook's grey band). */
export const SECTION_GAP = 8;

/** Avatar colours (white initials read at 5:1 or more on each), as on the web. */
export const avatarPalette = ["#1d3fa8", "#16224a", "#0e7490", "#047857", "#8a3566", "#a64b08"];

export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 } as const;
