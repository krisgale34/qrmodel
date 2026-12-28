import { Platform } from "react-native";

export const COLORS = {
  bg: "#F3F1EB",
  surface: "#FFFFFF",
  surfaceSubtle: "#EAE6DC",
  surfacePressed: "#E2DDD1",
  bezel: "#161614",
  bezelElevated: "#232320",
  bezelBorder: "#32322D",
  border: "#DAD5C9",
  borderStrong: "#BEB8A8",
  ink: "#161614",
  inkSecondary: "#5C584F",
  inkMuted: "#8A8579",
  inkOnDark: "#F5F3ED",
  inkMutedOnDark: "#A39E93",
  accent: "#D94E28",
  accentPressed: "#B83E1D",
  accentSoft: "#FCECE7",
  emerald: "#1B7D5C",
  emeraldSoft: "#E3F3ED",
  amber: "#C47F12",
  amberSoft: "#FCF2DF",
  danger: "#C22E26",
  dangerSoft: "#FDEAE8",
  kayaWood: "#DCB46E",
  kayaWoodBorder: "#B58942",
  kayaLine: "#593F19",
};

export const FONTS = {
  mono: Platform.select({
    ios: "Menlo",
    android: "monospace",
    default: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  }),
  sans: Platform.select({
    ios: "System",
    android: "sans-serif",
    default: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  }),
};
