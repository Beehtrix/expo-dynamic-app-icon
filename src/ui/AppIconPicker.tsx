import {
  type ComponentType,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  type ImageStyle,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";

import {
  Badge,
  Check,
  Item,
  Label,
  PendingNote,
  Preview,
  Provider,
  Radio,
  Ring,
  type AppIconPickerLayout,
  type AppIconPickerThemeProp,
  useAppIconPickerContext,
} from "./primitives";
import type { AppIconPickerPreviewShape, AppIconPickerTheme } from "./theme";
import type {
  AppIconPickerIcon,
  AppIconPickerItem,
  UseAppIconPicker,
  UseAppIconPickerOptions,
  UseAppIconPickerResult,
} from "../hooks/useAppIconPicker";

export {
  defaultPickerStrings,
  humanizeIconName,
  type AppIconPickerIcon,
  type AppIconPickerStrings,
} from "../hooks/useAppIconPicker";

/** What `renderItem`, `renderPreview`, `renderBadge` and `renderLabel` get. */
export interface AppIconPickerItemInfo<M = unknown> {
  /** The headless item: state, `select()` and `getItemProps()`. */
  item: AppIconPickerItem<M>;
  /** The icon entry with its resolved label. */
  icon: AppIconPickerIcon<M> & { label: string };
  /** The icon the user chose (it may still be pending). */
  selected: boolean;
  /** The icon is chosen but waits to be applied (Android). */
  pending: boolean;
  disabled: boolean;
  /** `onBeforeChange` is running for this icon. */
  confirming: boolean;
  /** Select this icon (runs `onBeforeChange` first). */
  onPress(): void;
  theme: AppIconPickerTheme;
  layout: AppIconPickerLayout;
  previewSize: number;
  index: number;
}

/** Style overrides for each part of the built-in picker. */
export interface AppIconPickerStyles {
  /** The outer view (the `radiogroup`). */
  container?: StyleProp<ViewStyle>;
  /** The view (or scroll component) that holds the items: the grid, the list card, the carousel. */
  content?: StyleProp<ViewStyle>;
  /** Grid and carousel cell around each item. */
  cell?: StyleProp<ViewStyle>;
  /** The pressable item. */
  item?: StyleProp<ViewStyle>;
  /** The selection ring. */
  ring?: StyleProp<ViewStyle>;
  /** The preview image. */
  preview?: StyleProp<ImageStyle>;
  /** The frame that clips the preview. */
  previewFrame?: StyleProp<ViewStyle>;
  label?: StyleProp<TextStyle>;
  /** The badge slot (or the check badge). */
  badge?: StyleProp<ViewStyle>;
  /** The pending note pill under a grid or carousel. */
  note?: StyleProp<ViewStyle>;
  /** Text of the pending note (pill and list row). */
  noteText?: StyleProp<TextStyle>;
  /** The radio circle of the list layout. */
  radio?: StyleProp<ViewStyle>;
  /** The "can't be changed on this device" text. */
  unsupported?: StyleProp<TextStyle>;
}

type ListPart = ComponentType<any> | ReactElement | null | undefined;

export interface AppIconPickerProps<
  M = unknown,
> extends UseAppIconPickerOptions<M> {
  /** `"grid"` (default), `"list"` or `"horizontal"` (a carousel). */
  layout?: AppIconPickerLayout;
  /** Tiles per row in the grid layout. Default: 3. */
  columns?: number;
  /** Space between grid or carousel cells, in points. Default: rows 20 apart, columns from the cell width. */
  gap?: number;
  /** Edge length of each preview, in points. Default: 64 (grid, carousel), 44 (list). */
  previewSize?: number;
  /** `"squircle"` (default), `"rounded"`, `"circle"`, `"square"` or a corner radius. */
  previewShape?: AppIconPickerPreviewShape;
  /** Force light or dark colours. Default: the system colour scheme. */
  colorScheme?: "light" | "dark";
  /**
   * `"light"` or `"dark"` to force a palette (same as `colorScheme`), or
   * overrides of the active theme: colours at the top level, and `ring`,
   * `radii`, `sizes`, `spacing`, `fonts`, `disabledOpacity`.
   */
  theme?: AppIconPickerThemeProp;
  /** Style overrides per part. */
  styles?: AppIconPickerStyles;
  /** Draw each item yourself. Return `undefined` to use the built-in item. */
  renderItem?(info: AppIconPickerItemInfo<M>): ReactNode;
  /** Replace the preview. Return `undefined` for the built-in one. */
  renderPreview?(info: AppIconPickerItemInfo<M>): ReactNode;
  /**
   * A badge at the preview's corner, for example a lock on premium icons.
   * Return `undefined` for the built-in check (grid, carousel), `null` for none.
   */
  renderBadge?(info: AppIconPickerItemInfo<M>): ReactNode;
  /** Replace the label. Return `undefined` for the built-in one. */
  renderLabel?(info: AppIconPickerItemInfo<M>): ReactNode;
  /**
   * Replace the pending note. `item` is set in the list layout (the note is
   * inside the row). Return `undefined` for the built-in note, `null` for none.
   */
  renderPendingNote?(info: {
    note: string;
    theme: AppIconPickerTheme;
    item?: AppIconPickerItem<M>;
  }): ReactNode;
  /** Shown instead of the items when there are none to show. */
  renderEmpty?(): ReactNode;
  /** Replace the "can't be changed on this device" text. Return `null` to hide it. */
  renderUnsupported?(info: {
    message: string;
    theme: AppIconPickerTheme;
  }): ReactNode;
  /** Shown above the items (inside `ScrollComponent` when you pass one). */
  ListHeaderComponent?: ListPart;
  /** Shown below the items (inside `ScrollComponent` when you pass one). */
  ListFooterComponent?: ListPart;
  /**
   * Render the items with a `FlatList`-compatible component (`FlatList`,
   * `FlashList`, `Animated.FlatList`): it gets `data`, `renderItem`,
   * `keyExtractor`, `numColumns` (grid), `horizontal`, the list parts and
   * `scrollProps`. Default: a plain view (grid, list), which fits inside your
   * own `ScrollView`, or a horizontal `ScrollView` (carousel).
   */
  ScrollComponent?: ComponentType<any>;
  /** Extra props for the scroll component. */
  scrollProps?: Record<string, unknown>;
  /** Extra props for each item's `Pressable` (an object, or a function of the item). */
  itemProps?:
    | Record<string, unknown>
    | ((item: AppIconPickerItem<M>) => Record<string, unknown>);
  style?: StyleProp<ViewStyle>;
  /** Same as `styles.item`. */
  itemStyle?: StyleProp<ViewStyle>;
  /** Same as `styles.preview`. */
  previewStyle?: StyleProp<ImageStyle>;
  /** Same as `styles.label`. */
  labelStyle?: StyleProp<TextStyle>;
}

export interface AppIconPickerRootProps<
  M = unknown,
> extends UseAppIconPickerOptions<M> {
  theme?: AppIconPickerThemeProp;
  colorScheme?: "light" | "dark";
  layout?: AppIconPickerLayout;
  previewSize?: number;
  previewShape?: AppIconPickerPreviewShape;
  style?: StyleProp<ViewStyle>;
  /** Your layout, or a function of the picker (`items`, `state`, `select`). */
  children?: ReactNode | ((picker: UseAppIconPickerResult<M>) => ReactNode);
}

function listPart(part: ListPart): ReactNode {
  if (!part) return null;
  if (isValidElement(part)) return part;
  return createElement(part as ComponentType);
}

/** Build `<AppIconPicker />` and its parts on top of `useAppIconPicker`. */
export function createAppIconPicker(useAppIconPicker: UseAppIconPicker) {
  /**
   * Compose your own picker from the parts: `Root` runs `useAppIconPicker`
   * with its props and draws a `radiogroup` view; put `Item`s inside.
   */
  function Root<M = unknown>(props: AppIconPickerRootProps<M>) {
    const {
      theme,
      colorScheme,
      layout,
      previewSize,
      previewShape,
      style,
      children,
      ...options
    } = props;
    const picker = useAppIconPicker<M>(options);
    return (
      <Provider
        picker={picker}
        theme={theme}
        colorScheme={colorScheme}
        layout={layout}
        previewSize={previewSize}
        previewShape={previewShape}
      >
        <View {...picker.getGroupProps()} style={style}>
          {typeof children === "function" ? children(picker) : children}
        </View>
      </Provider>
    );
  }

  /**
   * A drop-in icon picker: a grid, list or carousel of previews with a
   * selection ring, a pending note on Android, light and dark colours, and
   * screen reader support. Every part can be restyled or replaced.
   */
  function AppIconPicker<M = unknown>(props: AppIconPickerProps<M>) {
    const {
      icons,
      showDefault,
      defaultIcon,
      apply,
      disabled,
      previews,
      meta,
      onBeforeChange,
      onChange,
      onError,
      strings,
      testID,
      layout = "grid",
      previewSize,
      previewShape,
      theme,
      colorScheme,
    } = props;
    const picker = useAppIconPicker<M>({
      icons,
      showDefault,
      defaultIcon,
      apply,
      disabled,
      previews,
      meta,
      onBeforeChange,
      onChange,
      onError,
      strings,
      testID,
    });
    return (
      <Provider
        picker={picker}
        theme={theme}
        colorScheme={colorScheme}
        layout={layout}
        previewSize={previewSize}
        previewShape={previewShape}
      >
        <PickerBody {...props} />
      </Provider>
    );
  }

  return Object.assign(AppIconPicker, {
    Root,
    Provider,
    Item,
    Preview,
    Ring,
    Badge,
    Check,
    Label,
    PendingNote,
    Radio,
  });
}

function PickerBody<M>(props: AppIconPickerProps<M>) {
  const { picker, theme, layout, previewSize } = useAppIconPickerContext<M>();
  const {
    columns = 3,
    gap,
    styles: slots = {},
    renderItem,
    renderPendingNote,
    renderEmpty,
    renderUnsupported,
    ListHeaderComponent,
    ListFooterComponent,
    ScrollComponent,
    scrollProps,
    style,
    testID = "app-icon-picker",
  } = props;
  const { items, state, strings } = picker;
  const off = state.disabled;
  const dim = off ? { opacity: theme.disabledOpacity } : null;

  const cellStyle: StyleProp<ViewStyle> =
    layout === "horizontal"
      ? [
          styles.cell,
          {
            paddingVertical: theme.spacing.cell,
            paddingHorizontal: (gap ?? 12) / 2,
            width: previewSize + 2 * (theme.ring.gap + theme.ring.width) + 24,
          },
          slots.cell,
        ]
      : layout === "grid"
        ? [
            styles.cell,
            { paddingVertical: theme.spacing.cell },
            { width: `${100 / Math.max(1, columns)}%` },
            gap !== undefined && {
              paddingVertical: gap / 2,
              paddingHorizontal: gap / 2,
            },
            slots.cell,
          ]
        : undefined;

  const renderOne = (item: AppIconPickerItem<M>) => {
    const info = itemInfo(item, theme, layout, previewSize);
    const custom = renderItem?.(info);
    if (custom !== undefined) {
      return (
        <View key={item.name} style={cellStyle}>
          {custom}
        </View>
      );
    }
    return layout === "list" ? (
      <ListRow key={item.name} info={info} {...props} />
    ) : (
      <View key={item.name} style={cellStyle}>
        <Tile info={info} {...props} />
      </View>
    );
  };

  const noteNode =
    layout !== "list" && state.pendingNote
      ? pendingNoteNode(
          renderPendingNote?.({ note: state.pendingNote, theme }),
          <PendingNote
            testID={`${testID}-pending`}
            style={slots.note}
            textStyle={slots.noteText}
          />,
        )
      : null;

  let unsupported: ReactNode = null;
  if (!state.supported && !state.loading) {
    const custom = renderUnsupported?.({ message: strings.unsupported, theme });
    unsupported =
      custom !== undefined ? (
        custom
      ) : (
        <Text
          testID={`${testID}-unsupported`}
          style={[
            styles.unsupported,
            theme.fonts.small,
            { marginTop: theme.spacing.note, color: theme.mutedText },
            slots.unsupported,
          ]}
        >
          {strings.unsupported}
        </Text>
      );
  }

  const contentStyle: StyleProp<ViewStyle> =
    layout === "list"
      ? [
          styles.list,
          {
            borderRadius: theme.radii.list,
            backgroundColor: theme.surface,
            borderColor: theme.border,
          },
          dim,
          slots.content,
        ]
      : layout === "grid"
        ? [
            // A FlatList lays out its own rows (`numColumns`).
            !ScrollComponent && styles.grid,
            gap !== undefined && { marginHorizontal: -gap / 2 },
            dim,
            slots.content,
          ]
        : [dim, slots.content];

  let content: ReactNode;
  if (ScrollComponent) {
    content = (
      <ScrollComponent
        key={layout === "grid" ? `grid-${columns}` : layout}
        data={items}
        keyExtractor={(item: AppIconPickerItem<M>) => item.name}
        renderItem={({ item }: { item: AppIconPickerItem<M> }) =>
          renderOne(item)
        }
        extraData={state}
        numColumns={layout === "grid" ? columns : undefined}
        horizontal={layout === "horizontal" ? true : undefined}
        showsHorizontalScrollIndicator={
          layout === "horizontal" ? false : undefined
        }
        ListHeaderComponent={ListHeaderComponent}
        ListFooterComponent={ListFooterComponent}
        ListEmptyComponent={
          renderEmpty ? () => <>{renderEmpty()}</> : undefined
        }
        style={contentStyle}
        {...scrollProps}
      />
    );
  } else {
    const body =
      items.length === 0 ? (renderEmpty?.() ?? null) : items.map(renderOne);
    content = (
      <>
        {listPart(ListHeaderComponent)}
        {items.length === 0 ? (
          body
        ) : layout === "horizontal" ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={contentStyle}
            {...scrollProps}
          >
            {body}
          </ScrollView>
        ) : (
          <View style={contentStyle}>{body}</View>
        )}
      </>
    );
  }

  return (
    <View {...picker.getGroupProps()} style={[style, slots.container]}>
      {content}
      {noteNode}
      {unsupported}
      {ScrollComponent ? null : listPart(ListFooterComponent)}
    </View>
  );
}

