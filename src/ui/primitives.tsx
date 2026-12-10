// Building blocks of `<AppIconPicker />`. Each reads the picker (and, inside
// `<AppIconPicker.Item>`, the item) from context, so a custom layout keeps the
// radio semantics, the state and the theme without passing props around.
import { createContext, type ReactNode, useContext, useMemo } from "react";
import {
  Image,
  type ImageSourcePropType,
  type ImageStyle,
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
  useColorScheme,
  View,
  type ViewStyle,
} from "react-native";

import {
  type AppIconPickerPreviewShape,
  type AppIconPickerTheme,
  type AppIconPickerThemeOverrides,
  createPickerTheme,
  darkPickerTheme,
  lightPickerTheme,
  previewRadius,
} from "./theme";
import type {
  AppIconPickerItem,
  UseAppIconPickerResult,
} from "../hooks/useAppIconPicker";

export type AppIconPickerLayout = "grid" | "list" | "horizontal";

export interface AppIconPickerContextValue<M = unknown> {
  picker: UseAppIconPickerResult<M>;
  theme: AppIconPickerTheme;
  layout: AppIconPickerLayout;
  previewSize: number;
  previewShape: AppIconPickerPreviewShape;
}

const PickerContext = createContext<AppIconPickerContextValue<any> | null>(
  null,
);
const ItemContext = createContext<AppIconPickerItem<any> | null>(null);

/** The picker, theme and sizes of the surrounding `<AppIconPicker.Root>` or `.Provider`. */
export function useAppIconPickerContext<
  M = unknown,
>(): AppIconPickerContextValue<M> {
  const value = useContext(PickerContext);
  if (!value) {
    throw new Error(
      "AppIconPicker parts must be inside <AppIconPicker.Root> or <AppIconPicker.Provider>.",
    );
  }
  return value;
}

/** The item of the surrounding `<AppIconPicker.Item>`. */
export function useAppIconPickerItem<M = unknown>(): AppIconPickerItem<M> {
  const item = useContext(ItemContext);
  if (!item) {
    throw new Error(
      "This AppIconPicker part must be inside <AppIconPicker.Item>.",
    );
  }
  return item;
}

/**
 * A `theme` prop value: `"light"` or `"dark"` to force a palette, or
 * overrides of the active palette. Overrides at the top level apply to both
 * schemes; `light` and `dark` hold overrides for one scheme only.
 */
export type AppIconPickerThemeProp =
  | "light"
  | "dark"
  | (AppIconPickerThemeOverrides & {
      light?: AppIconPickerThemeOverrides;
      dark?: AppIconPickerThemeOverrides;
    });

/** Resolve the light/dark palette and merge overrides into it. */
export function useAppIconPickerTheme(
  theme?: AppIconPickerThemeProp,
  colorScheme?: "light" | "dark",
): AppIconPickerTheme {
  const systemScheme = useColorScheme();
  const forced = typeof theme === "string" ? theme : colorScheme;
  const scheme = forced ?? (systemScheme === "dark" ? "dark" : "light");
  const overrides = typeof theme === "object" ? theme : undefined;
  // Inline theme objects are common; compare their content.
  const key = overrides ? JSON.stringify(overrides) : "";
  return useMemo(() => {
    const base = scheme === "dark" ? darkPickerTheme : lightPickerTheme;
    if (!overrides) return base;
    const { light, dark, ...shared } = overrides;
    return createPickerTheme(
      createPickerTheme(base, shared),
      scheme === "dark" ? dark : light,
    );
  }, [scheme, key]);
}

export interface AppIconPickerProviderProps<M = unknown> {
  /** The result of `useAppIconPicker`. */
  picker: UseAppIconPickerResult<M>;
  theme?: AppIconPickerThemeProp;
  colorScheme?: "light" | "dark";
  layout?: AppIconPickerLayout;
  /** Edge of each preview, in points. Default: 64 (44 in the list layout). */
  previewSize?: number;
  previewShape?: AppIconPickerPreviewShape;
  children?: ReactNode;
}

/**
 * Share a `useAppIconPicker` result with the parts below it. Use it when you
 * call the hook yourself (for example to render the items with a `FlatList`).
 */
export function Provider<M>({
  picker,
  theme: themeProp,
  colorScheme,
  layout = "grid",
  previewSize,
  previewShape = "squircle",
  children,
}: AppIconPickerProviderProps<M>) {
  const theme = useAppIconPickerTheme(themeProp, colorScheme);
  const value: AppIconPickerContextValue<M> = {
    picker,
    theme,
    layout,
    previewSize: previewSize ?? (layout === "list" ? 44 : 64),
    previewShape,
  };
  return (
    <PickerContext.Provider value={value}>{children}</PickerContext.Provider>
  );
}

