import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";

import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { useAppIcon } from "../mockExtras";
import type { IconChangeEvent, IconState } from "../types";

const asMock = (fn: unknown) => fn as jest.Mock;

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let appStateHandlers: ((status: string) => void)[] = [];
let appStateRemove: jest.Mock;

beforeEach(() => {
  mockAppIconState.reset({ available: ["sunset", "midnight"] });
  appStateHandlers = [];
  appStateRemove = jest.fn();
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    handler: (status: string) => void,
  ) => {
    appStateHandlers.push(handler);
    return { remove: appStateRemove };
  }) as never);
});

afterEach(() => {
  jest.restoreAllMocks();
});

async function renderReady() {
  const hook = renderHook(() => useAppIcon());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

it("reads the state, icons and support on mount", async () => {
  mockAppIconState.reset({ available: ["sunset"], current: "sunset" });
  const { result } = renderHook(() => useAppIcon());
  expect(result.current.loading).toBe(true);
  expect(result.current.available).toEqual(["sunset"]);
  expect(result.current.supported).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current).toMatchObject({
    current: "sunset",
    selected: "sunset",
    pending: null,
    pendingApply: null,
    error: null,
    changing: false,
  });
});

it("updates selected at once and keeps it after the change succeeds", async () => {
  const { result } = await renderReady();
  const gate = deferred();
  const real = asMock(mock.setAppIcon).getMockImplementation()!;
  asMock(mock.setAppIcon).mockImplementationOnce(async (...args: unknown[]) => {
    await gate.promise;
    return real(...args);
  });

  let done!: Promise<boolean>;
  act(() => {
    done = result.current.setIcon("midnight", { apply: "now" });
  });
  expect(result.current.selected).toBe("midnight");
  expect(result.current.current).toBe("DEFAULT");
  expect(result.current.changing).toBe(true);

  await act(async () => {
    gate.resolve();
    await expect(done).resolves.toBe(true);
  });
  expect(mock.setAppIcon).toHaveBeenCalledWith("midnight", { apply: "now" });
  expect(result.current).toMatchObject({
    current: "midnight",
    selected: "midnight",
    changing: false,
    error: null,
  });
});

it("rolls back and exposes the error when the change fails", async () => {
  const { result } = await renderReady();
  const gate = deferred();
  const real = asMock(mock.setAppIcon).getMockImplementation()!;
  asMock(mock.setAppIcon).mockImplementationOnce(async (...args: unknown[]) => {
    await gate.promise;
    return real(...args);
  });

  let done!: Promise<boolean>;
  act(() => {
    done = result.current.setIcon("nope" as never);
  });
  expect(result.current.selected).toBe("nope");

  await act(async () => {
    gate.resolve();
    await expect(done).resolves.toBe(false);
  });
  expect(result.current.selected).toBe("DEFAULT");
  expect(result.current.error).toBeInstanceOf(mock.IconError);
  expect(result.current.error?.code).toBe("UNKNOWN_ICON");
  expect(result.current.changing).toBe(false);

  // The next successful change clears the error.
  await act(async () => {
    await result.current.setIcon("sunset");
  });
  expect(result.current.error).toBeNull();
  expect(result.current.selected).toBe("sunset");
});

it("reports NOT_SUPPORTED and keeps the icon when the device cannot change it", async () => {
  mockAppIconState.reset({ supported: false });
  const { result } = await renderReady();
  expect(result.current.supported).toBe(false);
  let ok!: boolean;
  await act(async () => {
    ok = await result.current.setIcon("sunset");
  });
  expect(ok).toBe(false);
  expect(result.current.error?.code).toBe("NOT_SUPPORTED");
  expect(result.current.selected).toBe("DEFAULT");
});

it("lets the newest call win when calls overlap", async () => {
  const { result } = await renderReady();
  const slow = deferred();
  asMock(mock.setAppIcon).mockImplementationOnce(async () => {
    await slow.promise;
    throw new mock.IconError("ANDROID_FAILED", "late failure");
  });

  let first!: Promise<boolean>;
  act(() => {
    first = result.current.setIcon("sunset");
  });
  await act(async () => {
    await result.current.setIcon("midnight");
  });
  expect(result.current.selected).toBe("midnight");

  await act(async () => {
    slow.resolve();
    await expect(first).resolves.toBe(false);
  });
  // The older failure neither rolls back nor reports over the newer choice.
  expect(result.current.selected).toBe("midnight");
  expect(result.current.error).toBeNull();
});

it("follows pending and applied events", async () => {
  const { result } = await renderReady();
  const listener = asMock(mock.addIconChangeListener).mock.calls[0][0] as (
    event: IconChangeEvent,
  ) => void;

  act(() =>
    listener({
      type: "pending",
      current: "DEFAULT",
      pending: "sunset",
      pendingApply: "background",
      selected: "sunset",
    }),
  );
  expect(result.current).toMatchObject({
    current: "DEFAULT",
    pending: "sunset",
    pendingApply: "background",
    selected: "sunset",
  });

  act(() =>
    listener({
      type: "applied",
      current: "sunset",
      pending: null,
      pendingApply: null,
      selected: "sunset",
    }),
  );
  expect(result.current).toMatchObject({
    current: "sunset",
    pending: null,
    selected: "sunset",
  });
});

it("reads the state again when the app becomes active", async () => {
  const { result } = await renderReady();
  const applied: IconState = {
    current: "midnight",
    pending: null,
    pendingApply: null,
    selected: "midnight",
  };
  asMock(mock.getIconState).mockResolvedValueOnce(applied);

  await act(async () => {
    appStateHandlers.forEach((handler) => handler("background"));
  });
  expect(result.current.current).toBe("DEFAULT");

  await act(async () => {
    appStateHandlers.forEach((handler) => handler("active"));
  });
  expect(result.current.current).toBe("midnight");
});

it("ignores a slow state read that an event already superseded", async () => {
  const { result } = await renderReady();
  const listener = asMock(mock.addIconChangeListener).mock.calls[0][0] as (
    event: IconChangeEvent,
  ) => void;
  const read = deferred<IconState>();
  asMock(mock.getIconState).mockReturnValueOnce(read.promise);

  act(() => appStateHandlers.forEach((handler) => handler("active")));
  act(() =>
    listener({
      type: "applied",
      current: "sunset",
      pending: null,
      pendingApply: null,
      selected: "sunset",
    }),
  );
  await act(async () => {
    read.resolve({
      current: "DEFAULT",
      pending: null,
      pendingApply: null,
      selected: "DEFAULT",
    });
  });
  expect(result.current.current).toBe("sunset");
});

it("reset() goes back to the primary icon", async () => {
  mockAppIconState.reset({ available: ["sunset"], current: "sunset" });
  const { result } = await renderReady();
  await act(async () => {
    await result.current.reset();
  });
  expect(mock.setAppIcon).toHaveBeenCalledWith(null, undefined);
  expect(result.current.selected).toBe("DEFAULT");
});

it("removes its listeners on unmount", async () => {
  const subscriptionRemove = jest.fn();
  asMock(mock.addIconChangeListener).mockReturnValueOnce({
    remove: subscriptionRemove,
  });
  const { unmount } = await renderReady();
  unmount();
  expect(subscriptionRemove).toHaveBeenCalledTimes(1);
  expect(appStateRemove).toHaveBeenCalledTimes(1);
});
