import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AccessibilityState,
  GestureResponderEvent,
  ImageSourcePropType,
} from "react-native";

import type { IconError } from "../errors";
import { DEFAULT_ICON } from "../shared";
import type { AppIconName, ApplyMode, IconName, IconState } from "../types";
import type { UseAppIcon } from "./useAppIcon";

/** One icon to offer in a picker. */
export interface AppIconPickerIcon<M = unknown> {
  /** An icon name from your config, or `"DEFAULT"` for the primary icon. */
  name: IconName | "DEFAULT";
  /** Display name. Default: the name, in sentence case (`dark_mode` -> "Dark mode"). */
  label?: string;
  /** A picture of the icon, for example `require("./assets/icons/sunset.png")`. */
  preview?: ImageSourcePropType;
  /** Screen reader label. Default: `label`. */
  accessibilityLabel?: string;
  /**
   * The item cannot be chosen: it is not pressable and `select` ignores it.
   * For locked (premium) icons that should open a paywall on press, leave
   * this off and use `meta` + `onBeforeChange` instead.
   */
  disabled?: boolean;
  /** Anything you want back on the item, for example `{ locked: true }`. Wins over the `meta` option. */
  meta?: M;
}

/** A value per icon name: a map, or a function of the name. */
export type AppIconPickerPerIcon<T> =
  | Partial<Record<AppIconName, T>>
  | ((name: AppIconName) => T | undefined);

/** Where a preview comes from when an icon has none: a map of names, or a resolver. */
export type AppIconPickerPreviews = AppIconPickerPerIcon<ImageSourcePropType>;

