import { IconError, isIconError, toIconError } from "../errors";

describe("IconError", () => {
  it("keeps its name, code and message", () => {
    const error = new IconError("IOS_FAILED", "iOS could not change the icon");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(IconError);
    expect(error.name).toBe("IconError");
    expect(error.code).toBe("IOS_FAILED");
    expect(error.message).toBe("iOS could not change the icon");
  });

  it("has no cause when none is passed", () => {
    const error = new IconError("UNKNOWN_ICON", "no such icon");

    expect(error).not.toHaveProperty("cause");
  });

  it("has no cause when the options object has no cause", () => {
    const error = new IconError("UNKNOWN_ICON", "no such icon", {});

    expect(error).not.toHaveProperty("cause");
  });

  it("keeps the cause when one is passed", () => {
    const underlying = new Error("underlying failure");
    const error = new IconError("ANDROID_FAILED", "Android failed", {
      cause: underlying,
    });

    expect(error).toHaveProperty("cause", underlying);
  });

  it("keeps an explicit undefined cause", () => {
    const error = new IconError("WEB_FAILED", "web failed", {
      cause: undefined,
    });

    expect(error).toHaveProperty("cause", undefined);
  });
});

describe("isIconError", () => {
  it("returns true for an IconError without a code", () => {
    const error = new IconError("IOS_FAILED", "boom");

    expect(isIconError(error)).toBe(true);
  });

  it("returns true for an IconError with a matching code", () => {
    const error = new IconError("IOS_FAILED", "boom");

    expect(isIconError(error, "IOS_FAILED")).toBe(true);
  });

  it("returns false for an IconError with a different code", () => {
    const error = new IconError("IOS_FAILED", "boom");

    expect(isIconError(error, "ANDROID_FAILED")).toBe(false);
  });

  it("returns false for a plain Error", () => {
    expect(isIconError(new Error("boom"))).toBe(false);
    expect(isIconError(new Error("boom"), "IOS_FAILED")).toBe(false);
  });

  it("returns false for a plain Error carrying a code", () => {
    const error = new Error("boom") as Error & { code?: unknown };
    error.code = "IOS_FAILED";

    expect(isIconError(error)).toBe(false);
    expect(isIconError(error, "IOS_FAILED")).toBe(false);
  });

  it("returns false for non-errors", () => {
    expect(isIconError(null)).toBe(false);
    expect(isIconError(undefined)).toBe(false);
    expect(isIconError("IOS_FAILED")).toBe(false);
    expect(isIconError(42)).toBe(false);
    expect(isIconError({ code: "IOS_FAILED" })).toBe(false);
  });
});

describe("toIconError", () => {
  it("returns an IconError unchanged", () => {
    const error = new IconError("IOS_FAILED", "boom");

    expect(toIconError(error, "UNKNOWN_ICON")).toBe(error);
  });

  it("keeps a known code from a plain Error and uses its message", () => {
    const underlying = new Error("boom") as Error & { code?: unknown };
    underlying.code = "ANDROID_FAILED";

    const error = toIconError(underlying, "UNKNOWN_ICON");

    expect(error).toBeInstanceOf(IconError);
    expect(error.code).toBe("ANDROID_FAILED");
    expect(error.message).toBe("boom");
    expect(error).toHaveProperty("cause", underlying);
  });

  it("falls back to the given code when the error has no known code", () => {
    const error = toIconError(new Error("boom"), "NOT_SUPPORTED");

    expect(error.code).toBe("NOT_SUPPORTED");
    expect(error.message).toBe("boom");
  });

  it("falls back to the given code and stringifies non-errors", () => {
    const error = toIconError("something went wrong", "WEB_FAILED");

    expect(error.code).toBe("WEB_FAILED");
    expect(error.message).toBe("something went wrong");
    expect(error).toHaveProperty("cause", "something went wrong");
  });
});
