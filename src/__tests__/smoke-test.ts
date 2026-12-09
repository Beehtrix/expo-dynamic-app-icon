jest.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => null,
  NativeModule: class {},
}));

it("exports the React layer from the package entry", () => {
  const pkg = require("../index");
  for (const name of [
    "useAppIcon",
    "AppIconPicker",
    "applyIconSchedule",
    "useIconSchedule",
    "resolveIconSchedule",
    "validateIconSchedule",
    "setAppIcon",
  ]) {
    expect(typeof pkg[name]).toBe("function");
  }
  expect(pkg.lightPickerTheme.accent).toMatch(/^#/);
});

it("binds the extras to the core API even when they load first", async () => {
  jest.isolateModules(() => {
    const extras = require("../extras");
    const pkg = require("../index");
    expect(extras.useAppIcon).toBe(pkg.useAppIcon);
  });
  const { applyIconSchedule } = require("../extras");
  // No native module here: isSupported() is false, so nothing is called.
  await expect(
    applyIconSchedule([{ icon: "x", from: "01-01", to: "12-31" }]),
  ).resolves.toMatchObject({ status: "unsupported" });
});
