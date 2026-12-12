import { logger } from '../../config/logger';
import {
  homeHourlySnapshotRepository,
  type HomeHourlySnapshotLease,
  type HomeHourlySnapshotRepository,
  type HomeHourlySnapshotPoint,
  type HomeHourlySnapshotWrite,
} from './home-hourly-snapshot.repository';
import {
  formatHomeHourlyCutoff,
  isHomeHourlyStationId,
  latestCompletedBangkokHourAt,
} from './home-hourly-snapshot-time';
import { parameterValuesService } from './parameter-values.service';

const PAGE_SIZE = 64;
const READ_CONCURRENCY = 2;
const LEASE_DURATION_MS = 120_000;
const READ_BUDGET_MS = 90_000;
const NEXT_PAGE_DELAY_MS = 1_000;
const ERROR_PAGE_DELAY_MS = 5_000;
const REFRESH_DELAY_MS = 60_000;

type RefreshOutcome = 'committed' | 'busy' | 'leaseLost' | 'failed' | 'stopped';

export interface HomeHourlySnapshotRefreshResult {
  outcome: RefreshOutcome;
  ready: boolean;
  completedCycle: boolean;
  scanned: number;
  failed: number;
  skipped: number;
  written: number;
}

interface RefreshOptions {
  repository?: HomeHourlySnapshotRepository;
  readClock?: () => Date;
  shouldContinue?: () => boolean;
}

type ReadablePoint = HomeHourlySnapshotPoint & { stationId: string };

function isReadablePoint(point: HomeHourlySnapshotPoint): point is ReadablePoint {
  return point.stationId !== null && isHomeHourlyStationId(point.stationId);
}

export async function refreshHomeHourlySnapshotsOnce({
  repository = homeHourlySnapshotRepository,
  readClock = () => new Date(),
  shouldContinue = () => true,
}: RefreshOptions = {}): Promise<HomeHourlySnapshotRefreshResult> {
  const result: HomeHourlySnapshotRefreshResult = {
    outcome: 'failed',
    ready: false,
    completedCycle: false,
    scanned: 0,
    failed: 0,
    skipped: 0,
    written: 0,
  };
  let lease: HomeHourlySnapshotLease | null = null;
  const deadline = performance.now() + READ_BUDGET_MS;
  try {
    if (!shouldContinue()) return { ...result, outcome: 'stopped' };
    lease = await repository.acquire(LEASE_DURATION_MS);
    if (!lease) return { ...result, outcome: 'busy' };
    result.ready = lease.hasCompleted;

    const cutoff = latestCompletedBangkokHourAt(readClock());
    if (!cutoff) return result;
    const entries = await repository.listPoints(lease.cursor, PAGE_SIZE + 1);
    const page = entries.slice(0, PAGE_SIZE);
    const points = page.filter(isReadablePoint);
    const writes: HomeHourlySnapshotWrite[] = [];

    if (points.length === 0) {
      result.scanned = page.length;
      result.skipped = page.length;
    } else {
      const stations = [...new Set(points.map(({ stationId }) => stationId))];
      const read = await parameterValuesService
        .prepareRawHomeHourlyReader(stations, cutoff, { maxConcurrency: READ_CONCURRENCY })
        .catch(() => null);
      if (!read) {
        result.scanned = page.length;
        result.skipped = page.length - points.length;
        result.failed = points.length;
      } else {
        const cutoffKey = formatHomeHourlyCutoff(cutoff);
        while (result.scanned < page.length && shouldContinue() && performance.now() < deadline) {
          const batch = page.slice(result.scanned, result.scanned + READ_CONCURRENCY);
          const readable = batch.filter(isReadablePoint);
          const reads = await Promise.allSettled(readable.map((point) => read(point.stationId)));
          reads.forEach((reading, index) => {
            if (reading.status === 'rejected') {
              result.failed += 1;
              return;
            }
            writes.push({ ...readable[index], cutoff: cutoffKey, rows: reading.value?.rows ?? [] });
          });
          result.scanned += batch.length;
          result.skipped += batch.length - readable.length;
        }
      }
    }

    if (!shouldContinue()) return { ...result, outcome: 'stopped' };
    if (page.length > 0 && result.scanned === 0) return result;
    const pageIsLast = entries.length <= PAGE_SIZE && result.scanned === page.length;
    const nextCursor = pageIsLast ? 0 : page[result.scanned - 1].connectedPointId;
    const owned = await repository.commit(lease, writes, nextCursor, pageIsLast, result.failed > 0);
    if (!owned) return { ...result, outcome: 'leaseLost' };

    result.ready ||= pageIsLast && !lease.sweepHadErrors && result.failed === 0;
    lease = null;
    return { ...result, outcome: 'committed', completedCycle: pageIsLast, written: writes.length };
  } catch {
    return result;
  } finally {
    // A lease expires even if releasing it fails during shutdown or a DB outage.
    if (lease) await repository.release(lease).catch(() => undefined);
  }
}

export function startHomeHourlySnapshotWorker(): { stop(): Promise<void> } {
  let stopped = false;
  let pending: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function tick(): void {
    if (stopped) return;
    const startedAt = performance.now();
    pending = refreshHomeHourlySnapshotsOnce({ shouldContinue: () => !stopped }).then((result) => {
      if (stopped) return;
      const timing = { ...result, durationMs: Math.round(performance.now() - startedAt) };
      if (result.outcome === 'failed' || result.failed > 0) {
        logger.warn('[home-hourly-snapshot] Refresh did not populate every point', timing);
      } else if (result.completedCycle) {
        logger.info('[home-hourly-snapshot] Sweep completed', timing);
      }

      const morePages = result.outcome === 'committed' && !result.completedCycle;
      const nextPageDelay = result.failed > 0 ? ERROR_PAGE_DELAY_MS : NEXT_PAGE_DELAY_MS;
      timer = setTimeout(tick, morePages ? nextPageDelay : REFRESH_DELAY_MS);
      timer.unref();
    });
  }

  tick();
  return {
    async stop(): Promise<void> {
      stopped = true;
      clearTimeout(timer);
      await pending;
    },
  };
}
