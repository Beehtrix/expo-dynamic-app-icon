import { act, renderHook, waitFor } from "@testing-library/react-native";

import { IconError } from "../errors";
import { createUseAppIconPicker } from "../hooks/useAppIconPicker";
import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { useAppIcon, useAppIconPicker } from "../mockExtras";
import { __resetIconPreviewsForTests, registerIconPreviews } from "../previews";

const asMock = (fn: unknown) => fn as jest.Mock;
const sunsetPng = { uri: "https://example.com/sunset.png" };

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

beforeEach(() => {
  mockAppIconState.reset({
    available: ["sunset", "midnight", "gold"],
    current: "sunset",
  });
});

type Options = Parameters<typeof useAppIconPicker>[0];

async function renderReady(options: Options = {}) {
  const hook = renderHook((props: Options) => useAppIconPicker(props), {
    initialProps: options,
  });
  await waitFor(() => expect(hook.result.current.state.loading).toBe(false));
  return hook;
}

const names = (items: { name: string }[]) => items.map((item) => item.name);

describe("items", () => {
  it("defaults to the default icon plus every built icon, in config order", async () => {
    const { result } = await renderReady();
    expect(names(result.current.items)).toEqual([
      "DEFAULT",
      "sunset",
      "midnight",
      "gold",
    ]);
    expect(result.current.items[0]!.label).toBe("Default");
    expect(result.current.items[1]).toMatchObject({
      name: "sunset",
      label: "Sunset",
      index: 1,
      selected: true,
      current: true,
      pending: false,
      confirming: false,
      disabled: false,
    });
  });

  it("takes a subset and order, as entries or bare names", async () => {
    const { result } = await renderReady({
      icons: ["gold", { name: "sunset", label: "Dusk" }],
      showDefault: false,
    });
    expect(names(result.current.items)).toEqual(["gold", "sunset"]);
    expect(result.current.items[1]!.label).toBe("Dusk");
  });

  it("leaves out icons this platform does not have", async () => {
    const { result } = await renderReady({ icons: ["sunset", "aurora"] });
    expect(names(result.current.items)).toEqual(["DEFAULT", "sunset"]);
  });

  it("fills previews from the icon, then `previews` (map or function)", async () => {
    const own = { uri: "own.png" };
    const { result, rerender } = await renderReady({
      icons: [{ name: "sunset", preview: own }, "midnight", "gold"],
      previews: { sunset: sunsetPng, midnight: { uri: "midnight.png" } },
    });
    expect(result.current.items.map((item) => item.preview)).toEqual([
      undefined,
      own,
      { uri: "midnight.png" },
      undefined,
    ]);
    rerender({ icons: ["gold"], previews: (name) => ({ uri: `${name}.png` }) });
    expect(result.current.items.map((item) => item.preview)).toEqual([
      { uri: "DEFAULT.png" },
      { uri: "gold.png" },
    ]);
  });

  it("uses the package default preview last", async () => {
    const usePicker = createUseAppIconPicker(useAppIcon, {
      preview: (name) => ({ uri: `generated/${name}.png` }),
    });
    const { result } = renderHook(() =>
      usePicker({
        icons: [{ name: "sunset", preview: sunsetPng }, "midnight"],
        previews: { midnight: { uri: "mine.png" } },
        defaultIcon: { label: "Classic" },
      }),
    );
    await waitFor(() => expect(result.current.state.loading).toBe(false));
    expect(result.current.items.map((item) => item.preview)).toEqual([
      { uri: "generated/DEFAULT.png" },
      sunsetPng,
      { uri: "mine.png" },
    ]);
    expect(result.current.items[0]!.label).toBe("Classic");
  });

  it("attaches meta from the icon or the `meta` option", async () => {
    const { result } = await renderReady({
      icons: [{ name: "gold", meta: { locked: false } }, "midnight", "sunset"],
      meta: { gold: { locked: true }, midnight: { locked: true } },
    });
    expect(result.current.items.map((item) => item.meta)).toEqual([
      undefined,
      { locked: false },
      { locked: true },
      undefined,
    ]);
  });

  it("disables single icons with a function or `disabled` on the icon", async () => {
    const isLocked = jest.fn((name: string) => name === "gold");
    const { result } = await renderReady({
      icons: ["gold", { name: "midnight", disabled: true }, "sunset"],
      disabled: isLocked,
    });
    expect(
      result.current.items.map((item) => [item.name, item.disabled]),
    ).toEqual([
      ["DEFAULT", false],
      ["gold", true],
      ["midnight", true],
      ["sunset", false],
    ]);
    expect(result.current.state.disabled).toBe(false);
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
      expect(await result.current.select("midnight")).toBe(false);
    });
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });

  it("disables everything with `disabled: true` or without icon support", async () => {
    const { result, rerender } = await renderReady({ disabled: true });
    expect(result.current.state.disabled).toBe(true);
    expect(result.current.items.every((item) => item.disabled)).toBe(true);
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
    });

    mockAppIconState.reset({ available: ["gold"], supported: false });
    rerender({});
    const unsupported = await renderReady();
    expect(unsupported.result.current.state).toMatchObject({
      supported: false,
      disabled: true,
    });
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });
});

