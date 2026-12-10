// Customising <AppIconPicker />: render slots, layouts, theme tokens, the
// parts (AppIconPicker.Root / .Item / ...), and the recipes in docs/picker.md.
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { type ReactNode, useState } from "react";
import {
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import {
  AppIconPicker,
  useAppIconPicker,
  useAppIconPickerItem,
} from "../mockExtras";
import { darkPickerTheme, lightPickerTheme, previewRadius } from "../ui/theme";

const preview = { uri: "https://example.com/icon.png" };
const icons = [
  { name: "sunset", label: "Sunset", preview },
  { name: "midnight", preview },
  { name: "gold", preview, meta: { premium: true } },
] as const;

beforeEach(() => {
  mockAppIconState.reset({
    available: ["sunset", "midnight", "gold"],
    current: "sunset",
  });
});

type Node = { type: unknown; props: { style?: unknown } };
const flat = (node: Node): Record<string, unknown> =>
  StyleSheet.flatten(node.props.style as never) ?? {};

async function ready(id = "app-icon-picker-sunset") {
  await waitFor(() => expect(screen.getByTestId(id)).toBeChecked());
}

describe("render slots", () => {
  it("renderBadge: a node replaces the check, null hides it, undefined keeps it", async () => {
    render(
      <AppIconPicker
        icons={icons}
        renderBadge={({ item }) =>
          item.meta?.premium ? (
            <Text testID={`lock-${item.name}`}>lock</Text>
          ) : item.name === "midnight" ? null : undefined
        }
      />,
    );
    await ready();
    expect(screen.getByTestId("lock-gold")).toBeTruthy();
    expect(screen.queryByTestId("lock-sunset")).toBeNull();
    // The built-in check stays on the selected (sunset) tile.
    const sunset = screen.getByTestId("app-icon-picker-sunset");
    expect(
      sunset.findAll(
        (node: Node) =>
          typeof node.type === "string" &&
          flat(node).backgroundColor === lightPickerTheme.accent,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("renderPreview and renderLabel replace their parts, with the item info", async () => {
    const renderPreview = jest.fn(({ item, previewSize }) => (
      <View testID={`pv-${item.name}`} style={{ width: previewSize }} />
    ));
    render(
      <AppIconPicker
        icons={icons}
        previewSize={50}
        renderPreview={renderPreview}
        renderLabel={({ item, selected }) =>
          item.name === "gold" ? (
            <Text>{`${item.label}${selected ? " *" : ""} PRO`}</Text>
          ) : undefined
        }
      />,
    );
    await ready();
    expect(flat(screen.getByTestId("pv-gold")).width).toBe(50);
    expect(screen.getByText("Gold PRO")).toBeTruthy();
    expect(screen.getByText("Midnight")).toBeTruthy();
    expect(renderPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        layout: "grid",
        theme: lightPickerTheme,
        icon: expect.objectContaining({
          name: "gold",
          meta: { premium: true },
        }),
      }),
    );
  });

  it("renderPendingNote replaces or hides the note", async () => {
    mockAppIconState.reset({
      available: ["sunset", "midnight", "gold"],
      current: "sunset",
      platform: "android",
    });
    const { rerender } = render(
      <AppIconPicker
        icons={icons}
        renderPendingNote={({ note }) => <Text testID="my-note">{note}!</Text>}
      />,
    );
    await ready();
    await act(async () => {
      fireEvent.press(screen.getByTestId("app-icon-picker-gold"));
    });
    expect(
      await screen.findByText("Applies when you leave the app!"),
    ).toBeTruthy();
    expect(screen.queryByTestId("app-icon-picker-pending")).toBeNull();
    rerender(<AppIconPicker icons={icons} renderPendingNote={() => null} />);
    expect(screen.queryByTestId("my-note")).toBeNull();
    expect(screen.queryByTestId("app-icon-picker-pending")).toBeNull();
  });

  it("renderUnsupported and renderEmpty", async () => {
    mockAppIconState.reset({ available: ["sunset"], supported: false });
    render(
      <AppIconPicker
        icons={[]}
        showDefault={false}
        renderEmpty={() => <Text>No icons</Text>}
        renderUnsupported={({ message }) => <Text>{`(${message})`}</Text>}
      />,
    );
    expect(await screen.findByText("No icons")).toBeTruthy();
    expect(
      screen.getByText("(The app icon can't be changed on this device)"),
    ).toBeTruthy();
  });

  it("ListHeaderComponent and ListFooterComponent wrap the items", async () => {
    render(
      <AppIconPicker
        icons={icons}
        ListHeaderComponent={<Text>Header</Text>}
        ListFooterComponent={() => <Text>Footer</Text>}
      />,
    );
    await ready();
    expect(screen.getByText("Header")).toBeTruthy();
    expect(screen.getByText("Footer")).toBeTruthy();
  });

  it("styles overrides each part and itemProps reaches each Pressable", async () => {
    const onLongPress = jest.fn();
    render(
      <AppIconPicker
        icons={icons}
        styles={{
          container: { padding: 3 },
          item: { margin: 2 },
          label: { color: "red" },
        }}
        itemProps={(item) => ({ onLongPress: () => onLongPress(item.name) })}
      />,
    );
    await ready();
    expect(flat(screen.getByTestId("app-icon-picker"))).toMatchObject({
      padding: 3,
    });
    expect(flat(screen.getByTestId("app-icon-picker-gold"))).toMatchObject({
      margin: 2,
    });
    expect(flat(screen.getByText("Gold"))).toMatchObject({ color: "red" });
    fireEvent(screen.getByTestId("app-icon-picker-gold"), "longPress");
    expect(onLongPress).toHaveBeenCalledWith("gold");
  });
});

describe("layouts and tokens", () => {
  it("horizontal: a carousel in a horizontal ScrollView", async () => {
    render(<AppIconPicker icons={icons} layout="horizontal" />);
    await ready();
    const scroll = screen.UNSAFE_getByType(ScrollView);
    expect(scroll.props.horizontal).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });

  it("renders through a FlatList-like ScrollComponent in every layout", async () => {
    for (const layout of ["grid", "list", "horizontal"] as const) {
      const { unmount } = render(
        <AppIconPicker
          icons={icons}
          layout={layout}
          columns={2}
          ScrollComponent={FlatList}
          scrollProps={{ testID: "flat" }}
          ListHeaderComponent={<Text>Head</Text>}
        />,
      );
      await ready();
      const list = screen.UNSAFE_getByType(FlatList);
      expect(list.props.numColumns).toBe(layout === "grid" ? 2 : undefined);
      expect(list.props.horizontal).toBe(
        layout === "horizontal" ? true : undefined,
      );
      // The grid's own wrapping is left to the FlatList.
      expect(flat(screen.getByTestId("flat")).flexWrap).toBeUndefined();
      expect(screen.getAllByRole("radio")).toHaveLength(4);
      expect(screen.getByText("Head")).toBeTruthy();
      unmount();
    }
  });

  it("previewShape sets the corner radius", async () => {
    for (const [shape, radius] of [
      ["circle", 32],
      ["square", 0],
      ["rounded", lightPickerTheme.radii.preview],
      [20, 20],
    ] as const) {
      const { unmount } = render(
        <AppIconPicker
          icons={icons}
          previewShape={shape}
          renderBadge={() => null}
        />,
      );
      await ready();
      const image = screen.UNSAFE_getAllByType(
        require("react-native").Image,
      )[0]!;
      expect(flat(image).borderRadius).toBe(radius);
      unmount();
    }
    expect(previewRadius(64)).toBe(14);
  });

  it("theme tokens: nested groups merge, light/dark get their own colours", async () => {
    const theme = {
      ring: { width: 4 },
      fonts: { label: { fontFamily: "Inter" } },
      light: { accent: "#FF0000" },
      dark: { accent: "#00FF00" },
    };
    const { rerender } = render(
      <AppIconPicker icons={icons} theme={theme} colorScheme="light" />,
    );
    await ready();
    const ringOf = () =>
      screen
        .getByTestId("app-icon-picker-sunset")
        .findAll(
          (node: Node) =>
            typeof node.type === "string" && flat(node).borderWidth === 4,
        )[0]!;
    expect(flat(ringOf())).toMatchObject({
      borderColor: "#FF0000",
      padding: lightPickerTheme.ring.gap,
    });
    expect(flat(screen.getByText("Midnight"))).toMatchObject({
      fontFamily: "Inter",
      fontSize: 13,
    });
    rerender(<AppIconPicker icons={icons} theme={theme} colorScheme="dark" />);
    expect(flat(ringOf()).borderColor).toBe("#00FF00");
    expect(flat(screen.getByText("Midnight")).color).toBe(
      darkPickerTheme.mutedText,
    );
  });
});

describe("parts", () => {
  it("Root + Item + parts build a custom layout with radio semantics", async () => {
    const onChange = jest.fn();
    render(
      <AppIconPicker.Root icons={icons} onChange={onChange} testID="cards">
        {({ items }) =>
          items.map((item) => (
            <AppIconPicker.Item key={item.name} item={item}>
              <AppIconPicker.Ring>
                <AppIconPicker.Preview size={40} shape="circle" />
                <AppIconPicker.Badge />
              </AppIconPicker.Ring>
              <AppIconPicker.Label />
              <AppIconPicker.PendingNote />
            </AppIconPicker.Item>
          ))
        }
      </AppIconPicker.Root>,
    );
    await ready("cards-sunset");
    expect(screen.getByTestId("cards").props.accessibilityRole).toBe(
      "radiogroup",
    );
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    await act(async () => {
      fireEvent.press(screen.getByTestId("cards-gold"));
    });
    await waitFor(() => expect(screen.getByTestId("cards-gold")).toBeChecked());
    expect(onChange).toHaveBeenCalledWith("gold", expect.anything());
  });

  it("Provider shares a hook result with parts (headless + FlatList)", async () => {
    function Headless() {
      const picker = useAppIconPicker({ icons });
      return (
        <AppIconPicker.Provider picker={picker} layout="list">
          <FlatList
            {...picker.getGroupProps()}
            data={picker.items}
            keyExtractor={(item) => item.name}
            renderItem={({ item }) => (
              <AppIconPicker.Item item={item}>
                <AppIconPicker.Label />
                <AppIconPicker.Radio />
              </AppIconPicker.Item>
            )}
          />
        </AppIconPicker.Provider>
      );
    }
    render(<Headless />);
    await ready();
    expect(screen.getByText("Sunset")).toBeTruthy();
    // `layout="list"` makes the label a row label (16 pt).
    expect(flat(screen.getByText("Sunset")).fontSize).toBe(16);
  });

  it("useAppIconPickerItem reads the item; parts outside Root throw", async () => {
    function Tag() {
      const item = useAppIconPickerItem<{ premium?: boolean }>();
      return item.meta?.premium ? <Text>PRO</Text> : null;
    }
    render(
      <AppIconPicker.Root icons={icons}>
        {({ items }) =>
          items.map((item) => (
            <AppIconPicker.Item key={item.name} item={item}>
              <Tag />
            </AppIconPicker.Item>
          ))
        }
      </AppIconPicker.Root>,
    );
    await ready();
    expect(screen.getAllByText("PRO")).toHaveLength(1);

    jest.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<AppIconPicker.Label />)).toThrow(
      /inside <AppIconPicker.Root>/,
    );
    jest.restoreAllMocks();
  });
});

describe("accessibility", () => {
  it("items are radios with checked, disabled and busy state", async () => {
    let confirm!: (ok: boolean) => void;
    render(
      <AppIconPicker
        icons={icons}
        disabled={(name) => name === "midnight"}
        onBeforeChange={() => new Promise<boolean>((res) => (confirm = res))}
      />,
    );
    await ready();
    expect(screen.getByTestId("app-icon-picker-midnight")).toBeDisabled();
    expect(screen.getByTestId("app-icon-picker-gold")).not.toBeChecked();
    await act(async () => {
      fireEvent.press(screen.getByTestId("app-icon-picker-gold"));
    });
    expect(screen.getByTestId("app-icon-picker-gold")).toBeBusy();
    await act(async () => {
      confirm(true);
    });
    await waitFor(() =>
      expect(screen.getByTestId("app-icon-picker-gold")).toBeChecked(),
    );
    expect(screen.getByTestId("app-icon-picker-gold")).not.toBeBusy();
    // A disabled single item is dimmed; the others are not.
    expect(flat(screen.getByTestId("app-icon-picker-midnight")).opacity).toBe(
      lightPickerTheme.disabledOpacity,
    );
    fireEvent.press(screen.getByTestId("app-icon-picker-midnight"));
    expect(mock.setAppIcon).toHaveBeenCalledTimes(1);
  });
});

// The recipes in docs/picker.md, so the docs keep working.
describe("recipes", () => {
  it("locked icons with a paywall: onBeforeChange + renderBadge", async () => {
    const openPaywall = jest.fn(async () => true);
    function Screen() {
      const [isPro, setPro] = useState(false);
      return (
        <AppIconPicker
          icons={[
            { name: "sunset", preview },
            { name: "gold", preview, meta: { premium: true } },
          ]}
          onBeforeChange={async (_name, { meta }) => {
            if (!meta?.premium || isPro) return true;
            const bought = await openPaywall();
            if (bought) setPro(true);
            return bought;
          }}
          renderBadge={({ icon }) =>
            icon.meta?.premium && !isPro ? <Text>🔒</Text> : undefined
          }
        />
      );
    }
    render(<Screen />);
    await ready();
    expect(screen.getByText("🔒")).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId("app-icon-picker-gold"));
    });
    await waitFor(() =>
      expect(screen.getByTestId("app-icon-picker-gold")).toBeChecked(),
    );
    expect(openPaywall).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("🔒")).toBeNull();
  });

  it("custom card layout with the parts", async () => {
    function Card({ children }: { children: ReactNode }) {
      return (
        <View style={{ flexDirection: "row", padding: 12 }}>{children}</View>
      );
    }
    render(
      <AppIconPicker.Root icons={icons} previewSize={48} style={{ gap: 8 }}>
        {({ items }) =>
          items.map((item) => (
            <AppIconPicker.Item key={item.name} item={item}>
              {({ pressed }) => (
                <Card>
                  <AppIconPicker.Preview />
                  <View style={{ flex: 1, opacity: pressed ? 0.6 : 1 }}>
                    <AppIconPicker.Label variant="row" />
                    <AppIconPicker.PendingNote />
                  </View>
                  <AppIconPicker.Radio />
                </Card>
              )}
            </AppIconPicker.Item>
          ))
        }
      </AppIconPicker.Root>,
    );
    await ready();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });

  it("headless: your own Pressable with getItemProps", async () => {
    function Headless() {
      const { items, getGroupProps } = useAppIconPicker({
        icons: ["gold", "sunset"],
      });
      return (
        <FlatList
          {...getGroupProps()}
          data={items}
          horizontal
          keyExtractor={(item) => item.name}
          renderItem={({ item }) => (
            <Pressable {...item.getItemProps()}>
              <Text>{item.selected ? `[${item.label}]` : item.label}</Text>
            </Pressable>
          )}
        />
      );
    }
    render(<Headless />);
    await ready();
    expect(screen.getByText("[Sunset]")).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByText("Gold"));
    });
    expect(await screen.findByText("[Gold]")).toBeTruthy();
  });
});
