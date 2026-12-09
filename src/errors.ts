import type { IconErrorCode } from "./types";

const KNOWN_CODES: readonly IconErrorCode[] = [
  "UNKNOWN_ICON",
  "NOT_SUPPORTED",
  "NOT_CONFIGURED",
  "INVALID_ARGUMENT",
  "APP_NOT_ACTIVE",
  "ICON_CHANGE_IN_PROGRESS",
  "IOS_FAILED",
  "ANDROID_FAILED",
  "WEB_FAILED",
];

/**
 * The error `setAppIcon` rejects with. Check `error.code` to tell the cases
 * apart:
 *
 * ```ts
 * try {
 *   await setAppIcon("sunset");
 * } catch (error) {
 *   if (error instanceof IconError && error.code === "UNKNOWN_ICON") { ... }
 * }
 * ```
 */
export class IconError extends Error {
  readonly code: IconErrorCode;

  constructor(
    code: IconErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message);
    this.name = "IconError";
    this.code = code;
    if (options && "cause" in options) {
      (this as { cause?: unknown }).cause = options.cause;
    }
    // Keep `instanceof` working when compiled to ES5 classes.
    Object.setPrototypeOf(this, IconError.prototype);
  }
}

/** `true` when `error` is an {@link IconError} (optionally with the given code). */
export function isIconError(
  error: unknown,
  code?: IconErrorCode,
): error is IconError {
  return (
    error instanceof IconError && (code === undefined || error.code === code)
  );
}

/** Wrap an error thrown by the native module into an {@link IconError}. */
export function toIconError(
  error: unknown,
  fallback: IconErrorCode,
): IconError {
  if (error instanceof IconError) return error;
  const raw = error as { code?: unknown; message?: unknown } | null | undefined;
  const code =
    typeof raw?.code === "string" &&
    (KNOWN_CODES as readonly string[]).includes(raw.code)
      ? (raw.code as IconErrorCode)
      : fallback;
  const message =
    typeof raw?.message === "string" && raw.message
      ? raw.message
      : String(error);
  return new IconError(code, message, { cause: error });
}