function pendingNoteNode(custom: ReactNode, fallback: ReactNode): ReactNode {
  return custom !== undefined ? custom : fallback;
}

function itemInfo<M>(
  item: AppIconPickerItem<M>,
  theme: AppIconPickerTheme,
  layout: AppIconPickerLayout,
  previewSize: number,
): AppIconPickerItemInfo<M> {
  return {
    item,
    icon: {
      name: item.name,
      label: item.label,
      preview: item.preview,
      accessibilityLabel: item.accessibilityLabel,
      meta: item.meta,
    },
    selected: item.selected,
    pending: item.pending,
    disabled: item.disabled,
    confirming: item.confirming,
    onPress: () => {
      if (!item.disabled) item.select();
    },
    theme,
    layout,
    previewSize,
    index: item.index,
  };
}

type PartProps<M> = AppIconPickerProps<M> & { info: AppIconPickerItemInfo<M> };

function extraItemProps<M>(props: PartProps<M>) {
  const { itemProps, info } = props;
  return typeof itemProps === "function" ? itemProps(info.item) : itemProps;
}

function badgeNode<M>(props: PartProps<M>, builtIn: boolean): ReactNode {
  const custom = props.renderBadge?.(props.info);
  if (custom === undefined) {
    return builtIn ? <Badge style={props.styles?.badge} /> : null;
  }
  if (custom === null || custom === false) return null;
  return <Badge style={props.styles?.badge}>{custom}</Badge>;
}