/** What `onBeforeChange` gets besides the name. */
export interface AppIconPickerChangeContext<M = unknown> {
  /** The item that was pressed (or selected by name). */
  item: AppIconPickerItem<M>;
  /** `item.meta`. */
  meta: M | undefined;
  /** The icon chosen before this change. */
  previous: AppIconName;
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

/**
 * Return `false` (or resolve `false`) to cancel the change. Anything else
 * lets it go ahead. A throw or a rejected promise also cancels.
 */
export type AppIconPickerBeforeChange<M = unknown> = (
  name: AppIconName,
  context: AppIconPickerChangeContext<M>,
) => boolean | void | Promise<boolean | void>;

export interface UseAppIconPickerOptions<M = unknown> {
  /**
   * The icons to offer, in order: entries, or bare names. Icons not built
   * for this platform are left out. Default: every icon built into the app,
   * in config order.
   */
  icons?: readonly (AppIconPickerIcon<M> | IconName | "DEFAULT")[];
  /**
   * Put an item for the primary icon in front of `icons` (unless `icons`
   * already has a `"DEFAULT"` entry). Default: `true`.
   */
  showDefault?: boolean;
  /** Label, preview and meta of the primary icon item. */
  defaultIcon?: Omit<AppIconPickerIcon<M>, "name">;
  /** Passed to `setAppIcon` (Android only). Default: the native default, `"background"`. */
  apply?: ApplyMode;
  /**
   * `true` disables every item; a function disables single icons (it gets
   * the name and the item's `meta`). An icon's own `disabled` also counts.
   */
  disabled?: boolean | ((name: AppIconName, meta: M | undefined) => boolean);
  /**
   * Previews for icons without their own `preview`: a map of names, or a
   * function that returns a source (or `undefined` for none).
   */
  previews?: AppIconPickerPreviews;
  /** `meta` for each icon (a map, or a function of the name). An icon's own `meta` wins. */
  meta?: AppIconPickerPerIcon<M>;
  /**
   * Runs after a press and before the icon changes. Return `false` to cancel:
   * this is the place for locked or premium icons (open your paywall, resolve
   * `true` after a purchase) and for confirm dialogs. Not called for the icon
   * that is already selected or for disabled items.
   */
  onBeforeChange?: AppIconPickerBeforeChange<M>;
  /** Called after the icon was changed (or queued, on Android). */
  onChange?(name: AppIconName, item: AppIconPickerItem<M>): void;
  /** Called when a change fails. The selection rolls back on its own. */
  onError?(error: IconError): void;
  /** Override the texts (for example to translate them). */
  strings?: Partial<AppIconPickerStrings>;
  /** Prefix of the test ids: the group gets it, each item `${testID}-${name}`. Default: `"app-icon-picker"`. */
  testID?: string;
}

/** Props for a pressable item (`Pressable`, `TouchableOpacity`, or your own). */
export interface AppIconPickerItemProps {
  testID: string;
  onPress: (event?: GestureResponderEvent) => void;
  disabled: boolean;
  accessible: true;
  accessibilityRole: "radio";
  accessibilityLabel: string;
  accessibilityHint: string | undefined;
  accessibilityState: AccessibilityState;
  [key: string]: unknown;
}

/** Props for the element around the items. Not `accessible`, so screen readers still reach each item. */
export interface AppIconPickerGroupProps {
  testID: string;
  accessibilityRole: "radiogroup";
  accessibilityLabel: string;
  accessibilityState: AccessibilityState;
  [key: string]: unknown;
}

export interface AppIconPickerItem<M = unknown> {
  name: AppIconName;
  /** `label`, or the name in sentence case. */
  label: string;
  preview: ImageSourcePropType | undefined;
  accessibilityLabel: string;
  meta: M | undefined;
  /** Position in `items`. */
  index: number;
  /** The icon the user chose (the pending one on Android, else the current one). */
  selected: boolean;
  /** The icon the home screen shows now. */
  current: boolean;
  /** Chosen, but waiting to be applied (Android). */
  pending: boolean;
  /** `onBeforeChange` is running for this item (your paywall or dialog is open). */
  confirming: boolean;
  /** The item's own `disabled`, the `disabled` option, or no icon support on this device. */
  disabled: boolean;
  /** Choose this icon: runs `onBeforeChange`, then changes the icon. See `select`. */
  select(): Promise<boolean>;
  /**
   * Props for the element that represents this item: radio role and state,
   * label, pending hint, `onPress`, `disabled` and `testID`. Your overrides
   * are merged in: `onPress` runs before the picker's, `accessibilityState`
   * is merged, everything else replaces the default.
   */
  getItemProps(overrides?: Record<string, unknown>): AppIconPickerItemProps;
}

export interface AppIconPickerState extends IconState {
  /** `false` where the icon cannot change (Expo Go, Mac Catalyst, no plugin setup). */
  supported: boolean;
  /** `true` until the first icon state has been read. */
  loading: boolean;
  /** `true` while the icon is being changed. */
  changing: boolean;
  /** The icon whose `onBeforeChange` is running, or `null`. */
  confirming: AppIconName | null;
  /** Every item is disabled (`disabled: true` or no icon support). */
  disabled: boolean;
  /** The error of the last failed change, cleared by the next success. */
  error: IconError | null;
  /** The text for a waiting Android change ("Applies when you leave the app"), or `null`. */
  pendingNote: string | null;
}

export interface UseAppIconPickerResult<M = unknown> {
  /** The items to draw, in order. */
  items: AppIconPickerItem<M>[];
  /** `item.getItemProps(overrides)`, for render callbacks that only get the item. */
  getItemProps(
    item: AppIconPickerItem<M>,
    overrides?: Record<string, unknown>,
  ): AppIconPickerItemProps;
  state: AppIconPickerState;
  /** The resolved texts (defaults merged with `strings`). */
  strings: AppIconPickerStrings;
  /** Props for the element around the items (`radiogroup`). */
  getGroupProps(overrides?: Record<string, unknown>): AppIconPickerGroupProps;
  /**
   * Choose an icon by name: runs `onBeforeChange`, then changes the icon and
   * calls `onChange`. Resolves `true` when the icon is (now) the selected one,
   * `false` when the change was cancelled, failed, disabled, or replaced by a
   * newer `select`. Never rejects.
   */
  select(name: AppIconName): Promise<boolean>;
  /** `select("DEFAULT")`. */
  reset(): Promise<boolean>;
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

type Entry<M> = AppIconPickerIcon<M> & { label: string };

function perIcon<T>(
  source: AppIconPickerPerIcon<T> | undefined,
  name: AppIconName,
): T | undefined {
  if (!source) return undefined;
  return typeof source === "function"
    ? source(name)
    : (source as Partial<Record<string, T>>)[name];
}

/** Defaults of the package, used after the options. */
export interface AppIconPickerDefaults {
  /** Preview of an icon that has none from `icon.preview` or `previews`. */
  preview?(name: AppIconName): ImageSourcePropType | undefined;
}

/** Build `useAppIconPicker` on top of `useAppIcon`. */
export function createUseAppIconPicker(
  useAppIcon: UseAppIcon,
  defaults: AppIconPickerDefaults = {},
) {
  /**
   * A headless icon picker: the items to draw with their state and
   * accessibility props, and `select` with an `onBeforeChange` gate. No UI:
   * draw it with any components (a `FlatList`, a grid, a carousel).
   */
  return function useAppIconPicker<M = unknown>(
    options: UseAppIconPickerOptions<M> = {},
  ): UseAppIconPickerResult<M> {
    const {
      icons,
      showDefault = true,
      defaultIcon,
      disabled: disabledOption = false,
      previews,
      meta: metaOption,
      testID = "app-icon-picker",
    } = options;
    const icon = useAppIcon();
    const [confirming, setConfirming] = useState<AppIconName | null>(null);

    const stringsOption = options.strings;
    const strings = useMemo(
      () => ({ ...defaultPickerStrings, ...stringsOption }),
      // Inline objects are common; compare the texts, not the object.

      [JSON.stringify(stringsOption ?? null)],
    );

    // Callbacks are read through a ref, so inline functions do not rebuild
    // `select` on every render.
    const latest = useRef(options);
    latest.current = options;

    const available = icon.available as string[];
    const groupDisabled = disabledOption === true || !icon.supported;
    const disabledFn =
      typeof disabledOption === "function" ? disabledOption : undefined;

    /** Fill in label, preview and meta of one entry. */
    const resolve = (raw: AppIconPickerIcon<M>): Entry<M> => {
      const base = raw.name === DEFAULT_ICON ? { ...defaultIcon, ...raw } : raw;
      const meta = base.meta ?? perIcon(metaOption, base.name);
      return {
        ...base,
        label:
          base.label ??
          (base.name === DEFAULT_ICON
            ? strings.defaultLabel
            : humanizeIconName(base.name)),
        preview:
          base.preview ??
          perIcon(previews, base.name) ??
          defaults.preview?.(base.name),
        meta,
        disabled:
          base.disabled === true ||
          (disabledFn ? disabledFn(base.name, meta) === true : false),
      };
    };

    const list: AppIconPickerIcon<M>[] = (
      icons ?? (available as IconName[])
    ).map((entry) => (typeof entry === "string" ? { name: entry } : entry));
    if (showDefault && !list.some((entry) => entry.name === DEFAULT_ICON)) {
      list.unshift({ name: DEFAULT_ICON });
    }
    const entries = list
      .filter(
        (entry) =>
          entry.name === DEFAULT_ICON ||
          available.length === 0 ||
          available.includes(entry.name),
      )
      .map(resolve);

    const { loading, selected, current, pending, pendingApply } = icon;

    const pendingNote =
      pending && pendingApply === "nextLaunch"
        ? strings.pendingNextLaunch
        : pending
          ? strings.pendingBackground
          : null;

    // Everything `select` reads, kept fresh without changing its identity.
    const snapshot = useRef({ entries, selected, groupDisabled, resolve });
    snapshot.current = { entries, selected, groupDisabled, resolve };
    const setIconRef = useRef(icon.setIcon);
    setIconRef.current = icon.setIcon;
    const requestId = useRef(0);
    const mounted = useRef(true);
    useEffect(() => {
      mounted.current = true;
      return () => {
        mounted.current = false;
      };
    }, []);

    const toItemRef = useRef<
      (entry: Entry<M>, index: number) => AppIconPickerItem<M>
    >(null as never);

    const select = useCallback(async (name: AppIconName): Promise<boolean> => {
      const {
        entries: known,
        selected: chosen,
        groupDisabled: off,
        resolve: fill,
      } = snapshot.current;
      if (off) return false;
      const index = known.findIndex((entry) => entry.name === name);
      // An icon that is not in the list can still be selected by name.
      const entry = index >= 0 ? known[index]! : fill({ name });
      if (entry.disabled) return false;
      if (name === chosen) return true;

      const id = ++requestId.current;
      const item = toItemRef.current(entry, index);
      const guard = latest.current.onBeforeChange;
      if (guard) {
        setConfirming(name);
        let allowed: boolean | void;
        try {
          allowed = await guard(name, {
            item,
            meta: item.meta,
            previous: chosen,
          });
        } catch {
          allowed = false;
        }
        const stale = !mounted.current || id !== requestId.current;
        if (mounted.current && id === requestId.current) setConfirming(null);
        if (stale || allowed === false) return false;
      }

      const mode = latest.current.apply;
      const ok = await setIconRef.current(
        name,
        mode ? { apply: mode } : undefined,
      );
      if (ok && mounted.current) {
        // Keep the promise from rejecting: a throwing `onChange` is the app's bug.
        try {
          latest.current.onChange?.(name, item);
        } catch (error) {
          console.error(error);
        }
      }
      return ok;
    }, []);

    const reset = useCallback(() => select(DEFAULT_ICON), [select]);

    // `setIcon` stores the error in the hook; report each new one once.
    const { error } = icon;
    const reported = useRef<IconError | null>(null);
    useEffect(() => {
      if (error && error !== reported.current) {
        reported.current = error;
        latest.current.onError?.(error);
      }
    }, [error]);

    const toItem = (entry: Entry<M>, index: number): AppIconPickerItem<M> => {
      const isSelected = !loading && entry.name === selected;
      const isPending = !loading && pending !== null && entry.name === pending;
      const isDisabled = groupDisabled || entry.disabled === true;
      const isConfirming = confirming === entry.name;
      const accessibilityLabel = entry.accessibilityLabel ?? entry.label;
      const itemSelect = () => select(entry.name);
      return {
        name: entry.name,
        label: entry.label,
        preview: entry.preview,
        accessibilityLabel,
        meta: entry.meta,
        index,
        selected: isSelected,
        current: !loading && entry.name === current,
        pending: isPending,
        confirming: isConfirming,
        disabled: isDisabled,
        select: itemSelect,
        getItemProps(overrides = {}) {
          const {
            onPress: userOnPress,
            accessibilityState: userState,
            ...rest
          } = overrides as {
            onPress?: (event?: GestureResponderEvent) => void;
            accessibilityState?: AccessibilityState;
          };
          return {
            testID: `${testID}-${entry.name}`,
            disabled: isDisabled,
            accessible: true,
            accessibilityRole: "radio",
            accessibilityLabel,
            accessibilityHint: isPending
              ? (pendingNote ?? undefined)
              : undefined,
            ...rest,
            accessibilityState: {
              checked: isSelected,
              disabled: isDisabled,
              ...(isConfirming ? { busy: true } : null),
              ...userState,
            },
            onPress: (event?: GestureResponderEvent) => {
              userOnPress?.(event);
              if (isDisabled) return;
              itemSelect();
            },
          };
        },
      };
    };
    toItemRef.current = toItem;

    const items = entries.map(toItem);

    const state: AppIconPickerState = {
      current,
      pending,
      pendingApply,
      selected,
      supported: icon.supported,
      loading,
      changing: icon.changing,
      confirming,
      disabled: groupDisabled,
      error,
      pendingNote,
    };

    const getGroupProps = (overrides: Record<string, unknown> = {}) => {
      const { accessibilityState: userState, ...rest } = overrides as {
        accessibilityState?: AccessibilityState;
      };
      return {
        testID,
        accessibilityRole: "radiogroup" as const,
        accessibilityLabel: strings.title,
        ...rest,
        accessibilityState: {
          disabled: groupDisabled,
          busy: icon.changing,
          ...userState,
        },
      };
    };

    const getItemProps = (
      item: AppIconPickerItem<M>,
      overrides?: Record<string, unknown>,
    ) => item.getItemProps(overrides);

    return {
      items,
      state,
      strings,
      getGroupProps,
      getItemProps,
      select,
      reset,
    };
  };
}

export type UseAppIconPicker = ReturnType<typeof createUseAppIconPicker>;
