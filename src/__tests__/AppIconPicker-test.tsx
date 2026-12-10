import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { Platform, StyleSheet, Text } from "react-native";

import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { AppIconPicker, humanizeIconName } from "../mockExtras";
import { darkPickerTheme, lightPickerTheme } from "../ui/theme";

const asMock = (fn: unknown) => fn as jest.Mock;
const preview = { uri: "https://example.com/icon.png" };
const icons = [
  { name: "sunset", label: "Sunset", preview },
  { name: "midnight_blue", preview },
] as const;

// `mockResolvedValue` outlives a test; put the mock's own behaviour back.
const realGetIconState = asMock(mock.getIconState).getMockImplementation()!;
afterEach(() => {
  asMock(mock.getIconState).mockImplementation(realGetIconState);
});

beforeEach(() => {
  mockAppIconState.reset({
    available: ["sunset", "midnight_blue"],
    current: "sunset",
  });
});

async function renderPicker(
  props: Partial<Parameters<typeof AppIconPicker>[0]> = {},
) {
  const utils = render(<AppIconPicker icons={icons} {...props} />);
  await waitFor(() =>
    expect(screen.getByTestId("app-icon-picker-sunset")).toBeChecked(),
  );
  return utils;
}

it("renders a radio group with the default tile first", async () => {
  await renderPicker();
  // The group itself must not be `accessible` (that would merge its tiles
  // into one element), so check its props rather than query it by role.
  const group = screen.getByTestId("app-icon-picker");
  expect(group.props.accessibilityRole).toBe("radiogroup");
  expect(group.props.accessibilityLabel).toBe("App icon");
  const radios = screen.getAllByRole("radio");
  expect(radios.map((radio) => radio.props.accessibilityLabel)).toEqual([
    "Default",
    "Sunset",
    "Midnight blue",
  ]);
  expect(screen.getByTestId("app-icon-picker-DEFAULT")).not.toBeChecked();
  expect(screen.getByText("Midnight blue")).toBeTruthy();
});

it("leaves out the default tile with showDefault={false}", async () => {
  await renderPicker({ showDefault: false });
  expect(screen.queryByTestId("app-icon-picker-DEFAULT")).toBeNull();
  expect(screen.getAllByRole("radio")).toHaveLength(2);
});

it("hides icons this platform does not have", async () => {
  mockAppIconState.reset({ available: ["sunset"], current: "sunset" });
  await renderPicker();
  expect(screen.queryByTestId("app-icon-picker-midnight_blue")).toBeNull();
});

it("changes the icon on press and calls onChange", async () => {
  const onChange = jest.fn();
  await renderPicker({ onChange, apply: "nextLaunch" });
  fireEvent.press(screen.getByTestId("app-icon-picker-midnight_blue"));
  // Optimistic: the ring moves before the change resolves.
  expect(screen.getByTestId("app-icon-picker-midnight_blue")).toBeChecked();
  await waitFor(() =>
    expect(onChange).toHaveBeenCalledWith(
      "midnight_blue",
      expect.objectContaining({
        name: "midnight_blue",
        label: "Midnight blue",
      }),
    ),
  );
  expect(mock.setAppIcon).toHaveBeenCalledWith("midnight_blue", {
    apply: "nextLaunch",
  });
  expect(screen.getByTestId("app-icon-picker-sunset")).not.toBeChecked();
});

it("does nothing when the selected icon is pressed again", async () => {
  await renderPicker();
  fireEvent.press(screen.getByTestId("app-icon-picker-sunset"));
  await act(async () => {});
  expect(mock.setAppIcon).not.toHaveBeenCalled();
});

it("rolls back and calls onError when the change fails", async () => {
  const onError = jest.fn();
  const onChange = jest.fn();
  asMock(mock.setAppIcon).mockRejectedValueOnce(
    new mock.IconError("ANDROID_FAILED", "launcher refused"),
  );
  await renderPicker({ onError, onChange });
  fireEvent.press(screen.getByTestId("app-icon-picker-midnight_blue"));
  await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
  expect(onError.mock.calls[0][0].code).toBe("ANDROID_FAILED");
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByTestId("app-icon-picker-sunset")).toBeChecked();
  expect(screen.getByTestId("app-icon-picker-midnight_blue")).not.toBeChecked();
});

it("shows the pending note while an Android change waits", async () => {
  asMock(mock.getIconState).mockResolvedValue({
    current: "sunset",
    pending: "midnight_blue",
    pendingApply: "background",
    selected: "midnight_blue",
  });
  render(<AppIconPicker icons={icons} />);
  await waitFor(() =>
    expect(screen.getByTestId("app-icon-picker-midnight_blue")).toBeChecked(),
  );
  expect(screen.getByText("Applies when you leave the app")).toBeTruthy();
  expect(
    screen.getByTestId("app-icon-picker-midnight_blue").props.accessibilityHint,
  ).toBe("Applies when you leave the app");
});

