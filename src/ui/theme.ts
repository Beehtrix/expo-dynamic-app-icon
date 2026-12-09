/** Colours of `<AppIconPicker />`. Pass a partial object to `theme` to override any of them. */
export interface AppIconPickerTheme {
  /** Main text (labels). */
  text: string;
  /** Secondary text (notes, the pending line). */
  mutedText: string;
  /** Background of each tile in the list layout and of the preview well. */
  surface: string;
  /** Hairlines: list separators and the ring of unselected previews. */
  border: string;
  /** Selection ring, check badge and pending ring. */
  accent: string;
  /** Text and icons drawn on top of `accent`. */
  onAccent: string;
  /** Accent used as text (darker on light backgrounds for contrast). */
  accentText: string;
  /** Soft accent fill behind the pending note. */
  accentSoft: string;
  /** Fallback tile drawn when an icon has no preview image. */
  placeholder: string;
  /** The dot on the fallback tile. */
  placeholderMark: string;
}

/** Light palette: ink `#141B2D` on `#F3F5F9`, amber accent. */
export const lightPickerTheme: AppIconPickerTheme = {
  text: "#141B2D",
  mutedText: "#5B657A",
  surface: "#FFFFFF",
  border: "#DCE3EC",
  accent: "#E8950F",
  onAccent: "#FFFFFF",
  accentText: "#9A5700",
  accentSoft: "rgba(232, 149, 15, 0.12)",
  placeholder: "#141B2D",
  placeholderMark: "#E8950F",
};

/** Dark palette: `#EDF1F8` on `#0F1524`, warmer amber for contrast. */
export const darkPickerTheme: AppIconPickerTheme = {
  text: "#EDF1F8",
  mutedText: "#A3AFC0",
  surface: "#161C2C",
  border: "#2A3349",
  accent: "#F2A93B",
  onAccent: "#141B2D",
  accentText: "#F5B44A",
  accentSoft: "rgba(242, 169, 59, 0.14)",
  placeholder: "#2A3450",
  placeholderMark: "#F2A93B",
};
