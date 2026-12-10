/**
 * @jest-environment jsdom
 */
import {
  __resetWebIconsForTests,
  addIconChangeListener,
  configureWebIcons,
  getAppIcon,
  getAvailableIcons,
  isSupported,
  getIconState,
  setAppIcon,
  setThemeIcons,
} from "../index.web";

// The React layer (hooks, picker, schedules) has its own tests under the React Native preset (npm run test:ui).
jest.mock("../extras", () => ({}));
jest.mock("../mockExtras", () => ({}));

const icon = () =>
  document.head
    .querySelector<HTMLLinkElement>('link[rel="icon"]')
    ?.getAttribute("href");
const touch = () =>
  document.head
    .querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')
    ?.getAttribute("href");

beforeEach(() => {
  __resetWebIconsForTests();
  localStorage.clear();
  document.head.innerHTML =
    '<link rel="icon" href="/favicon.ico" type="image/x-icon">';
});

it("is unsupported until icons are registered", async () => {
  expect(isSupported()).toBe(false);
  await expect(setAppIcon("red")).rejects.toMatchObject({
    code: "UNKNOWN_ICON",
  });
});

it("switches the favicon and apple-touch-icon and restores the defaults", async () => {
  configureWebIcons({
    red: { favicon: "/red.png", appleTouchIcon: "/red-180.png" },
    blue: "/blue.png",
  });
  expect(isSupported()).toBe(true);
  expect(getAvailableIcons()).toEqual(["red", "blue"]);

  await expect(setAppIcon("red")).resolves.toBe("red");
  expect(icon()).toBe("/red.png");
  expect(touch()).toBe("/red-180.png");
  await expect(getAppIcon()).resolves.toBe("red");

  await setAppIcon("blue");
  expect(icon()).toBe("/blue.png");
  expect(touch()).toBeUndefined();

  await setAppIcon(null);
  expect(icon()).toBe("/favicon.ico");
  await expect(getAppIcon()).resolves.toBe("DEFAULT");
});

it("rejects unknown names and emits applied events", async () => {
  configureWebIcons({ red: "/red.png" });
  const listener = jest.fn();
  addIconChangeListener(listener);
  await expect(setAppIcon("green" as any)).rejects.toMatchObject({
    code: "UNKNOWN_ICON",
  });
  await setAppIcon("red");
  expect(listener).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "applied",
      current: "red",
      selected: "red",
    }),
  );
});

it("re-applies the stored choice on the next load", async () => {
  configureWebIcons({ red: "/red.png" });
  await setAppIcon("red");
  __resetWebIconsForTests();
  document.head.innerHTML = '<link rel="icon" href="/favicon.ico">';
  configureWebIcons({ red: "/red.png" });
  await expect(getAppIcon()).resolves.toBe("red");
  expect(icon()).toBe("/red.png");
});

it("validates setThemeIcons and does nothing else (Android only)", async () => {
  await expect(setThemeIcons({ dark: "red" as any })).resolves.toBeNull();
  await expect(setThemeIcons(null)).resolves.toBeNull();
  await expect(setThemeIcons({ light: 1 } as any)).rejects.toMatchObject({
    code: "INVALID_ARGUMENT",
  });
  await expect(getIconState()).resolves.toMatchObject({ followingTheme: null });
});
