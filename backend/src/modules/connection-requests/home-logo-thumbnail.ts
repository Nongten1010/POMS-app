import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from 'express';
import sharp from 'sharp';
import { MAX_DOCUMENT_FILE_SIZE_BYTES } from './connection-request-document-image.service';

const HOME_LOGO_QUERY = 'variant=home-v1';
const DOCUMENT_IMAGE_PATH =
  /^\/cems-wpms\/document-images\/\d{4}\/(?:0[1-9]|1[0-2])\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.(?:jpe?g|png)$/i;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const MAX_JPEG_PIXELS = 100_000_000;
const MAX_PNG_PIXELS = 50_000_000;
const MAX_THUMBNAIL_BYTES = 32 * 1024;
const MAX_THUMBNAILS = 512;
const MAX_CONCURRENT = 2;
const MAX_PENDING = 256;
const UNSAFE_SOURCE = Symbol('unsafe thumbnail source');
const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

interface ThumbnailSource {
  uploadRoot: string;
  path: string;
  size: number;
  key: string;
}

type ThumbnailLookup = Buffer | null | typeof UNSAFE_SOURCE | (() => void);

export interface HomeLogoThumbnailStore {
  lookup(relativePath: string): Promise<ThumbnailLookup>;
  /** Paths are relative to the upload root, with a leading slash and no query. */
  warm(paths: Iterable<string>): Promise<{ ready: number; unavailable: number }>;
}

export function homeLogoThumbnailUrl(
  fileUrl: string | null,
  publicBaseUrl: string,
  uploadPublicPath: string,
): string | null {
  if (
    !fileUrl ||
    fileUrl.includes('?') ||
    !homeLogoThumbnailUploadPath(fileUrl, publicBaseUrl, uploadPublicPath)
  ) {
    return fileUrl;
  }
  const url = new URL(fileUrl);
  url.search = HOME_LOGO_QUERY;
  return url.href;
}

export function homeLogoThumbnailUploadPath(
  fileUrl: string | null,
  publicBaseUrl: string,
  uploadPublicPath: string,
): string | null {
  if (!fileUrl || fileUrl.includes('#')) return null;
  try {
    const url = new URL(fileUrl);
    const publicPath = uploadPublicPath.replace(/\/+$/, '');
    const relativePath = url.pathname.slice(publicPath.length);
    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      url.origin !== new URL(publicBaseUrl).origin ||
      url.username ||
      url.password ||
      (fileUrl.includes('?') && url.search !== `?${HOME_LOGO_QUERY}`) ||
      !url.pathname.startsWith(publicPath) ||
      !DOCUMENT_IMAGE_PATH.test(relativePath)
    ) {
      return null;
    }
    return relativePath;
  } catch {
    return null;
  }
}

export function createHomeLogoThumbnailStore(
  uploadDir: string,
  cacheDirectory?: string,
): HomeLogoThumbnailStore {
  const thumbnails = new Map<string, Buffer | null>();
  const pending = new Map<string, Promise<Buffer | null>>();
  const waiters: Array<() => void> = [];
  let active = 0;

  async function identifySource(
    relativePath: string,
  ): Promise<ThumbnailSource | null | typeof UNSAFE_SOURCE> {
    if (!DOCUMENT_IMAGE_PATH.test(relativePath)) return null;
    const uploadRoot = await realpath(uploadDir);
    const expectedPath = path.join(uploadRoot, relativePath.slice(1));
    const source = await realpath(expectedPath);
    // Reject nested links, including links to another upload directory or .private.
    if (path.relative(expectedPath, source) !== '') return UNSAFE_SOURCE;

    const info = await stat(source);
    if (!info.isFile() || info.size <= 0 || info.size > MAX_DOCUMENT_FILE_SIZE_BYTES) return null;

    const key = createHash('sha256')
      .update(
        JSON.stringify([HOME_LOGO_QUERY, source, info.ino, info.size, info.mtimeMs, info.ctimeMs]),
      )
      .digest('hex');
    return { uploadRoot, path: source, size: info.size, key };
  }

  function remember(key: string, body: Buffer | null): Buffer | null {
    thumbnails.delete(key);
    thumbnails.set(key, body);
    if (thumbnails.size > MAX_THUMBNAILS) {
      const oldest = thumbnails.keys().next();
      if (!oldest.done) thumbnails.delete(oldest.value);
    }
    return body;
  }

  async function cachedThumbnail(source: ThumbnailSource): Promise<Buffer | null | undefined> {
    const existing = thumbnails.get(source.key);
    if (existing !== undefined) return remember(source.key, existing);

    const body = await readCachedThumbnail(source, cacheDirectory).catch(() => undefined);
    return body === undefined ? undefined : remember(source.key, body);
  }

  function enqueue(source: ThumbnailSource): Promise<Buffer | null> {
    const existing = pending.get(source.key);
    if (existing) return existing;
    if (pending.size >= MAX_PENDING) return Promise.resolve(null);

    const conversion = (async () => {
      if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiters.push(resolve));
      else active += 1;

      try {
        // Another request or process may have prepared this image during the wait.
        const cached = await cachedThumbnail(source);
        if (cached !== undefined) return cached;
        const body = await encodeThumbnail(source.path, source.size);
        await persistThumbnail(source, body, cacheDirectory).catch(() => undefined);
        return remember(source.key, body);
      } finally {
        const next = waiters.shift();
        if (next) next();
        else active -= 1;
      }
    })()
      .catch(() => null)
      .finally(() => pending.delete(source.key));
    pending.set(source.key, conversion);
    return conversion;
  }

  return {
    async lookup(relativePath) {
      const source = await identifySource(relativePath).catch(() => null);
      if (source === null || source === UNSAFE_SOURCE) return source;
      const body = await cachedThumbnail(source);
      if (body !== undefined) return body;

      return () => {
        void enqueue(source);
      };
    },
    async warm(paths) {
      const remaining = new Set(paths).values();
      const counts = { ready: 0, unavailable: 0 };
      await Promise.all(
        Array.from({ length: MAX_CONCURRENT }, async () => {
          for (const relativePath of remaining) {
            const source = await identifySource(relativePath).catch(() => null);
            if (source && source !== UNSAFE_SOURCE && (await enqueue(source))) counts.ready += 1;
            else counts.unavailable += 1;
          }
        }),
      );
      return counts;
    },
  };
}

