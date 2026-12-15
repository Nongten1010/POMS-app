import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { latestCompletedBangkokHourAt } from '../../src/modules/parameter-values/home-hourly-snapshot-time';
import {
  homeHourlySnapshotRepository,
  type HomeHourlySnapshotLease,
  type HomeHourlySnapshotPoint,
  type HomeHourlySnapshotRepository,
} from '../../src/modules/parameter-values/home-hourly-snapshot.repository';
import {
  refreshHomeHourlySnapshotsOnce,
  startHomeHourlySnapshotWorker,
} from '../../src/modules/parameter-values/home-hourly-snapshot.worker';
import { parameterValuesService } from '../../src/modules/parameter-values/parameter-values.service';

const sampleNow = () => new Date('2026-12-11T17:15:00.000Z');
const lease: HomeHourlySnapshotLease = {
  token: 'lease',
  cursor: 6,
  hasCompleted: false,
  sweepHadErrors: false,
};
const point = <T extends string | null>(
  connectedPointId: number,
  stationId: T,
): HomeHourlySnapshotPoint & { stationId: T } => ({
  connectedPointId,
  stationId,
  pointGeneration: '2026-12-01T00:00:00.000',
});
const readings = [
  { cdate: '2026-12-11', ctime: '23:45:00', co_value: 3, co_unit: 'ppm' },
  { cdate: '2026-12-11', ctime: '23:14:00', co_value: 7, co_unit: '%' },
];