export interface AppIconPickerItemComponentProps extends Omit<
  PressableProps,
  "children" | "style"
> {
  item: AppIconPickerItem<any>;
  style?: PressableProps["style"];
  children?: ReactNode | ((state: PressableStateCallbackType) => ReactNode);
}

/**
 * A pressable item with the radio role, state, label, pending hint and
 * `onPress` of `item.getItemProps()`. Its parts (`Preview`, `Ring`, `Badge`,
 * `Label`, `Radio`) read the item from it. Extra props are passed to
 * `Pressable` (your `onPress` runs before the picker's).
 */
export function Item({
  item,
  children,
  ...rest
}: AppIconPickerItemComponentProps) {
  return (
    <ItemContext.Provider value={item}>
      <Pressable {...(item.getItemProps(rest) as PressableProps)}>
        {children}
      </Pressable>
    </ItemContext.Provider>
  );
}

export interface AppIconPickerPreviewProps {
  /** Edge in points. Default: the picker's `previewSize`. */
  size?: number;
  /** Default: the picker's `previewShape`. */
  shape?: AppIconPickerPreviewShape;
  /** Default: the item's `preview`. */
  source?: ImageSourcePropType;
  /** Drawn when there is no image. Default: a neutral tile with a dot. */
  placeholder?: ReactNode;
  /** Style of the image. */
  style?: StyleProp<ImageStyle>;
  /** Style of the frame around the image. */
  frameStyle?: StyleProp<ViewStyle>;
}

