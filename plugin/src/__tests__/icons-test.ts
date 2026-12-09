import {
  DEFAULT_TYPES_FILE,
  isOptionsForm,
  looksLikeIconEntry,
  resolveIcons,
  resolveOptions,
  validateIcons,
  validateRetiredIcons,
} from "../icons";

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

describe(resolveOptions, () => {
  it("accepts a plain map of icons (3.x form) with defaults", () => {
    expect(resolveOptions({ red: { ios: png } })).toEqual({
      icons: { red: { ios: png } },
      allowSilent: false,
      retiredIcons: [],
      moveShortcuts: true,
      typesFile: DEFAULT_TYPES_FILE,
    });
  });

  it("accepts the icons form with platform options", () => {
    expect(
      resolveOptions({
        icons: { red: { ios: png } },
        ios: { allowSilent: true },
        android: { retiredIcons: ["old"], moveShortcuts: false },
        typesFile: false,
      }),
    ).toEqual({
      icons: { red: { ios: png } },
      allowSilent: true,
      retiredIcons: ["old"],
      moveShortcuts: false,
      typesFile: false,
    });
  });

  it("treats a 3.x icon named `icons` as an icon, not as options", () => {
    const props = { icons: { ios: png, android: png }, red: { ios: png } };
    expect(isOptionsForm(props)).toBe(false);
    expect(resolveOptions(props).icons).toBe(props);
    expect(
      isOptionsForm({
        icons: { ios: { light: png }, android: { foregroundImage: png } },
      }),
    ).toBe(false);
  });

  it("reads icons named `ios` or `android` inside the icons form", () => {
    const props = {
      icons: { ios: { ios: png }, android: { android: png } },
    };
    expect(isOptionsForm(props)).toBe(true);
    expect(Object.keys(resolveOptions(props).icons)).toEqual([
      "ios",
      "android",
    ]);
  });

  it("rejects unknown top-level keys in the icons form", () => {
    expect(() =>
      resolveOptions({ icons: { red: { ios: png } }, blue: { ios: png } }),
    ).toThrow(/Unknown plugin option "blue"/);
  });

  it("validates option types", () => {
    const icons = { red: { ios: png } };
    expect(() =>
      resolveOptions({ icons, ios: { allowSilent: "yes" } }),
    ).toThrow(/allowSilent/);
    expect(() =>
      resolveOptions({ icons, android: { retiredIcons: "old" } }),
    ).toThrow(/retiredIcons/);
    expect(() => resolveOptions({ icons, typesFile: "types.ts" })).toThrow(
      /typesFile/,
    );
  });
});

describe(looksLikeIconEntry, () => {
  it("recognises single icon entries", () => {
    expect(looksLikeIconEntry({ ios: png })).toBe(true);
    expect(looksLikeIconEntry({ android: { foregroundImage: png } })).toBe(
      true,
    );
    expect(looksLikeIconEntry({ red: { ios: png } })).toBe(false);
    expect(looksLikeIconEntry({})).toBe(false);
  });
});

describe("android options", () => {
  it("accepts monochrome, background image and label", () => {
    expect(() =>
      validateIcons({
        night: {
          android: {
            foregroundImage: png,
            backgroundImage: png,
            monochromeImage: png,
            label: "Night",
          },
        },
      }),
    ).not.toThrow();
  });

  it("needs a background colour or image", () => {
    expect(() =>
      validateIcons({ night: { android: { foregroundImage: png } as any } }),
    ).toThrow(/backgroundColor/);
  });

  it("rejects unknown android keys and empty labels", () => {
    expect(() =>
      validateIcons({
        night: {
          android: {
            foregroundImage: png,
            backgroundColor: "#000",
            round: 1,
          } as any,
        },
      }),
    ).toThrow(/unknown Android option "round"/);
    expect(() =>
      validateIcons({
        night: {
          android: {
            foregroundImage: png,
            backgroundColor: "#000",
            label: " ",
          },
        },
      }),
    ).toThrow(/label/);
  });
});

describe(validateRetiredIcons, () => {
  it("rejects names that are still icons or invalid", () => {
    const icons = { red: { android: png } };
    expect(() => validateRetiredIcons(["old"], icons)).not.toThrow();
    expect(() => validateRetiredIcons(["Red"], icons)).toThrow(/both an icon/);
    expect(() => validateRetiredIcons(["default"], icons)).toThrow(
      /not a valid/,
    );
    expect(() => validateRetiredIcons(["a-b"], icons)).toThrow(/not a valid/);
  });
});

describe("iOS .icon entries", () => {
  it("accepts an .icon folder and rejects mixing it with PNG variants", () => {
    expect(() =>
      validateIcons({ sun: { ios: { icon: "./sun.icon" } } }),
    ).not.toThrow();
    expect(() => validateIcons({ sun: { ios: "./sun.icon" } })).not.toThrow();
    expect(() =>
      validateIcons({
        sun: { ios: { icon: "./sun.icon", light: png } as any },
      }),
    ).toThrow(/cannot be combined/);
    expect(() =>
      validateIcons({ sun: { ios: { icon: "./sun.png" } } }),
    ).toThrow(/ending in ".icon"/);
  });
});
