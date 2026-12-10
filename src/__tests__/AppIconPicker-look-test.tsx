// Guards the default look of <AppIconPicker />: the rendered tree of the
// built-in grid and list, light and dark, idle and with an Android change
// waiting, on iOS and Android. A diff here means the default design moved.
import { render, screen, waitFor } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";
import type { ReactTestRendererJSON } from "react-test-renderer";

import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { AppIconPicker } from "../mockExtras";

jest.setTimeout(30000);

const asMock = (fn: unknown) => fn as jest.Mock;
const preview = { uri: "https://example.com/icon.png" };
const icons = [
  { name: "sunset", label: "Sunset", preview },
  { name: "midnight_blue", preview },
] as const;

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

type Node = ReactTestRendererJSON | string;

/** The tree with every style flattened, so only what is drawn is compared. */
function look(node: Node | Node[] | null): unknown {
  if (node === null || typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(look);
  const { style, ...rest } = node.props;
  const props = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  );
  const flat = StyleSheet.flatten(style);
  return {
    type: node.type,
    props: flat && Object.keys(flat).length ? { ...props, style: flat } : props,
    children: node.children ? node.children.map(look) : null,
  };
}

const cases = [
  ["grid", "light", false],
  ["grid", "dark", true],
  ["list", "light", true],
  ["list", "dark", false],
] as const;

it.each(cases)("%s %s (pending: %s)", async (layout, scheme, pending) => {
  if (pending) {
    asMock(mock.getIconState).mockResolvedValue({
      current: "sunset",
      pending: "midnight_blue",
      pendingApply: "background",
      selected: "midnight_blue",
    });
  }
  const { toJSON } = render(
    <AppIconPicker icons={icons} layout={layout} colorScheme={scheme} />,
  );
  await waitFor(() =>
    expect(
      screen.getByTestId(
        `app-icon-picker-${pending ? "midnight_blue" : "sunset"}`,
      ),
    ).toBeChecked(),
  );
  expect(look(toJSON() as Node | Node[] | null)).toMatchSnapshot(Platform.OS);
});