/** The icon picture, clipped to the preview shape, with a hairline edge. */
export function Preview({
  size: sizeProp,
  shape,
  source,
  placeholder,
  style,
  frameStyle,
}: AppIconPickerPreviewProps) {
  const { theme, previewSize, previewShape } = useAppIconPickerContext();
  const item = useAppIconPickerItem();
  const size = sizeProp ?? previewSize;
  const radius = previewRadius(size, shape ?? previewShape, theme);
  const frame = { width: size, height: size, borderRadius: radius };
  const image = source ?? item.preview;
  return (
    <View style={[frame, styles.previewFrame, frameStyle]}>
      {image ? (
        <Image
          source={image}
          style={[frame, style]}
          accessibilityIgnoresInvertColors
        />
      ) : (
        (placeholder ?? (
          <View
            style={[
              frame,
              styles.placeholder,
              { backgroundColor: theme.placeholder },
            ]}
          >
            <View
              style={{
                width: size * 0.42,
                height: size * 0.42,
                borderRadius: size,
                backgroundColor: theme.placeholderMark,
              }}
            />
          </View>
        ))
      )}
      {/* Hairline so white icons keep their edge on a white screen. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: theme.border,
          },
        ]}
      />
    </View>
  );
}

export interface AppIconPickerRingProps {
  /** Draw the ring. Default: the item is selected. */
  active?: boolean;
  /** Dashed ring. Default: the item is pending. */
  dashed?: boolean;
  /** Size and shape of the preview inside, for the ring's corner radius. */
  size?: number;
  shape?: AppIconPickerPreviewShape;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

/** The selection ring around a preview: solid when chosen, dashed while an Android change waits. */
export function Ring({
  active,
  dashed,
  size,
  shape,
  style,
  children,
}: AppIconPickerRingProps) {
  const { theme, previewSize, previewShape } = useAppIconPickerContext();
  const item = useAppIconPickerItem();
  const { width, gap } = theme.ring;
  const radius =
    previewRadius(size ?? previewSize, shape ?? previewShape, theme) +
    gap +
    width;
  return (
    <View
      style={[
        {
          padding: gap,
          borderRadius: radius,
          borderWidth: width,
          borderColor: (active ?? item.selected) ? theme.accent : "transparent",
          borderStyle: (dashed ?? item.pending) ? "dashed" : "solid",
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** The tick drawn in the default badge. */
export function Check({ color }: { color?: string }) {
  const { theme } = useAppIconPickerContext();
  return (
    <View style={[styles.check, { borderColor: color ?? theme.onAccent }]} />
  );
}

export interface AppIconPickerBadgeProps {
  /**
   * Show the badge. Default: with children, always; without children (the
   * check), when the item is selected and not pending.
   */
  visible?: boolean;
  /** Style of the slot at the preview's bottom-right corner. */
  style?: StyleProp<ViewStyle>;
  /** Your badge (a lock, a "PRO" tag). Default: the accent check. */
  children?: ReactNode;
}

/**
 * A badge at the bottom-right corner of the preview. Put it inside `Ring`
 * (or any view around `Preview`). Without children it is the selection check.
 */
export function Badge({ visible, style, children }: AppIconPickerBadgeProps) {
  const { theme } = useAppIconPickerContext();
  const item = useAppIconPickerItem();
  const custom = children !== undefined;
  const show = visible ?? (custom || (item.selected && !item.pending));
  if (!show) return null;
  if (custom) {
    return (
      <View pointerEvents="none" style={[styles.badgeSlot, style]}>
        {children}
      </View>
    );
  }
  const size = theme.sizes.badge;
  return (
    <View
      style={[
        styles.badge,
        { width: size, height: size, borderRadius: size / 2 },
        { backgroundColor: theme.accent },
        style,
      ]}
    >
      <Check />
    </View>
  );
}

export interface AppIconPickerLabelProps extends TextProps {
  /** `"tile"` (grid, carousel: small, centred, muted until selected) or `"row"` (list). Default: from the layout. */
  variant?: "tile" | "row";
  /** Default: the item's label. */
  children?: ReactNode;
}

/** The item's label, bold when selected. */
export function Label({
  variant,
  style,
  children,
  ...rest
}: AppIconPickerLabelProps) {
  const { theme, layout } = useAppIconPickerContext();
  const item = useAppIconPickerItem();
  const kind = variant ?? (layout === "list" ? "row" : "tile");
  const selected = item.selected;
  const textStyle: StyleProp<TextStyle> =
    kind === "row"
      ? [
          styles.rowLabel,
          theme.fonts.rowLabel,
          { color: theme.text },
          selected && { fontWeight: theme.fonts.selectedWeight },
        ]
      : [
          styles.gridLabel,
          theme.fonts.label,
          { marginTop: theme.spacing.label },
          { color: selected ? theme.text : theme.mutedText },
          selected && { fontWeight: theme.fonts.selectedWeight },
        ];
  return (
    <Text numberOfLines={1} {...rest} style={[textStyle, style]}>
      {children ?? item.label}
    </Text>
  );
}

export interface AppIconPickerPendingNoteProps {
  /**
   * `"pill"`: the accent pill under a grid (default outside an item).
   * `"inline"`: a line of small accent text (default inside an item).
   */
  variant?: "pill" | "inline";
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  /** Default: the pending text from `strings`. */
  children?: ReactNode;
  testID?: string;
}

/**
 * The "Applies when you leave the app" note. Renders nothing unless an
 * Android change waits; inside an item, only for the pending item.
 */
export function PendingNote({
  variant,
  style,
  textStyle,
  children,
  testID,
}: AppIconPickerPendingNoteProps) {
  const { picker, theme } = useAppIconPickerContext();
  const item = useContext(ItemContext);
  const note = picker.state.pendingNote;
  if (!note || (item && !item.pending)) return null;
  const kind = variant ?? (item ? "inline" : "pill");
  if (kind === "inline") {
    return (
      <Text
        testID={testID}
        numberOfLines={2}
        style={[
          styles.rowNote,
          theme.fonts.small,
          { color: theme.accentText },
          textStyle,
          style as StyleProp<TextStyle>,
        ]}
      >
        {children ?? note}
      </Text>
    );
  }
  return (
    <View
      testID={testID}
      style={[
        styles.note,
        { marginTop: theme.spacing.note, borderRadius: theme.radii.note },
        { backgroundColor: theme.accentSoft },
        style,
      ]}
    >
      <View style={[styles.noteDot, { backgroundColor: theme.accent }]} />
      <Text
        style={[
          styles.noteText,
          theme.fonts.note,
          { color: theme.accentText },
          textStyle,
        ]}
      >
        {children ?? note}
      </Text>
    </View>
  );
}

export interface AppIconPickerRadioProps {
  style?: StyleProp<ViewStyle>;
}

/** A radio circle (the list layout's right edge): filled when selected, dashed while pending. */
export function Radio({ style }: AppIconPickerRadioProps) {
  const { theme } = useAppIconPickerContext();
  const item = useAppIconPickerItem();
  const size = theme.sizes.radio;
  const dot = theme.sizes.radioDot;
  return (
    <View
      style={[
        styles.radio,
        { width: size, height: size, borderRadius: size / 2 },
        {
          borderColor: item.selected ? theme.accent : theme.border,
          borderStyle: item.pending ? "dashed" : "solid",
        },
        style,
      ]}
    >
      {item.selected ? (
        <View
          style={[
            { width: dot, height: dot, borderRadius: dot / 2 },
            { backgroundColor: theme.accent },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  previewFrame: {
    overflow: "hidden",
  },
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    right: -7,
    bottom: -7,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#141B2D",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  badgeSlot: {
    position: "absolute",
    right: -7,
    bottom: -7,
  },
  check: {
    width: 10,
    height: 5.5,
    marginTop: -2,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: "-45deg" }],
  },
  gridLabel: {
    textAlign: "center",
  },
  rowLabel: {},
  rowNote: {
    marginTop: 2,
  },
  radio: {
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  note: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  noteDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  noteText: {},
});
