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
  });
  mock.mockAppIconState.applyPending();
  await expect(mock.getAppIcon()).resolves.toBe("red");
  expect(listener.mock.calls.map(([e]) => e.type)).toEqual([
    "pending",
    "applied",
  ]);
});
