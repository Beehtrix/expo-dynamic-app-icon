
// The React layer (hooks, picker, schedules) has its own tests under the React Native preset (npm run test:ui).
jest.mock("../extras", () => ({}));
jest.mock("../mockExtras", () => ({}));
type Listener = (event: any) => void;

const mockListeners = new Set<Listener>();
const mockNative = {
  setAppIcon: jest.fn(),
  getAppIcon: jest.fn(),
  getIconState: jest.fn(),
  getAvailableIcons: jest.fn(() => ["red", "blue"]),
  isSupported: jest.fn(() => true),
  addListener: jest.fn((_name: string, listener: Listener) => {
    mockListeners.add(listener);
    return { remove: () => mockListeners.delete(listener) };
  }),
};
let mockNativeAvailable = true;

jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-modules-core", () => ({
  NativeModule: class {},
  requireOptionalNativeModule: () => (mockNativeAvailable ? mockNative : null),
}));

function load(): typeof import("../index") {
  let mod: typeof import("../index");
  jest.isolateModules(() => {
    mod = require("../index");
  });
  return mod!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockListeners.clear();
  mockNativeAvailable = true;
});

describe("setAppIcon", () => {
  it("passes name, apply mode and silent flag to native", async () => {
    mockNative.setAppIcon.mockResolvedValue("red");
    const { setAppIcon } = load();
    await expect(setAppIcon("red", { apply: "nextLaunch" })).resolves.toBe(
      "red",
    );
    expect(mockNative.setAppIcon).toHaveBeenCalledWith(
      "red",
      "nextLaunch",
      true,
    );
  });

  it("defaults to the background mode and maps null and DEFAULT to the primary icon", async () => {
    mockNative.setAppIcon.mockResolvedValue("DEFAULT");
    const { setAppIcon } = load();
    await setAppIcon(null);
    await setAppIcon("DEFAULT");
    expect(mockNative.setAppIcon).toHaveBeenNthCalledWith(
      1,
      null,
      "background",
      true,
    );
    expect(mockNative.setAppIcon).toHaveBeenNthCalledWith(
      2,
      null,
      "background",
      true,
    );
  });

  it("maps the deprecated boolean with one warning", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    mockNative.setAppIcon.mockResolvedValue("red");
    const { setAppIcon } = load();
    await setAppIcon("red", false);
    await setAppIcon("red", true);
    expect(mockNative.setAppIcon).toHaveBeenNthCalledWith(
      1,
      "red",
      "background",
      false,
    );
    expect(mockNative.setAppIcon).toHaveBeenNthCalledWith(
      2,
      "red",
      "background",
      true,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/deprecated/);
    warn.mockRestore();
  });

  it("rejects with a typed error from native codes", async () => {
    mockNative.setAppIcon.mockRejectedValue(
      Object.assign(new Error("No Android icon named typo"), {
        code: "UNKNOWN_ICON",
      }),
    );
    const { setAppIcon, IconError, isIconError } = load();
    const error = await setAppIcon("typo").catch((e) => e);
    expect(error).toBeInstanceOf(IconError);
    expect(error.code).toBe("UNKNOWN_ICON");
    expect(error.message).toBe("No Android icon named typo");
    expect(isIconError(error, "UNKNOWN_ICON")).toBe(true);
  });

  it("uses the platform failure code for unknown native errors", async () => {
    mockNative.setAppIcon.mockRejectedValue(new Error("boom"));
    const { setAppIcon } = load();
    await expect(setAppIcon("red")).rejects.toMatchObject({
      code: "ANDROID_FAILED",
    });
  });

  it("rejects invalid arguments before calling native", async () => {
    const { setAppIcon } = load();
    await expect(
      setAppIcon("red", { apply: "later" as any }),
    ).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });
    await expect(setAppIcon(42 as any)).rejects.toMatchObject({
      code: "INVALID_ARGUMENT",
    });
    expect(mockNative.setAppIcon).not.toHaveBeenCalled();
  });
});

describe("state and discovery", () => {
  it("normalises the native state", async () => {
    mockNative.getIconState.mockResolvedValue({
      current: "DEFAULT",
      pending: "red",
      pendingApply: "background",
      selected: "red",
    });
    const { getIconState } = load();
    await expect(getIconState()).resolves.toEqual({
      current: "DEFAULT",
      pending: "red",
      pendingApply: "background",
      selected: "red",
    });
  });

  it("fills missing fields", async () => {
    mockNative.getIconState.mockResolvedValue({
      current: "blue",
      pending: null,
    });
    const { getIconState } = load();
    await expect(getIconState()).resolves.toEqual({
      current: "blue",
      pending: null,
      pendingApply: null,
      selected: "blue",
    });
  });

  it("returns available icons and support from native", () => {
    const { getAvailableIcons, isSupported } = load();
    expect(getAvailableIcons()).toEqual(["red", "blue"]);
    expect(isSupported()).toBe(true);
  });

  it("delivers native events and stops after remove()", () => {
    const { addIconChangeListener } = load();
    const listener = jest.fn();
    const subscription = addIconChangeListener(listener);
    mockListeners.forEach((l) =>
      l({
        type: "applied",
        current: "red",
        pending: null,
        pendingApply: null,
        selected: "red",
      }),
    );
    expect(listener).toHaveBeenCalledWith({
      type: "applied",
      current: "red",
      pending: null,
      pendingApply: null,
      selected: "red",
    });
    subscription.remove();
    expect(mockListeners.size).toBe(0);
  });
});

describe("without the native module (Expo Go)", () => {
  it("is a safe no-op with one warning", async () => {
    mockNativeAvailable = false;
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const api = load();
    expect(api.isSupported()).toBe(false);
    expect(api.getAvailableIcons()).toEqual([]);
    await expect(api.setAppIcon("red")).resolves.toBe("DEFAULT");
    await expect(api.getAppIcon()).resolves.toBe("DEFAULT");
    await expect(api.getIconState()).resolves.toEqual({
      current: "DEFAULT",
      pending: null,
      pendingApply: null,
      selected: "DEFAULT",
    });
    api.addIconChangeListener(() => {}).remove();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/Expo Go/);
    warn.mockRestore();
  });
});
