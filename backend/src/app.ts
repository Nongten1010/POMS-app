import { uploadContentDisposition } from './shared/utils/upload-file-policy';
import express, { Application, Request, Response } from 'express';
import path from 'node:path';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './shared/middlewares/errorHandler';
import { createUploadRejectionObserver } from './shared/middlewares/upload-rejection-observer';
import { authRoutes } from './modules/auth/auth.routes';
import { usersRoutes } from './modules/users/users.routes';
import { eligibleFactoriesRoutes } from './modules/eligible-factories/eligible-factories.routes';
import { connectedMeasurementPointsRoutes } from './modules/connection-requests/connected-measurement-points.routes';
import {
  connectionRequestsRoutes,
  operatorFactoryDashboardRoutes,
  operatorFactoryRoutes,
  publicFactoryMapPointRoutes,
} from './modules/connection-requests/connection-requests.routes';
import {
  createHomeLogoThumbnailMiddleware,
  createHomeLogoThumbnailStore,
} from './modules/connection-requests/home-logo-thumbnail';
import { deviceConnectionsRoutes } from './modules/device-connections/device-connections.routes';
import { parameterValuesRoutes } from './modules/parameter-values/parameter-values.routes';
import {
  factoryLastHourRoutes,
  integrationsRoutes,
} from './modules/integrations/integrations.routes';
import { alertEventsRoutes } from './modules/alert-events/alert-events.routes';
import { alertEmailPreviewRoutes } from './modules/alert-emails/alert-email-preview';
import { alertEmailHistoryRoutes } from './modules/alert-emails/alert-email-history';
import { emailTestRoutes } from './modules/email-test/email-test.routes';
import { officerNotificationEmailRecipientsRoutes } from './modules/officer-notification-email-recipients/officer-notification-email-recipients.routes';
import { monitoringPointFormsRoutes } from './modules/monitoring-point-forms/monitoring-point-forms.routes';
import { bodCodDeviationReportsRoutes } from './modules/bod-cod-deviations/bod-cod-deviation-reports.routes';
import { preserveDeviceValuePrecision } from './modules/bod-cod-deviations/bod-cod-deviation-reports.validator';
import { kwpFormReportsRoutes } from './modules/kwp-form-reports/kwp-form-reports.routes';
import { kwpFormSubmissionsRoutes } from './modules/kwp-form-submissions/kwp-form-submissions.routes';
import { apiDocsRoutes } from './modules/api-docs/api-docs.routes';
import { pomsFactoriesRoutes } from './modules/poms-factories/poms-factories.routes';
import { lawsRoutes } from './modules/laws/laws.routes';
import { faqsRoutes } from './modules/faqs/faqs.routes';
import { menuBadgesRoutes } from './modules/menu-badges/menu-badges.routes';
import { generalInformationRoutes } from './modules/general-information/general-information.routes';
import { chatErrorHandler, createChatRoutes } from './modules/chat/chat.routes';