export function createHomeLogoThumbnailMiddleware(
  uploadDir: string,
  store = createHomeLogoThumbnailStore(uploadDir),
): RequestHandler {
  return async (req, res, next) => {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      !DOCUMENT_IMAGE_PATH.test(req.path) ||
      req.url !== `${req.path}?${HOME_LOGO_QUERY}`
    ) {
      next();
      return;
    }

    const thumbnail = await store.lookup(req.path);
    if (thumbnail === UNSAFE_SOURCE) {
      res.sendStatus(404);
      return;
    }
    if (Buffer.isBuffer(thumbnail)) {
      res.type('image/webp').set('Cache-Control', 'public, max-age=86400').send(thumbnail);
      return;
    }

    if (req.method === 'GET' && typeof thumbnail === 'function') res.once('finish', thumbnail);
    // Keep the original visible without caching a full file under the thumbnail URL.
    res.set('Cache-Control', 'no-store');
    next();
  };
}

async function privateCacheDirectory(
  uploadRoot: string,
  cacheDirectory: string | undefined,
  create: boolean,
): Promise<string> {
  if (!cacheDirectory) {
    const privateRoot = await cacheSubdirectory(uploadRoot, '.private', create);
    return cacheSubdirectory(privateRoot, 'home-logo-thumbnails', create);
  }

  const override = path.resolve(cacheDirectory);
  const parent = await realpath(path.dirname(override));
  const relative = path.relative(uploadRoot, path.join(parent, path.basename(override)));
  const outsideUploads =
    relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
  if (!outsideUploads && !relative.startsWith(`.private${path.sep}`)) {
    throw new Error('Home thumbnail cache must be outside public uploads');
  }
  return cacheSubdirectory(parent, path.basename(override), create);
}

async function cacheSubdirectory(parent: string, name: string, create: boolean): Promise<string> {
  const directory = path.join(parent, name);
  if (create) {
    try {
      await mkdir(directory, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  if (!(await lstat(directory)).isDirectory()) throw new Error('Invalid Home thumbnail cache');
  return directory;
}

async function readCachedThumbnail(
  source: ThumbnailSource,
  cacheDirectory: string | undefined,
): Promise<Buffer | null | undefined> {
  const directory = await privateCacheDirectory(source.uploadRoot, cacheDirectory, false);
  const filename = path.join(directory, `${source.key}.webp`);
  if (!(await lstat(filename)).isFile()) return undefined;
  const file = await open(filename, READ_FLAGS);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_THUMBNAIL_BYTES) return undefined;
    if (info.size === 0) return null;
    const body = Buffer.alloc(info.size);
    const { bytesRead } = await file.read(body, 0, info.size, 0);
    if (
      bytesRead !== info.size ||
      body.toString('ascii', 0, 4) !== 'RIFF' ||
      body.toString('ascii', 8, 12) !== 'WEBP'
    ) {
      return undefined;
    }
    return body;
  } finally {
    await file.close();
  }
}

async function persistThumbnail(
  source: ThumbnailSource,
  body: Buffer | null,
  cacheDirectory: string | undefined,
): Promise<void> {
  const directory = await privateCacheDirectory(source.uploadRoot, cacheDirectory, true);
  const destination = path.join(directory, `${source.key}.webp`);
  const temporary = path.join(directory, `${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, body ?? Buffer.alloc(0), { flag: 'wx', mode: 0o600 });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function encodeThumbnail(source: string, size: number): Promise<Buffer | null> {
  const file = await open(source, READ_FLAGS);
  const contents = Buffer.alloc(size);
  try {
    const { bytesRead } = await file.read(contents, 0, size, 0);
    if (bytesRead !== size) return null;
  } finally {
    await file.close();
  }

  const isPng = contents.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  const isJpeg = contents.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE);
  if (!isPng && !isJpeg) return null;

  const thumbnail = await sharp(contents, {
    limitInputPixels: isPng ? MAX_PNG_PIXELS : MAX_JPEG_PIXELS,
  })
    .rotate()
    .resize(192, 192, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer()
    .catch(() => null);
  return thumbnail && thumbnail.length < size && thumbnail.length <= MAX_THUMBNAIL_BYTES
    ? thumbnail
    : null;
}
