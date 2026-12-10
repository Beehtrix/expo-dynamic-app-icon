import type { TextStyle } from "react-native";

/** Colours of `<AppIconPicker />`. */
export interface AppIconPickerColors {
  /** Main text (labels). */
  text: string;
  /** Secondary text (notes, the pending line). */
  mutedText: string;
  /** Background of the list layout. */
  surface: string;
  /** Hairlines: list separators, the edge of each preview, the empty radio. */
  border: string;
  /** Selection ring, check badge and pending ring. */
  accent: string;
  /** Text and icons drawn on top of `accent`. */
  onAccent: string;
  /** Accent used as text (darker on light backgrounds for contrast). */
  accentText: string;
  /** Soft accent fill behind the pending note and pressed list rows. */
  accentSoft: string;
  /** Fallback tile drawn when an icon has no preview image. */
  placeholder: string;
  /** The dot on the fallback tile. */
  placeholderMark: string;
}

/** Font of one kind of text. Any `TextStyle` font fields. */
export type AppIconPickerFont = Pick<
  TextStyle,
  "fontFamily" | "fontSize" | "fontWeight" | "letterSpacing" | "lineHeight"
>;

/**
 * Design tokens of `<AppIconPicker />`: the colours (top level, so a flat
 * colour object still works) plus sizes, spacing and fonts. Pass any part of
 * it to `theme`; nested groups are merged key by key.
 */
export interface AppIconPickerTheme extends AppIconPickerColors {
  /** Selection ring around the preview (grid and horizontal). */
  ring: { width: number; gap: number };
  /** Corner radii. `preview` is used when `previewShape` is `"rounded"`. */
  radii: { list: number; note: number; preview: number };
  sizes: {
    badge: number;
    radio: number;
    radioDot: number;
    rowMinHeight: number;
  };
  spacing: {
    /** Vertical padding of each grid cell. */
    cell: number;
    /** Space between the preview and its label in the grid. */
    label: number;
    /** List rows: horizontal and vertical padding and the gap between preview, text and radio. */
    rowX: number;
    rowY: number;
    rowGap: number;
    /** Space above the pending note and the "unsupported" text. */
    note: number;
  };
  fonts: {
    /** Grid and carousel labels. */
    label: AppIconPickerFont;
    /** List row labels. */
    rowLabel: AppIconPickerFont;
    /** The pending note under the grid. */
    note: AppIconPickerFont;
    /** The pending line in a list row and the "unsupported" text. */
    small: AppIconPickerFont;
    /** Weight of the selected item's label. */
    selectedWeight: TextStyle["fontWeight"];
  };
  /** Opacity of disabled items. */
  disabledOpacity: number;
}

/** `Partial` all the way down, for `theme` overrides. */
export type AppIconPickerThemeOverrides = {
  [K in keyof AppIconPickerTheme]?: AppIconPickerTheme[K] extends object
    ? Partial<AppIconPickerTheme[K]>
    : AppIconPickerTheme[K];
};

const tokens = {
  ring: { width: 2.5, gap: 4 },
  radii: { list: 16, note: 999, preview: 12 },
  sizes: { badge: 22, radio: 22, radioDot: 10, rowMinHeight: 64 },
  spacing: { cell: 10, label: 8, rowX: 16, rowY: 10, rowGap: 14, note: 12 },
  fonts: {
    label: { fontSize: 13, letterSpacing: -0.08 },
    rowLabel: { fontSize: 16, letterSpacing: -0.2 },
    note: { fontSize: 13, fontWeight: "500" },
    small: { fontSize: 13 },
    selectedWeight: "600",
  },
  disabledOpacity: 0.45,
} satisfies Omit<AppIconPickerTheme, keyof AppIconPickerColors>;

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
  ...tokens,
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
  ...tokens,
};

/**
 * Merge overrides into a theme. Colours and `disabledOpacity` replace the
 * base value; nested groups (`ring`, `radii`, `sizes`, `spacing`, `fonts`)
 * are merged key by key, so `{ ring: { width: 3 } }` keeps the ring gap, and
 * each font is merged too, so `{ fonts: { label: { fontFamily } } }` keeps
 * the label's size.
 */
export function createPickerTheme(
  base: AppIconPickerTheme,
  overrides?: AppIconPickerThemeOverrides,
): AppIconPickerTheme {
  if (!overrides) return base;
  return merge(base, overrides, 2) as AppIconPickerTheme;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function merge(base: unknown, overrides: unknown, depth: number): unknown {
  if (!isObject(base) || !isObject(overrides)) return overrides;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) continue;
    out[key] = depth > 0 ? merge(out[key], value, depth - 1) : value;
  }
  return out;
}

/**
 * Shape of the previews: `"squircle"` (iOS app icon, 22.5 % corners,
 * default), `"rounded"` (`theme.radii.preview`), `"circle"`, `"square"`, or
 * a corner radius in points.
 */
export type AppIconPickerPreviewShape =
  | "squircle"
  | "rounded"
  | "circle"
  | "square"
  | number;

/** Corner radius of a preview of this size and shape. */
export function previewRadius(
  size: number,
  shape: AppIconPickerPreviewShape = "squircle",
  theme: Pick<AppIconPickerTheme, "radii"> = lightPickerTheme,
): number {
  if (typeof shape === "number") return shape;
  switch (shape) {
    case "circle":
      return size / 2;
    case "square":
      return 0;
    case "rounded":
      return Math.min(theme.radii.preview, size / 2);
    default:
      return Math.round(size * 0.225);
  }
}
