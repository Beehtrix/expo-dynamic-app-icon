import {
  DEFAULT_PREVIEWS_MODULE,
  DEFAULT_PREVIEW_SIZE,
  DEFAULT_TYPES_FILE,
  isOptionsForm,
  looksLikeIconEntry,
  resolveIcons,
  resolveOptions,
  validateIcons,
  validateFollowSystemTheme,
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
      followSystemTheme: null,
      previews: { module: DEFAULT_PREVIEWS_MODULE, size: DEFAULT_PREVIEW_SIZE },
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
      followSystemTheme: null,
      previews: { module: DEFAULT_PREVIEWS_MODULE, size: DEFAULT_PREVIEW_SIZE },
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

describe("android.followSystemTheme", () => {
  const icons = {
    night: { android: { foregroundImage: png, backgroundColor: "#000" } },
    day: { android: png },
    iosOnly: { ios: png },
  };
  const resolve = (followSystemTheme: unknown) =>
    resolveOptions({ icons, android: { followSystemTheme } as any })
      .followSystemTheme;

  it("normalises light to the primary icon by default", () => {
    expect(resolve({ dark: "night" })).toEqual({
      light: "DEFAULT",
      dark: "night",
    });
    expect(resolve({ light: "day", dark: null })).toEqual({
      light: "day",
      dark: "DEFAULT",
    });
    expect(resolve({ light: "default", dark: "night" })).toEqual({
      light: "DEFAULT",
      dark: "night",
    });
    expect(resolve(undefined)).toBeNull();
    expect(resolve(null)).toBeNull();
  });

  it("rejects bad shapes and a theme that never changes the icon", () => {
    expect(() => resolve("night")).toThrow(/must be \{/);
    expect(() => resolve({ light: "day" })).toThrow(/needs a "dark"/);
    expect(() => resolve({ dark: "night", auto: true })).toThrow(
      /Unknown key "auto"/,
    );
    expect(() => resolve({ dark: 3 })).toThrow(/followSystemTheme.dark/);
    expect(() => resolve({ light: "night", dark: "night" })).toThrow(
      /both themes/,
    );
    expect(() => resolve({ dark: "DEFAULT" })).toThrow(/both themes/);
  });

  it("rejects unknown android options", () => {
    expect(() =>
      resolveOptions({ icons, android: { followTheme: {} } as any }),
    ).toThrow(/Unknown option "android.followTheme"/);
  });

  it("only allows DEFAULT and icons with an android entry", () => {
    expect(() =>
      validateFollowSystemTheme({ light: "day", dark: "night" }, icons),
    ).not.toThrow();
    expect(() =>
      validateFollowSystemTheme({ light: "DEFAULT", dark: "iosOnly" }, icons),
    ).toThrow(/has no "android" entry/);
    expect(() =>
      validateFollowSystemTheme({ light: "DEFAULT", dark: "typo" }, icons),
    ).toThrow(/not an icon. Use "DEFAULT" or one of: night, day/);
    expect(() => validateFollowSystemTheme(null, icons)).not.toThrow();
  });
});

describe("previews option", () => {
  const icons = { red: { ios: png } };
  const resolve = (previews: unknown) =>
    resolveOptions({ icons, previews } as any).previews;

  it("is on by default and can be turned off or tuned", () => {
    expect(resolve(undefined)).toEqual({
      module: DEFAULT_PREVIEWS_MODULE,
      size: DEFAULT_PREVIEW_SIZE,
    });
    expect(resolve(false)).toBe(false);
    expect(resolve({ module: "src/icons/previews.js", size: 96 })).toEqual({
      module: "src/icons/previews.js",
      size: 96,
    });
  });

  it("validates module paths and sizes", () => {
    expect(() => resolve("yes")).toThrow(/must be false or/);
    expect(() => resolve({ module: "previews.d.ts" })).toThrow(/module/);
    expect(() => resolve({ module: "previews.json" })).toThrow(/module/);
    expect(() => resolve({ module: "/abs/previews.ts" })).toThrow(/module/);
    expect(() => resolve({ size: 20 })).toThrow(/size/);
    expect(() => resolve({ size: 100.5 })).toThrow(/size/);
    expect(() => resolve({ dir: "x" })).toThrow(/Unknown key "dir"/);
  });

  it("accepts a per-icon preview image", () => {
    expect(looksLikeIconEntry({ ios: png, preview: png })).toBe(true);
    expect(() =>
      validateIcons({ red: { ios: png, preview: png } }),
    ).not.toThrow();
    expect(() => validateIcons({ red: { ios: png, preview: "" } })).toThrow(
      /"preview" must be an image path/,
    );
  });
});