export function createApp(
  homeLogoThumbnailStore = createHomeLogoThumbnailStore(env.UPLOAD_DIR),
): Application {
  const app = express();
  app.locals.homeLogoThumbnailStore = homeLogoThumbnailStore;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(compression());
  app.use(cookieParser());
  app.use(createUploadRejectionObserver(env.API_PREFIX));
  const bodCodPath = `${env.API_PREFIX}/bod-cod-deviation-reports`;
  const bodCodJson = express.json({ limit: '1mb', reviver: preserveDeviceValuePrecision });
  app.post(bodCodPath, bodCodJson);
  app.put(`${bodCodPath}/:id/resubmission`, bodCodJson);
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  const privateUploadPublicPath = `${env.UPLOAD_PUBLIC_PATH.replace(/\/+$/, '')}/.private`;
  app.use(privateUploadPublicPath, (_req: Request, res: Response) => {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'File not found' },
    });
  });
  app.use(
    env.UPLOAD_PUBLIC_PATH,
    createHomeLogoThumbnailMiddleware(env.UPLOAD_DIR, homeLogoThumbnailStore),
  );
  app.use(
    env.UPLOAD_PUBLIC_PATH,
    express.static(path.resolve(env.UPLOAD_DIR), {
      dotfiles: 'deny',
      fallthrough: false,
      index: false,
      maxAge: '1d',
      setHeaders: (res, filePath) => {
        const extension = path.extname(filePath).toLowerCase();
        const previewTypes: Record<string, string> = {
          '.pdf': 'application/pdf',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
        };
        const mimeType = previewTypes[extension] ?? 'application/octet-stream';
        res.setHeader('Content-Type', mimeType);
        res.setHeader(
          'Content-Disposition',
          uploadContentDisposition(path.basename(filePath), mimeType),
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ success: true, status: 'ok', timestamp: new Date().toISOString() });
  });

  app.get(env.API_PREFIX, (_req: Request, res: Response) => {
    res.json({ success: true, message: 'POMS API', version: '0.1.0' });
  });

  app.use('/integrations/lasthour', factoryLastHourRoutes);

  if (env.API_DOCS_ENABLED) {
    app.use(env.API_PREFIX, apiDocsRoutes);
  }
  app.use(`${env.API_PREFIX}/auth`, authRoutes);
  app.use(`${env.API_PREFIX}/me`, menuBadgesRoutes);
  app.use(`${env.API_PREFIX}/general-information`, generalInformationRoutes);
  app.use(`${env.API_PREFIX}/chat`, createChatRoutes());
  app.use(`${env.API_PREFIX}/chat`, chatErrorHandler);
  app.use(`${env.API_PREFIX}/users`, usersRoutes);
  app.use(`${env.API_PREFIX}/eligible-factories`, eligibleFactoriesRoutes);
  app.use(`${env.API_PREFIX}/poms-factories`, pomsFactoriesRoutes);
  app.use(`${env.API_PREFIX}/connected-measurement-points`, connectedMeasurementPointsRoutes);
  app.use(`${env.API_PREFIX}/public/factory-map-points`, publicFactoryMapPointRoutes);
  app.use(`${env.API_PREFIX}/operator-factory-dashboard`, operatorFactoryDashboardRoutes);
  app.use(`${env.API_PREFIX}/operator-factories`, operatorFactoryRoutes);
  app.use(`${env.API_PREFIX}/cems-wpms-requests`, connectionRequestsRoutes);
  app.use(`${env.API_PREFIX}/device-connections`, deviceConnectionsRoutes);
  app.use(`${env.API_PREFIX}/parameter-values`, parameterValuesRoutes);
  app.use(`${env.API_PREFIX}/monitoring-point-forms`, monitoringPointFormsRoutes);
  app.use(bodCodPath, bodCodDeviationReportsRoutes);
  app.use(`${env.API_PREFIX}/kwp-form-reports`, kwpFormReportsRoutes);
  app.use(`${env.API_PREFIX}/kwp-form-submissions`, kwpFormSubmissionsRoutes);
  app.use(`${env.API_PREFIX}/integrations`, integrationsRoutes);
  app.use(`${env.API_PREFIX}/alert-events`, alertEventsRoutes);
  app.use(`${env.API_PREFIX}/alert-email-previews`, alertEmailPreviewRoutes);
  app.use(`${env.API_PREFIX}/alert-email-deliveries`, alertEmailHistoryRoutes);
  app.use(`${env.API_PREFIX}/email-test`, emailTestRoutes);
  app.use(`${env.API_PREFIX}/laws`, lawsRoutes);
  app.use(`${env.API_PREFIX}/faqs`, faqsRoutes);
  // Admin-managed email recipients for connection-request officer notifications.
  app.use(
    `${env.API_PREFIX}/officer-notification-email-recipients`,
    officerNotificationEmailRecipientsRoutes,
  );
  // TODO: mount more feature routes when ready
  // app.use(`${env.API_PREFIX}/factories`, factoriesRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
