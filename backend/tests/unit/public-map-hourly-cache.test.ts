import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  createPublicMapHourlyCache,
  type PublicMapHourlySnapshot,
} from '../../src/modules/connection-requests/public-map-hourly-cache';

const readings = new Map([['point', [{ value: 12 }]]]);

function pendingSnapshot() {
  let resolve!: (value: PublicMapHourlySnapshot) => void;
  const promise = new Promise<PublicMapHourlySnapshot>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

afterEach(() => {
  jest.useRealTimers();
});

describe('public map hourly cache', () => {
  it('lets four cold requests wait for one read and skips a tick while it is in flight', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T03:00:15Z') });
    const cache = createPublicMapHourlyCache();
    const first = pendingSnapshot();
    const load = jest.fn(() => first.promise);
    const stop = cache.start(load, jest.fn());

    expect(cache.isStarted()).toBe(true);
    expect(cache.get()).toBeUndefined();
    const responses = Promise.all(Array.from({ length: 4 }, () => cache.waitForRefresh()));
    await jest.advanceTimersByTimeAsync(45_000);

    expect(load).toHaveBeenCalledTimes(1);
    first.resolve(readings);
    await expect(responses).resolves.toEqual([readings, readings, readings, readings]);
    expect(cache.get()).toBe(readings);

    stop();
    expect(cache.isStarted()).toBe(false);
    expect(cache.get()).toBeUndefined();
    await jest.advanceTimersByTimeAsync(120_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('limits the request wait while the worker continues and clears the timeout after success', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T03:00:15Z') });
    const cache = createPublicMapHourlyCache();
    const first = pendingSnapshot();
    const load = jest.fn(() => first.promise);
    const stop = cache.start(load, jest.fn());

    const shortWait = cache.waitForRefresh(100);
    const longerWait = cache.waitForRefresh(1_000);
    await jest.advanceTimersByTimeAsync(100);
    await expect(shortWait).resolves.toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
    expect(cache.get()).toBeUndefined();

    first.resolve(readings);
    await expect(longerWait).resolves.toBe(readings);
    expect(jest.getTimerCount()).toBe(1);
    stop();
  });

  it('keeps the last successful result until it expires when scheduled refreshes fail', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T03:00:15Z') });
    const cache = createPublicMapHourlyCache();
    const failure = new Error('SQL read failed');
    const onError = jest.fn();
    const load = jest
      .fn<() => Promise<PublicMapHourlySnapshot>>()
      .mockResolvedValueOnce(readings)
      .mockRejectedValue(failure);
    const stop = cache.start(load, onError);

    await expect(cache.waitForRefresh()).resolves.toBe(readings);
    await jest.advanceTimersByTimeAsync(44_999);
    expect(load).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith(failure);
    expect(cache.get()).toBe(readings);

    await jest.advanceTimersByTimeAsync(75_000);
    expect(cache.get()).toBeUndefined();
    await expect(cache.waitForRefresh()).resolves.toBeUndefined();
    stop();
  });

  it('ignores a stopped worker result and finishes its read before starting the replacement read', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-01T03:00:15Z') });
    const cache = createPublicMapHourlyCache();
    const old = pendingSnapshot();
    const initialLoad = jest.fn(() => old.promise);
    const stopOld = cache.start(initialLoad, jest.fn());
    const oldRequest = cache.waitForRefresh();
    await jest.advanceTimersByTimeAsync(0);
    expect(initialLoad).toHaveBeenCalledTimes(1);
    stopOld();

    const replacement = pendingSnapshot();
    const newLoad = jest.fn(() => replacement.promise);
    const stopNew = cache.start(newLoad, jest.fn());
    const newRequest = cache.waitForRefresh();
    await jest.advanceTimersByTimeAsync(0);
    expect(newLoad).not.toHaveBeenCalled();

    old.resolve(readings);
    await jest.advanceTimersByTimeAsync(0);
    expect(newLoad).toHaveBeenCalledTimes(1);
    await expect(oldRequest).resolves.toBeUndefined();
    expect(cache.get()).toBeUndefined();

    const empty = new Map();
    replacement.resolve(empty);
    await expect(newRequest).resolves.toBe(empty);
    stopNew();
  });
});