function previewNode<M>(props: PartProps<M>): ReactNode {
  const custom = props.renderPreview?.(props.info);
  if (custom !== undefined) return custom;
  return (
    <Preview
      style={[props.previewStyle, props.styles?.preview]}
      frameStyle={props.styles?.previewFrame}
    />
  );
}

function labelNode<M>(props: PartProps<M>): ReactNode {
  const custom = props.renderLabel?.(props.info);
  if (custom !== undefined) return custom;
  return <Label style={[props.labelStyle, props.styles?.label]} />;
}

/** Grid and carousel tile: ring, preview, badge, label. */
function Tile<M>(props: PartProps<M>) {
  const { info, itemStyle, styles: slots } = props;
  const { item, theme } = info;
  const { picker } = useAppIconPickerContext<M>();
  const itemOff = item.disabled && !picker.state.disabled;
  return (
    <Item
      item={item}
      hitSlop={6}
      style={({ pressed }) => [
        styles.tile,
        pressed && !item.disabled && styles.pressedTile,
        itemOff && { opacity: theme.disabledOpacity },
        slots?.item,
        itemStyle,
      ]}
      {...extraItemProps(props)}
    >
      <Ring style={slots?.ring}>
        {previewNode(props)}
        {badgeNode(props, true)}
      </Ring>
      {labelNode(props)}
    </Item>
  );
}