describe("select", () => {
  it("changes the icon, passes `apply` and calls onChange with the item", async () => {
    const onChange = jest.fn();
    const { result } = await renderReady({ apply: "nextLaunch", onChange });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.select("gold");
    });
    expect(ok).toBe(true);
    expect(mock.setAppIcon).toHaveBeenCalledWith("gold", {
      apply: "nextLaunch",
    });
    expect(onChange).toHaveBeenCalledWith(
      "gold",
      expect.objectContaining({ name: "gold", label: "Gold" }),
    );
    expect(result.current.state.selected).toBe("gold");
  });

  it("resolves true at once for the selected icon", async () => {
    const onBeforeChange = jest.fn();
    const { result } = await renderReady({ onBeforeChange });
    await act(async () => {
      expect(await result.current.select("sunset")).toBe(true);
    });
    expect(onBeforeChange).not.toHaveBeenCalled();
    expect(mock.setAppIcon).not.toHaveBeenCalled();
  });

  it("is cancelled when onBeforeChange returns false", async () => {
    const onChange = jest.fn();
    const onBeforeChange = jest.fn(() => false);
    const { result } = await renderReady({
      meta: { gold: { price: "$1" } },
      onBeforeChange,
      onChange,
    });
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
    });
    expect(onBeforeChange).toHaveBeenCalledWith("gold", {
      item: expect.objectContaining({ name: "gold" }),
      meta: { price: "$1" },
      previous: "sunset",
    });
    expect(mock.setAppIcon).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(result.current.state.selected).toBe("sunset");
  });

  it("is cancelled when onBeforeChange throws or rejects", async () => {
    const { result, rerender } = await renderReady({
      onBeforeChange: () => {
        throw new Error("nope");
      },
    });
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
    });
    rerender({ onBeforeChange: () => Promise.reject(new Error("nope")) });
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
    });
    expect(mock.setAppIcon).not.toHaveBeenCalled();
    expect(result.current.state.confirming).toBeNull();
  });

  it("waits for an async confirm and marks the item as confirming", async () => {
    const gate = deferred<boolean>();
    const { result } = await renderReady({
      onBeforeChange: () => gate.promise,
    });
    let done!: Promise<boolean>;
    act(() => {
      done = result.current.select("gold");
    });
    await waitFor(() => expect(result.current.state.confirming).toBe("gold"));
    const gold = result.current.items.find((item) => item.name === "gold")!;
    expect(gold.confirming).toBe(true);
    expect(gold.getItemProps().accessibilityState).toMatchObject({
      busy: true,
    });
    expect(mock.setAppIcon).not.toHaveBeenCalled();

    await act(async () => {
      gate.resolve(true);
      expect(await done).toBe(true);
    });
    expect(result.current.state.confirming).toBeNull();
    expect(mock.setAppIcon).toHaveBeenCalledWith("gold", undefined);
    expect(result.current.state.selected).toBe("gold");
  });

  it("lets a newer select replace one that is still confirming", async () => {
    const gates: Record<string, ReturnType<typeof deferred<boolean>>> = {
      gold: deferred<boolean>(),
      midnight: deferred<boolean>(),
    };
    const { result } = await renderReady({
      onBeforeChange: (name) => gates[name]!.promise,
    });
    let first!: Promise<boolean>;
    let second!: Promise<boolean>;
    act(() => {
      first = result.current.select("gold");
    });
    act(() => {
      second = result.current.select("midnight");
    });
    await waitFor(() =>
      expect(result.current.state.confirming).toBe("midnight"),
    );
    await act(async () => {
      gates.gold!.resolve(true);
      expect(await first).toBe(false);
    });
    expect(result.current.state.confirming).toBe("midnight");
    await act(async () => {
      gates.midnight!.resolve(true);
      expect(await second).toBe(true);
    });
    expect(asMock(mock.setAppIcon).mock.calls).toEqual([
      ["midnight", undefined],
    ]);
  });

  it("does not change the icon when unmounted while confirming", async () => {
    const gate = deferred<boolean>();
    const onChange = jest.fn();
    const { result, unmount } = await renderReady({
      onBeforeChange: () => gate.promise,
      onChange,
    });
    let done!: Promise<boolean>;
    act(() => {
      done = result.current.select("gold");
    });
    unmount();
    gate.resolve(true);
    expect(await done).toBe(false);
    expect(mock.setAppIcon).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("reports a failed change once to onError and rolls back", async () => {
    const onError = jest.fn();
    const onChange = jest.fn();
    asMock(mock.setAppIcon).mockRejectedValueOnce(
      new IconError("UNKNOWN_ICON", "no"),
    );
    const { result, rerender } = await renderReady({ onError, onChange });
    await act(async () => {
      expect(await result.current.select("gold")).toBe(false);
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(IconError);
    expect(result.current.state.error?.code).toBe("UNKNOWN_ICON");
    expect(result.current.state.selected).toBe("sunset");
    expect(onChange).not.toHaveBeenCalled();
    rerender({ onError, onChange });
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("reset selects the default icon", async () => {
    const { result } = await renderReady();
    await act(async () => {
      expect(await result.current.reset()).toBe(true);
    });
    expect(mock.setAppIcon).toHaveBeenCalledWith("DEFAULT", undefined);
    expect(result.current.state.selected).toBe("DEFAULT");
  });
});

describe("props", () => {
  it("gives items radio props and merges overrides", async () => {
    const onPress = jest.fn();
    const { result } = await renderReady();
    const sunset = result.current.items[1]!;
    expect(sunset.getItemProps()).toMatchObject({
      testID: "app-icon-picker-sunset",
      accessible: true,
      accessibilityRole: "radio",
      accessibilityLabel: "Sunset",
      accessibilityState: { checked: true, disabled: false },
      disabled: false,
    });
    const gold = result.current.items[3]!;
    const props = result.current.getItemProps(gold, {
      onPress,
      accessibilityState: { selected: false },
      hitSlop: 4,
    });
    expect(props).toMatchObject({
      hitSlop: 4,
      accessibilityState: { checked: false, disabled: false, selected: false },
    });
    await act(async () => {
      props.onPress();
    });
    expect(onPress).toHaveBeenCalled();
    await waitFor(() => expect(result.current.state.selected).toBe("gold"));
  });

  it("puts the pending note in the pending item's hint (Android)", async () => {
    mockAppIconState.reset({
      available: ["sunset", "gold"],
      current: "sunset",
      platform: "android",
    });
    const { result } = await renderReady({
      strings: { pendingBackground: "Later" },
    });
    await act(async () => {
      await result.current.select("gold");
    });
    expect(result.current.state.pendingNote).toBe("Later");
    const gold = result.current.items.find((item) => item.name === "gold")!;
    expect(gold).toMatchObject({
      pending: true,
      selected: true,
      current: false,
    });
    expect(gold.getItemProps().accessibilityHint).toBe("Later");
  });

  it("gives the group a radiogroup role with the title", async () => {
    const { result } = await renderReady({
      testID: "icons",
      strings: { title: "Icon" },
    });
    expect(result.current.getGroupProps({ style: { flex: 1 } })).toEqual({
      testID: "icons",
      accessibilityRole: "radiogroup",
      accessibilityLabel: "Icon",
      accessibilityState: { disabled: false, busy: false },
      style: { flex: 1 },
    });
    expect(result.current.items[0]!.getItemProps().testID).toBe(
      "icons-DEFAULT",
    );
  });
});

describe("generated previews", () => {
  afterEach(() => __resetIconPreviewsForTests());

  it("falls back to registered previews for icons without their own", async () => {
    const midnightPng = { uri: "https://example.com/midnight.png" };
    const defaultPng = { uri: "https://example.com/default.png" };
    registerIconPreviews({
      midnight: midnightPng,
      DEFAULT: defaultPng,
    } as never);
    const { result } = await renderReady({
      icons: [{ name: "sunset", preview: sunsetPng }, "midnight", "gold"],
      showDefault: true,
    });
    const byName = Object.fromEntries(
      result.current.items.map((item) => [item.name, item.preview]),
    );
    expect(byName.sunset).toBe(sunsetPng);
    expect(byName.midnight).toBe(midnightPng);
    expect(byName.DEFAULT).toBe(defaultPng);
    expect(byName.gold).toBeUndefined();
  });
});
