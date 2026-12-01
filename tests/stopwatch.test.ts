import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";

function createMockStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("StopwatchStore persistence", () => {
  let mockStorage: ReturnType<typeof createMockStorage>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    mockStorage = createMockStorage();

    vi.stubGlobal("window", {});
    vi.stubGlobal("localStorage", mockStorage);
    vi.stubGlobal(
      "Worker",
      class {
        onmessage: (() => void) | null = null;
        postMessage() {}
      }
    );
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:mock",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  test("restores running state, elapsed time, and splits across reloads", async () => {
    const { stopwatchStore } = await import("../src/utils/stopwatch/store");

    stopwatchStore.start();
    vi.advanceTimersByTime(3500);
    stopwatchStore.split();
    vi.advanceTimersByTime(1500);

    // Simulate closing and reopening the browser 10 seconds later
    vi.advanceTimersByTime(10000);
    vi.resetModules();

    const { stopwatchStore: reloadedStore } = await import(
      "../src/utils/stopwatch/store"
    );
    const state = reloadedStore.getState();

    expect(state.running).toBe(true);
    expect(state.elapsed).toBe(15000);
    expect(state.lapCount).toBe(1);
    expect(state.splits).toHaveLength(1);
    expect(state.splits[0]).toEqual({
      lap: 1,
      splitTime: 3500,
      totalTime: 3500,
    });
  });

  test("restores paused state without advancing elapsed time", async () => {
    const { stopwatchStore } = await import("../src/utils/stopwatch/store");

    stopwatchStore.start();
    vi.advanceTimersByTime(4200);
    stopwatchStore.stop();

    vi.advanceTimersByTime(10000);
    vi.resetModules();

    const { stopwatchStore: reloadedStore } = await import(
      "../src/utils/stopwatch/store"
    );
    const state = reloadedStore.getState();

    expect(state.running).toBe(false);
    expect(state.elapsed).toBe(4200);
  });

  test("clears persisted state on reset", async () => {
    const { stopwatchStore } = await import("../src/utils/stopwatch/store");

    stopwatchStore.start();
    vi.advanceTimersByTime(2000);
    stopwatchStore.split();
    stopwatchStore.reset();

    vi.resetModules();
    const { stopwatchStore: reloadedStore } = await import(
      "../src/utils/stopwatch/store"
    );
    const state = reloadedStore.getState();

    expect(state.running).toBe(false);
    expect(state.elapsed).toBe(0);
    expect(state.splits).toEqual([]);
    expect(state.lapCount).toBe(0);
  });
});
