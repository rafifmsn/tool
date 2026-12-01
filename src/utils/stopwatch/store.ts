import type { StopwatchState, SplitRecord } from "./types";

type Listener = () => void;

interface PersistedStopwatchState {
  running: boolean;
  accumulated: number;
  startedAt: number;
  splits: SplitRecord[];
  lapCount: number;
}

const STORAGE_KEY = "stopwatch_state_v1";

class StopwatchStore {
  private state: StopwatchState = {
    elapsed: 0,
    running: false,
    splits: [],
    lapCount: 0,
  };

  private startedAt: number = 0;
  private accumulated: number = 0;
  private listeners: Set<Listener> = new Set();
  private worker: Worker | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      this.initWorker();
      this.loadFromStorage();
    }
  }

  private initWorker() {
    const workerCode = `
      let timerId = null;
      self.onmessage = function(e) {
        if (e.data === 'start') {
          if (!timerId) {
            timerId = setInterval(() => {
              self.postMessage('tick');
            }, 50);
          }
        } else if (e.data === 'stop') {
          clearInterval(timerId);
          timerId = null;
        }
      };
    `;

    const blob = new Blob([workerCode], { type: "application/javascript" });
    this.worker = new Worker(URL.createObjectURL(blob));
    this.worker.onmessage = () => {
      this.tick();
    };
  }

  private computeElapsed(now: number = Date.now()): number {
    if (!this.state.running) {
      return this.accumulated;
    }
    return this.accumulated + Math.max(0, now - this.startedAt);
  }

  private saveToStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      const payload: PersistedStopwatchState = {
        running: this.state.running,
        accumulated: this.accumulated,
        startedAt: this.startedAt,
        splits: this.state.splits,
        lapCount: this.state.lapCount,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      console.warn("Failed to save stopwatch state:", e);
    }
  }

  private clearStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn("Failed to clear stopwatch state:", e);
    }
  }

  private loadFromStorage() {
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedStopwatchState>;

      const accumulated =
        typeof parsed.accumulated === "number" && Number.isFinite(parsed.accumulated) && parsed.accumulated >= 0
          ? parsed.accumulated
          : 0;
      const startedAt =
        typeof parsed.startedAt === "number" && Number.isFinite(parsed.startedAt) && parsed.startedAt > 0
          ? parsed.startedAt
          : 0;
      const running = Boolean(parsed.running) && startedAt > 0;
      const splits = Array.isArray(parsed.splits)
        ? parsed.splits.filter(
            (s): s is SplitRecord =>
              s != null &&
              typeof s.lap === "number" &&
              typeof s.splitTime === "number" &&
              typeof s.totalTime === "number"
          )
        : [];
      const lapCount =
        typeof parsed.lapCount === "number" && Number.isFinite(parsed.lapCount) && parsed.lapCount >= 0
          ? parsed.lapCount
          : splits.length;

      this.accumulated = accumulated;
      this.startedAt = running ? startedAt : 0;
      this.state = {
        elapsed: 0,
        running,
        splits,
        lapCount,
      };
      this.state.elapsed = this.computeElapsed();

      if (running) {
        this.worker?.postMessage("start");
      }
    } catch (e) {
      console.warn("Failed to load stopwatch state:", e);
    }
  }

  getState(): StopwatchState {
    return { ...this.state, splits: [...this.state.splits] };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  private tick = () => {
    if (!this.state.running) return;
    this.state.elapsed = this.computeElapsed();
    this.notify();
  };

  start() {
    if (this.state.running) return;
    this.state.running = true;
    this.startedAt = Date.now();
    this.saveToStorage();

    this.worker?.postMessage("start");
    this.notify();
  }

  stop() {
    if (!this.state.running) return;
    const elapsed = this.computeElapsed();
    this.state.running = false;
    this.state.elapsed = elapsed;
    this.accumulated = elapsed;
    this.startedAt = 0;

    this.worker?.postMessage("stop");
    this.saveToStorage();
    this.notify();
  }

  toggle() {
    if (this.state.running) {
      this.stop();
    } else {
      this.start();
    }
  }

  split() {
    if (!this.state.running) return;
    this.state.lapCount++;
    const total = this.computeElapsed();
    this.state.elapsed = total;
    const lastTotal =
      this.state.splits.length > 0
        ? this.state.splits[this.state.splits.length - 1].totalTime
        : 0;
    const record: SplitRecord = {
      lap: this.state.lapCount,
      splitTime: total - lastTotal,
      totalTime: total,
    };
    this.state.splits = [...this.state.splits, record];
    this.saveToStorage();
    this.notify();
  }

  reset() {
    this.worker?.postMessage("stop");

    this.state = {
      elapsed: 0,
      running: false,
      splits: [],
      lapCount: 0,
    };
    this.startedAt = 0;
    this.accumulated = 0;
    this.clearStorage();
    this.notify();
  }
}

export const stopwatchStore = new StopwatchStore();
