import { type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";
import {
  Image,
  type ImageSourcePropType,
  type ImageStyle,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  useColorScheme,
  View,
  type ViewStyle,
} from "react-native";

import type { IconError } from "../errors";
import type { UseAppIcon } from "../hooks/useAppIcon";
import { DEFAULT_ICON } from "../shared";
import type { AppIconName, ApplyMode, IconName } from "../types";
import {
  type AppIconPickerTheme,
  darkPickerTheme,
  lightPickerTheme,
} from "./theme";

export interface AppIconPickerIcon {
  /** An icon name from your config, or `"DEFAULT"` for the primary icon. */
  name: IconName | "DEFAULT";
  /** Shown under (grid) or next to (list) the preview. Default: the name, in sentence case. */
  label?: string;
  /** A picture of the icon, for example `require("./assets/icons/sunset.png")`. */
  preview?: ImageSourcePropType;
  /** Screen reader label. Default: `label`. */
  accessibilityLabel?: string;
}

/** Texts the picker shows. Override them to translate the picker. */
export interface AppIconPickerStrings {
  /** Group label for screen readers. */
  title: string;
  /** Label of the primary icon tile. */
  defaultLabel: string;
  /** Shown while an Android change waits for the user to leave the app. */
  pendingBackground: string;
  /** Shown while an Android change waits for the next launch. */
  pendingNextLaunch: string;
  /** Shown when the icon cannot change on this device. */
  unsupported: string;
}

export const defaultPickerStrings: AppIconPickerStrings = {
  title: "App icon",
  defaultLabel: "Default",
  pendingBackground: "Applies when you leave the app",
  pendingNextLaunch: "Applies the next time the app opens",
  unsupported: "The app icon can't be changed on this device",
};

export interface AppIconPickerItemInfo {
  icon: AppIconPickerIcon & { label: string };
  /** The icon the user chose (it may still be pending). */
  selected: boolean;
  /** The icon is chosen but waits to be applied (Android). */
  pending: boolean;
  disabled: boolean;
  /** Select this icon. */
  onPress(): void;
  theme: AppIconPickerTheme;
  layout: "grid" | "list";
}

export interface AppIconPickerProps {
  /** The icons to offer, in order. Icons not built for this platform are hidden. */
  icons: readonly AppIconPickerIcon[];
  /**
   * Add a tile for the primary icon in front of `icons` (unless `icons`
   * already has a `"DEFAULT"` entry). Default: `true`.
   */
  showDefault?: boolean;
  /** Label and preview of the primary icon tile. Without a preview a neutral tile is drawn. */
  defaultIcon?: { label?: string; preview?: ImageSourcePropType };
  /** Called after the icon was changed (or queued, on Android). */
  onChange?(name: AppIconName): void;
  /** Called when a change fails. The selection rolls back on its own. */
  onError?(error: IconError): void;
  /** `"grid"` (default) or `"list"`. */
  layout?: "grid" | "list";
  /** Tiles per row in the grid layout. Default: 3. */
  columns?: number;
  /** Edge length of each preview, in points. Default: 64 (grid), 44 (list). */
  previewSize?: number;
  /** Passed to `setAppIcon` (Android only). Default: `"background"`. */
  apply?: ApplyMode;
  /** Force light or dark colours. Default: the system colour scheme. */
  colorScheme?: "light" | "dark";
  /**
   * `"light"` or `"dark"` to force a palette (same as `colorScheme`), or an
   * object that overrides single colours of the active palette.
   */
  theme?: "light" | "dark" | Partial<AppIconPickerTheme>;
  /** Disable every tile. */
  disabled?: boolean;
  /** Override the texts (for example to translate them). */
  strings?: Partial<AppIconPickerStrings>;
  /** Draw each tile yourself. Return `undefined` to use the built-in tile. */
  renderItem?(info: AppIconPickerItemInfo): ReactNode;
  style?: StyleProp<ViewStyle>;
  itemStyle?: StyleProp<ViewStyle>;
  previewStyle?: StyleProp<ImageStyle>;
  labelStyle?: StyleProp<TextStyle>;
  /** Root test id; each tile gets `${testID}-${name}`. Default: `"app-icon-picker"`. */
  testID?: string;
}

/** `"dark_mode"` -> `"Dark mode"`, `"midnightBlue"` -> `"Midnight blue"`. */
export function humanizeIconName(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Build `<AppIconPicker />` on top of `useAppIcon`. */
export function createAppIconPicker(useAppIcon: UseAppIcon) {
  /**
   * A drop-in icon picker: a grid (or list) of previews with a selection
   * ring, a pending note on Android, light and dark colours, and screen
   * reader support. It reads and changes the icon through `useAppIcon`.
   */
  return function AppIconPicker(props: AppIconPickerProps) {
    const {
      icons,
      showDefault = true,
      defaultIcon,
      onChange,
      onError,
      layout = "grid",
      columns = 3,
      apply,
      colorScheme,
      disabled: disabledProp = false,
      renderItem,
      style,
      itemStyle,
      previewStyle,
      labelStyle,
      testID = "app-icon-picker",
    } = props;
    const systemScheme = useColorScheme();
    const themeProp = props.theme;
    const forced = typeof themeProp === "string" ? themeProp : colorScheme;
    const scheme = forced ?? (systemScheme === "dark" ? "dark" : "light");
    const overrides = typeof themeProp === "object" ? themeProp : undefined;
    const theme = useMemo(
      () => ({
        ...(scheme === "dark" ? darkPickerTheme : lightPickerTheme),
        ...overrides,
      }),
      [scheme, overrides],
    );
    const strings = { ...defaultPickerStrings, ...props.strings };
    const previewSize = props.previewSize ?? (layout === "list" ? 44 : 64);

    const icon = useAppIcon();
    const disabled = disabledProp || !icon.supported;

    const items = useMemo(() => {
      const list: AppIconPickerIcon[] = [...icons];
      if (showDefault && !list.some((item) => item.name === DEFAULT_ICON)) {
        list.unshift({
          name: DEFAULT_ICON,
          label: defaultIcon?.label,
          preview: defaultIcon?.preview,
        });
      }
      const available = icon.available as string[];
      return list
        .filter(
          (item) =>
            item.name === DEFAULT_ICON ||
            available.length === 0 ||
            available.includes(item.name),
        )
        .map((item) => ({
          ...item,
          label:
            item.label ??
            (item.name === DEFAULT_ICON
              ? strings.defaultLabel
              : humanizeIconName(item.name)),
        }));
    }, [icons, showDefault, defaultIcon, icon.available, strings.defaultLabel]);

    const { setIcon, selected, pending, pendingApply, loading, error } = icon;
    const select = useCallback(
      async (name: AppIconName) => {
        if (name === selected) return;
        const ok = await setIcon(name, apply ? { apply } : undefined);
        if (ok) onChange?.(name);
      },
      [selected, setIcon, apply, onChange],
    );

    // `setIcon` stores the error in the hook; report each new one once.
    const reported = useRef<IconError | null>(null);
    useEffect(() => {
      if (error && error !== reported.current) {
        reported.current = error;
        onError?.(error);
      }
    }, [error, onError]);

    const pendingNote =
      pending && pendingApply === "nextLaunch"
        ? strings.pendingNextLaunch
        : pending
          ? strings.pendingBackground
          : null;

    const tiles = items.map((item) => {
      const isSelected = !loading && item.name === selected;
      const isPending = !loading && pending !== null && item.name === pending;
      const info: AppIconPickerItemInfo = {
        icon: item,
        selected: isSelected,
        pending: isPending,
        disabled,
        onPress: () => {
          select(item.name);
        },
        theme,
        layout,
      };
      const custom = renderItem?.(info);
      if (custom !== undefined) {
        return (
          <View
            key={item.name}
            style={layout === "grid" ? gridCell(columns) : undefined}
          >
            {custom}
          </View>
        );
      }
      return layout === "list" ? (
        <ListRow
          key={item.name}
          info={info}
          size={previewSize}
          pendingNote={isPending ? pendingNote : null}
          first={item === items[0]}
          testID={`${testID}-${item.name}`}
          itemStyle={itemStyle}
          previewStyle={previewStyle}
          labelStyle={labelStyle}
        />
      ) : (
        <GridTile
          key={item.name}
          info={info}
          size={previewSize}
          columns={columns}
          pendingNote={isPending ? pendingNote : null}
          testID={`${testID}-${item.name}`}
          itemStyle={itemStyle}
          previewStyle={previewStyle}
          labelStyle={labelStyle}
        />
      );
    });

    return (
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={strings.title}
        accessibilityState={{ disabled, busy: icon.changing }}
        testID={testID}
        style={style}
      >
        {layout === "list" ? (
          <View
            style={[
              styles.list,
              { backgroundColor: theme.surface, borderColor: theme.border },
              disabled && styles.disabled,
            ]}
          >
            {tiles}
          </View>
        ) : (
          <View style={[styles.grid, disabled && styles.disabled]}>
            {tiles}
          </View>
        )}
        {layout === "grid" && pendingNote ? (
          <View
            testID={`${testID}-pending`}
            style={[styles.note, { backgroundColor: theme.accentSoft }]}
          >
            <View style={[styles.noteDot, { backgroundColor: theme.accent }]} />
            <Text style={[styles.noteText, { color: theme.accentText }]}>
              {pendingNote}
            </Text>
          </View>
        ) : null}
        {!icon.supported && !loading ? (
          <Text
            testID={`${testID}-unsupported`}
            style={[styles.unsupported, { color: theme.mutedText }]}
          >
            {strings.unsupported}
          </Text>
        ) : null}
      </View>
    );
  };
}

type TileProps = {
  info: AppIconPickerItemInfo;
  size: number;
  pendingNote: string | null;
  testID: string;
  itemStyle?: StyleProp<ViewStyle>;
  previewStyle?: StyleProp<ImageStyle>;
  labelStyle?: StyleProp<TextStyle>;
};

function gridCell(columns: number): StyleProp<ViewStyle> {
  return [styles.cell, { width: `${100 / Math.max(1, columns)}%` }];
}

/** Corner radius of an iOS app icon at this size (about 22.5 %). */
function iconRadius(size: number) {
  return Math.round(size * 0.225);
}

function Preview({
  icon,
  size,
  theme,
  style,
}: {
  icon: AppIconPickerIcon;
  size: number;
  theme: AppIconPickerTheme;
  style?: StyleProp<ImageStyle>;
}) {
  const radius = iconRadius(size);
  const frame = { width: size, height: size, borderRadius: radius };
  return (
    <View style={[frame, styles.previewFrame]}>
      {icon.preview ? (
        <Image
          source={icon.preview}
          style={[frame, style]}
          accessibilityIgnoresInvertColors
        />
      ) : (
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

function CheckBadge({ theme }: { theme: AppIconPickerTheme }) {
  return (
    <View style={[styles.badge, { backgroundColor: theme.accent }]}>
      <View style={[styles.check, { borderColor: theme.onAccent }]} />
    </View>
  );
}

function GridTile({
  info,
  size,
  columns,
  pendingNote,
  testID,
  itemStyle,
  previewStyle,
  labelStyle,
}: TileProps & { columns: number }) {
  const { icon, selected, pending, disabled, theme } = info;
  const ringGap = 4;
  const ringWidth = 2.5;
  const ringRadius = iconRadius(size) + ringGap + ringWidth;
  return (
    <View style={gridCell(columns)}>
      <Pressable
        testID={testID}
        onPress={info.onPress}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityLabel={icon.accessibilityLabel ?? icon.label}
        accessibilityHint={pendingNote ?? undefined}
        accessibilityState={{ checked: selected, disabled }}
        hitSlop={6}
        style={({ pressed }) => [
          styles.tile,
          pressed && !disabled && styles.pressedTile,
          itemStyle,
        ]}
      >
        <View
          style={{
            padding: ringGap,
            borderRadius: ringRadius,
            borderWidth: ringWidth,
            borderColor: selected ? theme.accent : "transparent",
            borderStyle: pending ? "dashed" : "solid",
          }}
        >
          <Preview icon={icon} size={size} theme={theme} style={previewStyle} />
          {selected && !pending ? <CheckBadge theme={theme} /> : null}
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.gridLabel,
            { color: selected ? theme.text : theme.mutedText },
            selected && styles.selectedLabel,
            labelStyle,
          ]}
        >
          {icon.label}
        </Text>
      </Pressable>
    </View>
  );
}

function ListRow({
  info,
  size,
  pendingNote,
  first,
  testID,
  itemStyle,
  previewStyle,
  labelStyle,
}: TileProps & { first: boolean }) {
  const { icon, selected, pending, disabled, theme } = info;
  return (
    <Pressable
      testID={testID}
      onPress={info.onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={icon.accessibilityLabel ?? icon.label}
      accessibilityHint={pendingNote ?? undefined}
      accessibilityState={{ checked: selected, disabled }}
      style={({ pressed }) => [
        styles.row,
        !first && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
        },
        pressed && !disabled && { backgroundColor: theme.accentSoft },
        itemStyle,
      ]}
    >
      <Preview icon={icon} size={size} theme={theme} style={previewStyle} />
      <View style={styles.rowText}>
        <Text
          numberOfLines={1}
          style={[
            styles.rowLabel,
            { color: theme.text },
            selected && styles.selectedLabel,
            labelStyle,
          ]}
        >
          {icon.label}
        </Text>
        {pending && pendingNote ? (
          <Text
            numberOfLines={2}
            style={[styles.rowNote, { color: theme.accentText }]}
          >
            {pendingNote}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          styles.radio,
          {
            borderColor: selected ? theme.accent : theme.border,
            borderStyle: pending ? "dashed" : "solid",
          },
        ]}
      >
        {selected ? (
          <View style={[styles.radioDot, { backgroundColor: theme.accent }]} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    alignItems: "center",
    paddingVertical: 10,
  },
  tile: {
    alignItems: "center",
    minWidth: 44,
    minHeight: 44,
  },
  pressedTile: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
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
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#141B2D",
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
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
    marginTop: 8,
    fontSize: 13,
    letterSpacing: -0.08,
    textAlign: "center",
  },
  selectedLabel: {
    fontWeight: "600",
  },
  list: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 14,
  },
  rowText: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 16,
    letterSpacing: -0.2,
  },
  rowNote: {
    marginTop: 2,
    fontSize: 13,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  note: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    gap: 8,
  },
  noteDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  noteText: {
    fontSize: 13,
    fontWeight: "500",
  },
  unsupported: {
    marginTop: 12,
    fontSize: 13,
    textAlign: "center",
  },
  disabled: {
    opacity: 0.45,
  },
});
