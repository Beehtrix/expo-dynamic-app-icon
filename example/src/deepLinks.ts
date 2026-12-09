import {
  type ApplyMode,
  getIconState,
  type IconName,
  type IconState,
  isIconError,
  setAppIcon,
} from "@howincodes/expo-dynamic-app-icon";

/**
 * Deep links for the device-test harness:
 *
 *   edai://icon/<name>[?apply=now|background|nextLaunch]
 *   edai://reset[?apply=...]
 *   edai://state
 *
 * Every handled link prints one line `EDAI_RESULT {json}` (logcat tag
 * ReactNativeJS), success or not.
 */
export type LinkAction =
  | { kind: "icon"; name: string; apply: string | null }
  | { kind: "reset"; apply: string | null }
  | { kind: "state" }
  | { kind: "invalid"; reason: string };

export interface LinkResult {
  url: string;
  action: "icon" | "reset" | "state" | "invalid";
  name: string | null;
  apply: string | null;
  ok: boolean;
  /** The icon setAppIcon resolved with. */
  result: string | null;
  code: string | null;
  message: string | null;
  state: IconState | null;
  ts: string;
}

/** Hand-rolled parser: no URL polyfill needed on Hermes. */
export function parseLink(url: string): LinkAction {
  const match = /^edai:\/\/([^/?#]*)(?:\/([^?#]*))?(?:\?([^#]*))?/i.exec(
    url.trim(),
  );
  if (!match) return { kind: "invalid", reason: "not an edai:// link" };
  const host = match[1].toLowerCase();
  const path = decodeURIComponent(match[2] ?? "").replace(/\/+$/, "");
  const query: Record<string, string> = {};
  for (const pair of (match[3] ?? "").split("&")) {
    if (!pair) continue;
    const [key, value = ""] = pair.split("=");
    query[decodeURIComponent(key)] = decodeURIComponent(value);
  }
  const apply = query.apply ?? null;
  if (host === "icon") {
    if (!path) return { kind: "invalid", reason: "missing icon name" };
    return { kind: "icon", name: path, apply };
  }
  if (host === "reset") return { kind: "reset", apply };
  if (host === "state") return { kind: "state" };
  return { kind: "invalid", reason: `unknown action "${host}"` };
}

async function readState(): Promise<IconState | null> {
  try {
    return await getIconState();
  } catch {
    return null;
  }
}

/** Run a link against the real API and report the outcome. Never throws. */
export async function runLink(url: string): Promise<LinkResult> {
  const action = parseLink(url);
  const base: LinkResult = {
    url,
    action: action.kind,
    name: action.kind === "icon" ? action.name : action.kind === "reset" ? "DEFAULT" : null,
    apply: action.kind === "icon" || action.kind === "reset" ? action.apply : null,
    ok: false,
    result: null,
    code: null,
    message: null,
    state: null,
    ts: new Date().toISOString(),
  };

  if (action.kind === "invalid") {
    return { ...base, code: "BAD_LINK", message: action.reason };
  }
  if (action.kind === "state") {
    return { ...base, ok: true, state: await readState() };
  }

  const name = action.kind === "icon" ? (action.name as IconName) : null;
  const options = action.apply
    ? { apply: action.apply as ApplyMode }
    : undefined;
  try {
    const result = await setAppIcon(name, options);
    return { ...base, ok: true, result, state: await readState() };
  } catch (error) {
    return {
      ...base,
      code: isIconError(error) ? error.code : "UNEXPECTED",
      message: error instanceof Error ? error.message : String(error),
      state: await readState(),
    };
  }
}

export function printResult(result: LinkResult): void {
  console.log(`EDAI_RESULT ${JSON.stringify(result)}`);
}
