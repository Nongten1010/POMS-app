import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { mkdir, mkdtemp, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
import request from 'supertest';
import {
  createHomeLogoThumbnailMiddleware,
  createHomeLogoThumbnailStore,
  homeLogoThumbnailUploadPath,
  homeLogoThumbnailUrl,
  type HomeLogoThumbnailStore,
} from '../../src/modules/connection-requests/home-logo-thumbnail';

const ORIGIN = 'https://poms.example';
const PREFIX = '/uploads';
const STORAGE_KEY = 'cems-wpms/document-images/2026/12/1b56941c-9299-4127-a70f-639522760e7f.jpg';
const IMAGE_PATH = `${PREFIX}/${STORAGE_KEY}`;
const RELATIVE_PATH = `/${STORAGE_KEY}`;
const QUERY = '?variant=home-v1';

describe('Home logo thumbnail URL', () => {
  it('selects the variant of an unmodified, owned upload URL', () => {
    expect(homeLogoThumbnailUrl(ORIGIN + IMAGE_PATH, ORIGIN, PREFIX)).toBe(
      ORIGIN + IMAGE_PATH + QUERY,
    );
    expect(homeLogoThumbnailUrl(ORIGIN + '/media/' + STORAGE_KEY, ORIGIN, '/media/')).toBe(
      ORIGIN + '/media/' + STORAGE_KEY + QUERY,
    );
    expect(homeLogoThumbnailUploadPath(ORIGIN + IMAGE_PATH + QUERY, ORIGIN, PREFIX)).toBe(
      RELATIVE_PATH,
    );
  });

  it.each([
    null,
    IMAGE_PATH,
    'https://external.example' + IMAGE_PATH,
    'http://poms.example' + IMAGE_PATH,
    'https://user@poms.example' + IMAGE_PATH,
    ORIGIN + IMAGE_PATH + '?download=true',
    ORIGIN + IMAGE_PATH + '#fragment',
    ORIGIN + IMAGE_PATH.replace(/jpg$/, 'pdf'),
    ORIGIN + IMAGE_PATH.replace(STORAGE_KEY, 'other/filename.jpg'),
    ORIGIN + IMAGE_PATH.replace(PREFIX, PREFIX + '-other'),
  ])('preserves the original value for %s', (fileUrl) => {
    expect(homeLogoThumbnailUrl(fileUrl, ORIGIN, PREFIX)).toBe(fileUrl);
  });
});

describe('Home logo HTTP representation', () => {
  let fixture: string;
  let uploadDir: string;
  let original: Buffer;
  let store: HomeLogoThumbnailStore;

  beforeEach(async () => {
    fixture = await mkdtemp(path.join(tmpdir(), 'poms-home-logo-'));
    uploadDir = path.join(fixture, 'uploads');
    await mkdir(path.dirname(path.join(uploadDir, STORAGE_KEY)), { recursive: true });
    original = await makeJpeg('#593db2', 6);
    await writeFile(path.join(uploadDir, STORAGE_KEY), original);
    store = createHomeLogoThumbnailStore(uploadDir);
  });

  afterEach(async () => {
    await rm(fixture, { recursive: true, force: true });
  });

  function makeApp(thumbnails = store) {
    const app = express();
    app.use(PREFIX, createHomeLogoThumbnailMiddleware(uploadDir, thumbnails));
    app.use(PREFIX, express.static(uploadDir, { maxAge: '1d' }));
    return app;
  }

  it('serves a rotated and bounded WebP for Home and preserves the full original', async () => {
    const app = makeApp();
    expect(await store.warm([RELATIVE_PATH])).toEqual({ ready: 1, unavailable: 0 });
    const [thumbnail, second, detail] = await Promise.all([
      request(app).get(IMAGE_PATH + QUERY),
      request(app).get(IMAGE_PATH + QUERY),
      request(app).get(IMAGE_PATH),
    ]);

    expect(thumbnail.status).toBe(200);
    expect(thumbnail.headers['content-type']).toBe('image/webp');
    expect(thumbnail.headers['cache-control']).toBe('public, max-age=86400');
    const metadata = await sharp(thumbnail.body).metadata();
    expect(metadata).toMatchObject({
      format: 'webp',
      width: 144,
      height: 192,
    });
    expect(metadata.exif).toBeUndefined();
    expect(thumbnail.body.length).toBeLessThan(original.length);
    expect(second.body).toEqual(thumbnail.body);
    expect(detail.headers['content-type']).toBe('image/jpeg');
    expect(detail.body).toEqual(original);
    const head = await request(app).head(IMAGE_PATH + QUERY);
    expect(head.headers['content-length']).toBe(String(thumbnail.body.length));
  });

  it('immediately serves the full image for a cold variant and later serves persisted WebP', async () => {
    const cold = await request(makeApp()).get(IMAGE_PATH + QUERY);
    expect(cold.body).toEqual(original);
    expect(cold.headers['cache-control']).toBe('no-store');
    expect(await store.warm([RELATIVE_PATH, RELATIVE_PATH])).toEqual({ ready: 1, unavailable: 0 });

    const restartedStore = createHomeLogoThumbnailStore(uploadDir);
    const ready = await request(makeApp(restartedStore)).get(IMAGE_PATH + QUERY);
    expect(ready.headers['content-type']).toBe('image/webp');
    expect(ready.headers['cache-control']).toBe('public, max-age=86400');
  });

  it('keeps transparent PNG logos transparent in the WebP preview', async () => {
    const storageKey = STORAGE_KEY.replace(/jpg$/, 'png');
    const png = await sharp({
      create: {
        width: 480,
        height: 640,
        channels: 4,
        background: { r: 89, g: 61, b: 178, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer();
    await writeFile(path.join(uploadDir, storageKey), png);

    await store.warm([`/${storageKey}`]);
    const response = await request(makeApp()).get(`${PREFIX}/${storageKey}${QUERY}`);
    expect(response.status).toBe(200);
    expect(await sharp(response.body).metadata()).toMatchObject({
      format: 'webp',
      hasAlpha: true,
      width: 144,
      height: 192,
    });
  });

  it('serves the original without caching it as a variant if the upload cannot be converted', async () => {
    const unrecognizedFile = Buffer.from('a historical file with a jpg extension');
    await writeFile(path.join(uploadDir, STORAGE_KEY), unrecognizedFile);
    expect(await store.warm([RELATIVE_PATH])).toEqual({ ready: 0, unavailable: 1 });
    const cache = path.join(uploadDir, '.private', 'home-logo-thumbnails');
    const entries = await readdir(cache);
    expect(entries).toHaveLength(1);
    expect((await stat(path.join(cache, entries[0]))).size).toBe(0);

    const restartedStore = createHomeLogoThumbnailStore(uploadDir);
    expect(await restartedStore.lookup(RELATIVE_PATH)).toBeNull();
    const response = await request(makeApp(restartedStore)).get(IMAGE_PATH + QUERY);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual(unrecognizedFile);
  });

  it('preserves the original response when the query contains any other option', async () => {
    const response = await request(makeApp()).get(IMAGE_PATH + QUERY + '&download=1');
    expect(response.headers['content-type']).toBe('image/jpeg');
    expect(response.body).toEqual(original);
  });

  it('refreshes a replaced source and does not serve a cached thumbnail after deletion', async () => {
    const app = makeApp();
    await store.warm([RELATIVE_PATH]);
    const initial = await request(app).get(IMAGE_PATH + QUERY);
    const source = path.join(uploadDir, STORAGE_KEY);
    const replacement = await makeJpeg('#ee5012');
    await writeFile(source, replacement);

    const fresh = await request(app).get(IMAGE_PATH + QUERY);
    expect(fresh.body).toEqual(replacement);
    await store.warm([RELATIVE_PATH]);
    const updated = await request(app).get(IMAGE_PATH + QUERY);
    expect(updated.status).toBe(200);
    expect(updated.body).not.toEqual(initial.body);
    expect((await request(app).get(IMAGE_PATH)).body).toEqual(replacement);

    await rm(source);
    expect((await request(app).get(IMAGE_PATH + QUERY)).status).toBe(404);
  });

  it('supports a separate private prewarm directory without writing to the source tree', async () => {
    const cache = path.join(fixture, 'preview-cache');
    const prewarmer = createHomeLogoThumbnailStore(uploadDir, cache);
    expect(await prewarmer.warm([RELATIVE_PATH])).toEqual({ ready: 1, unavailable: 0 });
    expect(await readdir(uploadDir)).toEqual(['cems-wpms']);
    expect(await readdir(cache)).toHaveLength(1);

    const app = makeApp(createHomeLogoThumbnailStore(uploadDir, cache));
    expect((await request(app).get(IMAGE_PATH + QUERY)).headers['content-type']).toBe('image/webp');
  });

  it('does not persist into a symlinked cache directory', async () => {
    const outside = path.join(fixture, 'external');
    const privateRoot = path.join(uploadDir, '.private');
    await mkdir(outside);
    await mkdir(privateRoot);
    await symlink(outside, path.join(privateRoot, 'home-logo-thumbnails'), 'junction');

    await store.warm([RELATIVE_PATH]);
    expect(await readdir(outside)).toEqual([]);
  });

  it('does not read an aliased path into a different directory', async () => {
    const parent = path.dirname(path.join(uploadDir, STORAGE_KEY));
    const outside = path.join(fixture, 'unrelated');
    await rm(parent, { recursive: true });
    await mkdir(outside);
    await writeFile(path.join(outside, path.basename(STORAGE_KEY)), original);
    await symlink(outside, parent, 'junction');

    expect((await request(makeApp()).get(IMAGE_PATH + QUERY)).status).toBe(404);
  });
});

async function makeJpeg(background: string, orientation?: number): Promise<Buffer> {
  const image = sharp({ create: { width: 640, height: 480, channels: 3, background } });
  if (orientation) image.withMetadata({ orientation });
  return image.jpeg().toBuffer();
}