function mockRepository(points: HomeHourlySnapshotPoint[], acquired = lease) {
  return {
    acquire: jest.fn<HomeHourlySnapshotRepository['acquire']>().mockResolvedValue(acquired),
    listPoints: jest.fn<HomeHourlySnapshotRepository['listPoints']>().mockResolvedValue(points),
    commit: jest.fn<HomeHourlySnapshotRepository['commit']>().mockResolvedValue(true),
    release: jest.fn<HomeHourlySnapshotRepository['release']>().mockResolvedValue(),
    read: jest.fn<HomeHourlySnapshotRepository['read']>(),
  };
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe('Home hourly snapshot worker', () => {
  it('uses the previously completed Bangkok hour across the local date boundary', () => {
    expect(latestCompletedBangkokHourAt(new Date('2026-12-11T16:59:59.000Z'))).toEqual({
      date: '2026-12-11',
      hour: 22,
    });
    expect(latestCompletedBangkokHourAt(sampleNow())).toEqual({ date: '2026-12-11', hour: 23 });
    expect(latestCompletedBangkokHourAt(new Date('2026-12-11T18:00:00.000Z'))).toEqual({
      date: '2026-12-12',
      hour: 0,
    });
  });

  it('persists every original row, records confirmed absence, and skips invalid station IDs', async () => {
    const repository = mockRepository([
      point(7, 'P007'),
      point(8, 'WP008'),
      point(9, 'invalid id'),
    ]);
    const prepare = jest.spyOn(parameterValuesService, 'prepareRawHomeHourlyReader');
    prepare.mockResolvedValue(async (stationId) =>
      stationId === 'P007' ? { tableName: 'P007_data_60m', rows: readings } : undefined,
    );

    await expect(
      refreshHomeHourlySnapshotsOnce({ repository, readClock: sampleNow }),
    ).resolves.toEqual({
      outcome: 'committed',
      ready: true,
      completedCycle: true,
      failed: 0,
      scanned: 3,
      skipped: 1,
      written: 2,
    });
    expect(prepare).toHaveBeenCalledWith(
      ['P007', 'WP008'],
      { date: '2026-12-11', hour: 23 },
      {
        maxConcurrency: 2,
      },
    );
    expect(repository.listPoints).toHaveBeenCalledWith(6, 65);
    expect(repository.commit).toHaveBeenCalledWith(
      lease,
      [
        { ...point(7, 'P007'), rows: readings, cutoff: '2026-12-11T23:00:00' },
        { ...point(8, 'WP008'), rows: [], cutoff: '2026-12-11T23:00:00' },
      ],
      0,
      true,
      false,
    );
    expect(repository.release).not.toHaveBeenCalled();
  });

  it('writes healthy points and advances the cursor without replacing last good rows on failed reads', async () => {
    const candidates = Array.from({ length: 65 }, (_, idx) => point(idx + 7, `S${idx + 7}`));
    const repository = mockRepository(candidates);
    const prepare = jest.spyOn(parameterValuesService, 'prepareRawHomeHourlyReader');
    prepare.mockResolvedValue(async (station) => {
      if (station === 'S7') throw new Error('Temporary source failure');
      return { tableName: 'station_data_60m', rows: readings };
    });

    await expect(
      refreshHomeHourlySnapshotsOnce({ repository, readClock: sampleNow }),
    ).resolves.toMatchObject({
      outcome: 'committed',
      ready: false,
      completedCycle: false,
      failed: 1,
      scanned: 64,
      written: 63,
    });
    const [, writes, cursor, completed, hadErrors] = repository.commit.mock.calls[0];
    expect(writes.map(({ connectedPointId }) => connectedPointId)).toEqual(
      candidates.slice(1, 64).map(({ connectedPointId }) => connectedPointId),
    );
    expect({ cursor, completed, hadErrors }).toEqual({
      cursor: 70,
      completed: false,
      hadErrors: true,
    });
  });

  it('requires a fully successful initial sweep and keeps readiness for later source failures', async () => {
    const prepare = jest.spyOn(parameterValuesService, 'prepareRawHomeHourlyReader');
    prepare
      .mockResolvedValueOnce(async () => undefined)
      .mockRejectedValueOnce(new Error('offline'));
    const afterEarlierFailure = mockRepository([point(7, 'S7')], {
      ...lease,
      sweepHadErrors: true,
    });
    const afterWarming = mockRepository([point(7, 'S7')], { ...lease, hasCompleted: true });

    await expect(
      refreshHomeHourlySnapshotsOnce({ repository: afterEarlierFailure, readClock: sampleNow }),
    ).resolves.toMatchObject({ ready: false, completedCycle: true, written: 1 });
    await expect(
      refreshHomeHourlySnapshotsOnce({ repository: afterWarming, readClock: sampleNow }),
    ).resolves.toMatchObject({ ready: true, completedCycle: true, failed: 1, written: 0 });
    expect(afterWarming.commit).toHaveBeenCalledWith(expect.anything(), [], 0, true, true);
  });

  it('does no work when another worker holds the lease', async () => {
    const repository = mockRepository([point(7, 'S7')]);
    repository.acquire.mockResolvedValueOnce(null);
    const prepare = jest.spyOn(parameterValuesService, 'prepareRawHomeHourlyReader');

    await expect(
      refreshHomeHourlySnapshotsOnce({ repository, readClock: sampleNow }),
    ).resolves.toMatchObject({ outcome: 'busy' });
    expect(repository.listPoints).not.toHaveBeenCalled();
    expect(repository.commit).not.toHaveBeenCalled();
    expect(repository.release).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it('releases the lease without claiming publication when ownership was lost during preparation', async () => {
    const repository = mockRepository([point(7, 'S7')]);
    repository.commit.mockResolvedValue(false);
    jest
      .spyOn(parameterValuesService, 'prepareRawHomeHourlyReader')
      .mockResolvedValue(async () => undefined);

    await expect(
      refreshHomeHourlySnapshotsOnce({ repository, readClock: sampleNow }),
    ).resolves.toMatchObject({ outcome: 'leaseLost', ready: false, written: 0 });
    expect(repository.release).toHaveBeenCalledWith(lease);
  });

  it('waits for an active read when stopped and discards its unfinished page', async () => {
    jest.useFakeTimers({ now: sampleNow() });
    const acquire = jest.spyOn(homeHourlySnapshotRepository, 'acquire').mockResolvedValue(lease);
    jest.spyOn(homeHourlySnapshotRepository, 'listPoints').mockResolvedValue([point(7, 'S7')]);
    const commit = jest.spyOn(homeHourlySnapshotRepository, 'commit').mockResolvedValue(true);
    const release = jest.spyOn(homeHourlySnapshotRepository, 'release').mockResolvedValue();

    let finishRead!: () => void;
    const readComplete = new Promise<undefined>((resolve) => {
      finishRead = () => resolve(undefined);
    });
    const reader = jest
      .fn<(stationId: string) => Promise<undefined>>()
      .mockReturnValue(readComplete);
    jest.spyOn(parameterValuesService, 'prepareRawHomeHourlyReader').mockResolvedValue(reader);

    const worker = startHomeHourlySnapshotWorker();
    await jest.advanceTimersByTimeAsync(0);
    expect(reader).toHaveBeenCalledWith('S7');
    await jest.advanceTimersByTimeAsync(65_000);
    expect(acquire).toHaveBeenCalledTimes(1);

    const stopped = worker.stop();
    finishRead();
    await stopped;
    await jest.advanceTimersByTimeAsync(65_000);

    expect(acquire).toHaveBeenCalledTimes(1);
    expect(commit).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith(lease);
  });
});