/** List row: preview, label with the pending line, radio. */
function ListRow<M>(props: PartProps<M>) {
  const { info, itemStyle, styles: slots, renderPendingNote } = props;
  const { item, theme } = info;
  const { picker } = useAppIconPickerContext<M>();
  const itemOff = item.disabled && !picker.state.disabled;
  const badge = badgeNode(props, false);
  const note = picker.state.pendingNote;
  return (
    <Item
      item={item}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: theme.sizes.rowMinHeight,
          paddingHorizontal: theme.spacing.rowX,
          paddingVertical: theme.spacing.rowY,
          gap: theme.spacing.rowGap,
        },
        item.index > 0 && {
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.border,
        },
        pressed && !item.disabled && { backgroundColor: theme.accentSoft },
        itemOff && { opacity: theme.disabledOpacity },
        slots?.item,
        itemStyle,
      ]}
      {...extraItemProps(props)}
    >
      {badge ? (
        <View>
          {previewNode(props)}
          {badge}
        </View>
      ) : (
        previewNode(props)
      )}
      <View style={styles.rowText}>
        {labelNode(props)}
        {item.pending && note
          ? pendingNoteNode(
              renderPendingNote?.({ note, theme, item }),
              <PendingNote variant="inline" textStyle={slots?.noteText} />,
            )
          : null}
      </View>
      <Radio style={slots?.radio} />
    </Item>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  cell: {
    alignItems: "center",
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
  list: {
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  rowText: {
    flex: 1,
  },
  unsupported: {
    textAlign: "center",
  },
});
