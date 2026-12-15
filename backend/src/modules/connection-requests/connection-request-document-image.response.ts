import type { Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { logger } from '../../config/logger';
import type { StoredDocumentImage } from './connection-request-document-image.service';
import { CONNECTION_REQUEST_DOCUMENT_TITLE } from './connection-requests.types';
import type { HomeLogoThumbnailStore } from './home-logo-thumbnail';

export function sendDocumentImageCreated(res: Response, documentImage: StoredDocumentImage): void {
  const { storageKey, ...data } = documentImage;
  const store = res.app.locals.homeLogoThumbnailStore as HomeLogoThumbnailStore | undefined;

  if (
    store &&
    storageKey &&
    data.title === CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO &&
    (data.fileType === 'image/jpeg' || data.fileType === 'image/png')
  ) {
    res.once('finish', () => {
      if (res.statusCode !== StatusCodes.CREATED) return;

      void Promise.resolve()
        .then(() => store.warm([`/${storageKey}`]))
        .catch((error: unknown) => {
          logger.warn('[home] Failed to prepare uploaded logo preview', {
            errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
          });
        });
    });
  }

  res.status(StatusCodes.CREATED).json({ success: true, data });
}