it("words the note for nextLaunch and accepts translated strings", async () => {
  asMock(mock.getIconState).mockResolvedValue({
    current: "sunset",
    pending: "midnight_blue",
    pendingApply: "nextLaunch",
    selected: "midnight_blue",
  });
  render(
    <AppIconPicker
      icons={icons}
      strings={{ pendingNextLaunch: "Beim nächsten Start" }}
    />,
  );
  await waitFor(() =>
    expect(screen.getByText("Beim nächsten Start")).toBeTruthy(),
  );
});

it("shows no pending note when nothing waits", async () => {
  await renderPicker();
  expect(screen.queryByTestId("app-icon-picker-pending")).toBeNull();
});

it("disables every tile where the icon cannot change", async () => {
  mockAppIconState.reset({ supported: false });
  render(<AppIconPicker icons={icons} />);
  await waitFor(() =>
    expect(screen.getByTestId("app-icon-picker-unsupported")).toBeTruthy(),
  );
  for (const radio of screen.getAllByRole("radio")) {
    expect(radio).toBeDisabled();
  }
  fireEvent.press(screen.getByTestId("app-icon-picker-sunset"));
  expect(mock.setAppIcon).not.toHaveBeenCalled();
});

it("uses the dark palette and theme overrides", async () => {
  asMock(mock.getIconState).mockResolvedValue({
    current: "sunset",
    pending: "midnight_blue",
    pendingApply: "background",
    selected: "midnight_blue",
  });
  render(
    <AppIconPicker
      icons={icons}
      colorScheme="dark"
      theme={{ accentText: "#123456" }}
    />,
  );
  const note = await screen.findByText("Applies when you leave the app");
  expect(StyleSheet.flatten(note.props.style).color).toBe("#123456");
  const label = screen.getByText("Midnight blue");
  expect(StyleSheet.flatten(label.props.style).color).toBe(
    darkPickerTheme.text,
  );
  expect(darkPickerTheme.text).not.toBe(lightPickerTheme.text);
});

it("renders the list layout with the pending line in the row", async () => {
  asMock(mock.getIconState).mockResolvedValue({
    current: "sunset",
    pending: "midnight_blue",
    pendingApply: "background",
    selected: "midnight_blue",
  });
  render(<AppIconPicker icons={icons} layout="list" />);
  await screen.findByText("Applies when you leave the app");
  expect(screen.queryByTestId("app-icon-picker-pending")).toBeNull();
  expect(screen.getAllByRole("radio")).toHaveLength(3);
});

it("lets renderItem draw tiles", async () => {
  const renderItem = jest.fn(({ icon, selected, onPress }) => (
    <Text testID={`custom-${icon.name}`} onPress={onPress}>
      {selected ? `[${icon.label}]` : icon.label}
    </Text>
  ));
  render(<AppIconPicker icons={icons} renderItem={renderItem} />);
  await screen.findByText("[Sunset]");
  fireEvent.press(screen.getByTestId("custom-midnight_blue"));
  await screen.findByText("[Midnight blue]");
  expect(mockAppIconState.get().current).toBe("midnight_blue");
});

it("puts custom tiles in grid cells that follow columns", async () => {
  render(
    <AppIconPicker
      icons={icons}
      columns={2}
      renderItem={({ icon }) => <Text testID={`custom-${icon.name}`}>x</Text>}
    />,
  );
  let node = (await screen.findByTestId("custom-sunset")).parent;
  let width: unknown;
  while (node && width === undefined) {
    width = StyleSheet.flatten(node.props.style)?.width;
    node = node.parent;
  }
  expect(width).toBe("50%");
});

it('accepts theme="dark" as well as a colour object', async () => {
  asMock(mock.getIconState).mockResolvedValue({
    current: "sunset",
    pending: "midnight_blue",
    pendingApply: "background",
    selected: "midnight_blue",
  });
  render(<AppIconPicker icons={icons} theme="dark" />);
  const note = await screen.findByText("Applies when you leave the app");
  expect(StyleSheet.flatten(note.props.style).color).toBe(
    darkPickerTheme.accentText,
  );
});

it("draws a placeholder tile when the default icon has no preview", async () => {
  await renderPicker({ defaultIcon: { label: "Classic" } });
  expect(screen.getByText("Classic")).toBeTruthy();
});

it("humanizes icon names", () => {
  expect(humanizeIconName("dark_mode")).toBe("Dark mode");
  expect(humanizeIconName("midnightBlue")).toBe("Midnight blue");
  expect(humanizeIconName("Icon2")).toBe("Icon2");
  expect(Platform.OS).toMatch(/ios|android/);
});
