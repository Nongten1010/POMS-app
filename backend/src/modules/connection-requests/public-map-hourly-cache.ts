export type PublicMapHourlyRows = Record<string, unknown>[];
export type PublicMapHourlySnapshot = ReadonlyMap<string, PublicMapHourlyRows>;

interface PublicMapHourlyCacheOptions {
  now?: () => Date;
  refreshIntervalMs?: number;
  maxAgeMs?: number;
}

interface RefreshWorker {
  timer?: ReturnType<typeof setTimeout>;
  pending?: Promise<void>;
  snapshot?: { startedAt: number; readings: PublicMapHourlySnapshot };
}

export function createPublicMapHourlyCache({
  now = () => new Date(),
  refreshIntervalMs = 60_000,
  maxAgeMs = 120_000,
}: PublicMapHourlyCacheOptions = {}) {
  let active: RefreshWorker | undefined;
  let pendingRefresh: Promise<void> | undefined;

  function get(): PublicMapHourlySnapshot | undefined {
    const snapshot = active?.snapshot;
    if (!snapshot) return undefined;
    const age = now().getTime() - snapshot.startedAt;
    return age >= 0 && age < maxAgeMs ? snapshot.readings : undefined;
  }

  return {
    get,

    isStarted(): boolean {
      return active !== undefined;
    },

    async waitForRefresh(maxWaitMs?: number): Promise<PublicMapHourlySnapshot | undefined> {
      const ready = get();
      if (ready !== undefined) return ready;
      const worker = active;
      if (!worker?.pending) return undefined;

      const result = worker.pending.then(() => (active === worker ? get() : undefined));
      if (maxWaitMs === undefined) return result;

      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<undefined>((resolve) => {
          timer = setTimeout(() => resolve(undefined), maxWaitMs);
        });
        return await Promise.race([result, timeout]);
      } finally {
        clearTimeout(timer);
      }
    },

    start(
      load: (startedAt: Date) => Promise<PublicMapHourlySnapshot>,
      onError: (error: unknown) => void,
    ): () => void {
      if (active) throw new Error('Public map hourly refresh already started');

      const worker: RefreshWorker = {};
      active = worker;

      function refresh(): void {
        if (worker.pending) return;
        // A stopped worker can still have a read in progress. Let it finish before
        // a replacement starts, and publish only from the currently active worker.
        const pending = Promise.resolve(pendingRefresh)
          .then(async () => {
            if (active !== worker) return;
            const startedAt = now();
            try {
              const readings = await load(startedAt);
              if (active === worker) worker.snapshot = { startedAt: startedAt.getTime(), readings };
            } catch (error) {
              if (active === worker) onError(error);
            }
          })
          .finally(() => {
            worker.pending = undefined;
            if (pendingRefresh === pending) pendingRefresh = undefined;
          });
        worker.pending = pending;
        pendingRefresh = pending;
      }

      function scheduleNextTick(): void {
        const currentTime = now().getTime();
        const nextTick = (Math.floor(currentTime / refreshIntervalMs) + 1) * refreshIntervalMs;
        worker.timer = setTimeout(() => {
          refresh();
          scheduleNextTick();
        }, nextTick - currentTime);
        worker.timer.unref();
      }

      refresh();
      scheduleNextTick();

      return () => {
        if (active !== worker) return;
        clearTimeout(worker.timer);
        active = undefined;
      };
    },
  };
}
