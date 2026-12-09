import { resolveIcons, validateIcons } from "../icons";

const png = "./icon.png";

describe(resolveIcons, () => {
  it("returns an empty set when no props are given", () => {
    expect(resolveIcons(undefined)).toEqual({});
  });

  it("rejects the array form with a migration hint", () => {
    expect(() => resolveIcons(["./a.png"])).toThrow(
      /array form .* not supported/,
    );
  });

  it("rejects non-object props", () => {
    expect(() => resolveIcons("red")).toThrow(/must be an object/);
  });
});

describe(validateIcons, () => {
  it("accepts valid names and single-platform icons", () => {
    expect(() =>
      validateIcons({
        red: { ios: png, android: png },
        iosOnly: { ios: { light: png, dark: png, tinted: png } },
        android_only2: {
          android: { foregroundImage: png, backgroundColor: "#FFF" },
        },
      }),
    ).not.toThrow();
  });

  it.each(["my-icon", "Dark Mode", "1st", "a.b", "", "_x", "café"])(
    "rejects invalid name %p",
    (name) => {
      expect(() => validateIcons({ [name]: { ios: png } })).toThrow(
        /Invalid icon name/,
      );
    },
  );

  it.each(["DEFAULT", "default", "Default"])(
    "rejects reserved name %p",
    (name) => {
      expect(() => validateIcons({ [name]: { ios: png } })).toThrow(/reserved/);
    },
  );

  it("rejects names that differ only by case", () => {
    expect(() =>
      validateIcons({ Dark: { ios: png }, dark: { android: png } }),
    ).toThrow(/"Dark" and "dark" differ only by letter case/);
  });

  it("rejects icons with no platform entry", () => {
    expect(() => validateIcons({ red: {} })).toThrow(/neither/);
  });

  it("rejects bad adaptive background colors", () => {
    for (const backgroundColor of ["#12345", "red", "#1234567", ""]) {
      expect(() =>
        validateIcons({
          red: { android: { foregroundImage: png, backgroundColor } },
        }),
      ).toThrow(/invalid backgroundColor/);
    }
  });

  it("rejects unknown iOS variants and missing light image", () => {
    expect(() =>
      validateIcons({ red: { ios: { light: png, sepia: png } as any } }),
    ).toThrow(/unknown iOS variant "sepia"/);
    expect(() => validateIcons({ red: { ios: { dark: png } as any } })).toThrow(
      /needs a "light"/,
    );
  });
});
