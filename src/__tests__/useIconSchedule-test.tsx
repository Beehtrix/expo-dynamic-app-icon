import { act, renderHook, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";

import * as mock from "../mock";
import { mockAppIconState } from "../mock";
import { useIconSchedule } from "../mockExtras";
import type { IconScheduleRule } from "../schedule";

const asMock = (fn: unknown) => fn as jest.Mock;
const always = (icon: string): IconScheduleRule[] => [
  { icon, from: "01-01", to: "12-31" },
];

let appStateHandlers: ((status: string) => void)[] = [];

beforeEach(() => {
  mockAppIconState.reset({ available: ["snow", "sun"] });
  appStateHandlers = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _type: string,
    handler: (status: string) => void,
  ) => {
    appStateHandlers.push(handler);
    return {
      remove: () => {
        appStateHandlers = appStateHandlers.filter((h) => h !== handler);
      },
    };
  }) as never);
});

afterEach(() => jest.restoreAllMocks());

const foreground = () =>
  act(async () => {
    appStateHandlers.forEach((handler) => handler("active"));
  });

it("applies the schedule on mount", async () => {
  const onResult = jest.fn();
  const { result } = renderHook(() =>
    useIconSchedule(always("snow"), { onResult }),
  );
  await waitFor(() => expect(result.current.result?.status).toBe("changed"));
  expect(mockAppIconState.get().current).toBe("snow");
  expect(onResult).toHaveBeenCalledWith(
    expect.objectContaining({ status: "changed", icon: "snow" }),
  );
});

it("runs again when the app returns to the foreground, with the latest rules", async () => {
  const { result, rerender } = renderHook(
    ({ rules }: { rules: IconScheduleRule[] }) => useIconSchedule(rules),
    { initialProps: { rules: always("snow") } },
  );
  await waitFor(() => expect(result.current.result?.icon).toBe("snow"));

  // A new inline array alone does not run the schedule again.
  rerender({ rules: always("sun") });
  await act(async () => {});
  expect(mockAppIconState.get().current).toBe("snow");

  await foreground();
  expect(mockAppIconState.get().current).toBe("sun");
  expect(result.current.result?.status).toBe("changed");

  // Nothing to do on the next foreground.
  await foreground();
  expect(result.current.result?.status).toBe("unchanged");
  expect(mock.setAppIcon).toHaveBeenCalledTimes(2);
});

it("does nothing while disabled", async () => {
  const { rerender } = renderHook(
    ({ enabled }: { enabled: boolean }) =>
      useIconSchedule(always("snow"), { enabled }),
    { initialProps: { enabled: false } },
  );
  await foreground();
  expect(mock.getIconState).not.toHaveBeenCalled();
  expect(appStateHandlers).toHaveLength(0);

  rerender({ enabled: true });
  await waitFor(() => expect(mockAppIconState.get().current).toBe("snow"));
});

it("retries quietly after iOS APP_NOT_ACTIVE", async () => {
  const onError = jest.fn();
  asMock(mock.setAppIcon).mockRejectedValueOnce(
    new mock.IconError("APP_NOT_ACTIVE", "launching"),
  );
  const { result } = renderHook(() =>
    useIconSchedule(always("snow"), { onError }),
  );
  await act(async () => {});
  expect(result.current.error).toBeNull();
  expect(onError).not.toHaveBeenCalled();

  await foreground();
  expect(mockAppIconState.get().current).toBe("snow");
});

it("exposes other errors", async () => {
  const onError = jest.fn();
  asMock(mock.setAppIcon).mockRejectedValueOnce(
    new mock.IconError("IOS_FAILED", "nope"),
  );
  const { result } = renderHook(() =>
    useIconSchedule(always("snow"), { onError }),
  );
  await waitFor(() => expect(result.current.error?.code).toBe("IOS_FAILED"));
  expect(onError).toHaveBeenCalledTimes(1);
});

it("does not overlap runs: a run during a run is queued once", async () => {
  let release!: () => void;
  const real = asMock(mock.getIconState).getMockImplementation()!;
  asMock(mock.getIconState).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = () => resolve(real());
      }),
  );
  const { result } = renderHook(() => useIconSchedule(always("snow")));
  await act(async () => {
    result.current.run();
    result.current.run();
  });
  expect(mock.getIconState).toHaveBeenCalledTimes(1);
  await act(async () => release());
  await waitFor(() => expect(result.current.result?.status).toBe("unchanged"));
  expect(mock.getIconState).toHaveBeenCalledTimes(2);
  expect(mock.setAppIcon).toHaveBeenCalledTimes(1);
});
