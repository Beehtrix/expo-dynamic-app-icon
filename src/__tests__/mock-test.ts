import * as mock from "../mock";

// The React layer (hooks, picker, schedules) has its own tests under the React Native preset (npm run test:ui).
jest.mock("../extras", () => ({}));
jest.mock("../mockExtras", () => ({}));

beforeEach(() => mock.mockAppIconState.reset({ available: ["red"] }));

it("behaves like an immediate switch and records calls", async () => {
  const listener = jest.fn();
  mock.addIconChangeListener(listener);
  await expect(mock.setAppIcon("red")).resolves.toBe("red");
  await expect(mock.getAppIcon()).resolves.toBe("red");
  await expect(mock.getIconState()).resolves.toEqual({
    current: "red",
    pending: null,
    pendingApply: null,
    selected: "red",
    followingTheme: null,
  });
  expect(listener).toHaveBeenCalledWith(
    expect.objectContaining({ type: "applied", current: "red" }),
  );
  expect(mock.setAppIcon).toHaveBeenCalledWith("red");
});

it("rejects unknown names and unsupported setups", async () => {
  await expect(mock.setAppIcon("blue" as any)).rejects.toMatchObject({
    code: "UNKNOWN_ICON",
  });
  mock.mockAppIconState.reset({ supported: false });
  expect(mock.isSupported()).toBe(false);
  await expect(mock.setAppIcon("red")).rejects.toBeInstanceOf(mock.IconError);
});

it("keeps Android changes pending until applyPending()", async () => {
  mock.mockAppIconState.reset({ available: ["red"], platform: "android" });
  const listener = jest.fn();
  mock.addIconChangeListener(listener);
  await expect(mock.setAppIcon("red")).resolves.toBe("red");
  await expect(mock.getIconState()).resolves.toEqual({
    current: "DEFAULT",
    pending: "red",
    pendingApply: "background",
    selected: "red",
    followingTheme: null,
  });
  mock.mockAppIconState.applyPending();
  await expect(mock.getAppIcon()).resolves.toBe("red");
  expect(listener.mock.calls.map(([e]) => e.type)).toEqual([
    "pending",
    "applied",
  ]);
});

describe("theme following (Android mode)", () => {
  beforeEach(() =>
    mock.mockAppIconState.reset({ available: ["red"], platform: "android" }),
  );

  it("queues the theme's icon when the system theme flips", async () => {
    await expect(mock.setThemeIcons({ dark: "red" })).resolves.toEqual({
      light: "DEFAULT",
      dark: "red",
    });
    await expect(mock.getIconState()).resolves.toMatchObject({
      pending: null,
      followingTheme: { light: "DEFAULT", dark: "red" },
    });
    mock.mockAppIconState.setSystemTheme("dark");
    await expect(mock.getIconState()).resolves.toMatchObject({
      pending: "red",
      pendingApply: "background",
    });
    mock.mockAppIconState.applyPending();
    await expect(mock.getAppIcon()).resolves.toBe("red");
    mock.mockAppIconState.setSystemTheme("light");
    await expect(mock.getIconState()).resolves.toMatchObject({
      current: "red",
      pending: "DEFAULT",
    });
  });

  it("turns following off on setAppIcon unless keepFollowingTheme is set", async () => {
    await mock.setThemeIcons({ dark: "red" });
    await mock.setAppIcon("red", { keepFollowingTheme: true });
    expect(mock.mockAppIconState.get().followingTheme).not.toBeNull();
    await mock.setAppIcon("red");
    expect(mock.mockAppIconState.get().followingTheme).toBeNull();
  });

  it("validates names and resolves null in iOS mode", async () => {
    await expect(
      mock.setThemeIcons({ dark: "blue" as any }),
    ).rejects.toMatchObject({
      code: "UNKNOWN_ICON",
    });
    mock.mockAppIconState.reset({ available: ["red"] });
    await expect(mock.setThemeIcons({ dark: "red" })).resolves.toBeNull();
    await expect(mock.getIconState()).resolves.toMatchObject({
      followingTheme: null,
    });
  });
});
