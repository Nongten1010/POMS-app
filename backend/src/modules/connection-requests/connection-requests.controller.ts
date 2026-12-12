import { NextFunction, Request, Response } from 'express';
import { StatusCodes } from 'http-status-codes';
import { pipeline } from 'node:stream/promises';
import { env } from '../../config/env';
import { getScopeDetails } from '../../shared/middlewares/authorize';
import { createDeviceConnectionConfigRequestSchema } from '../device-connections/device-connections.validator';
import type { RegionalAccessDTO } from '../auth/regional-access';
import { sendDocumentImageCreated } from './connection-request-document-image.response';
import { createConnectionRequestDocumentImageService } from './connection-request-document-image.service';
import { connectionRequestsService } from './connection-requests.service';
import { homeLogoThumbnailUrl } from './home-logo-thumbnail';
import { canOmitParameterRequestSections } from './parameter-request-policy';
import {
  calendarStatusDetailsQuerySchema,
  calendarStatusQuerySchema,
  connectedMeasurementPointDetailParamsSchema,
  measurementCsvExportQuerySchema,
  measurementStatisticsQuerySchema,
  measurementMinutesQuerySchema,
} from '../parameter-values/parameter-values.validator';
import {
  addMeasurementPointRequestSchema,
  addParameterRequestSchema,
  officerAddParameterRequestSchema,
  cancelConnectionRequestSchema,
  changeConnectionRequestStatusSchema,
  confirmConnectionSchema,
  connectedMeasurementPointParamsSchema,
  connectionRequestDeviceConfigParamsSchema,
  connectionRequestIdParamsSchema,
  createConnectionRequestSchema,
  deviceConfigFormQuerySchema,
  directConnectionRequestSchema,
  factoryGeneralParamsSchema,
  listConnectedMeasurementPointsQuerySchema,
  listConnectionRequestTableRowsQuerySchema,
  listConnectionRequestsQuerySchema,
  listOperatorFactoryOverviewQuerySchema,
  listOperatorFactoriesQuerySchema,
  listPublicFactoryMapPointsQuerySchema,
  operatorFactoryFavoriteParamsSchema,
  operatorFactoryFavoriteSchema,
  resubmitConnectionRequestSchema,
  reviewConnectionRequestSchema,
  verifyConnectionSchema,
} from './connection-requests.validator';

export const connectionRequestsController = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listConnectionRequestsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.list(
        query,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listTableRows(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listConnectionRequestTableRowsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listTableRows(
        query,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listOperatorFactories(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listOperatorFactoriesQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listOperatorFactories(
        actorUserId,
        getScopeDetails(req, 'factories:view'),
        query,
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listOfficerEligibleFactories(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listOperatorFactoriesQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listOfficerEligibleFactories(
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        query,
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listOperatorFactoryDashboard(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listOperatorFactoriesQuerySchema.parse(req.query);
      const dashboardScope = getScopeDetails(req, 'dashboard:view');
      const result = await connectionRequestsService.listOperatorFactoryDashboard(
        actorUserId,
        dashboardScope,
        { ...query, connectedOnly: true },
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({
        success: true,
        ...result,
        data: withHomeLogoThumbnails(req, result.data),
      });
    } catch (err) {
      next(err);
    }
  },

  async listOperatorFactoryOverview(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actor = requireAuthenticatedActor(req);
      const query = listOperatorFactoryOverviewQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listOperatorFactoryOverview(actor.id, query);
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listPublicFactoryMapPoints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = listPublicFactoryMapPointsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listPublicFactoryMapPoints(query);
      res.status(StatusCodes.OK).json({
        success: true,
        ...result,
        data: withHomeLogoThumbnails(req, result.data),
      });
    } catch (err) {
      next(err);
    }
  },

  async setOperatorFactoryFavorite(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { factoryId } = operatorFactoryFavoriteParamsSchema.parse(req.params);
      const { isFavorite } = operatorFactoryFavoriteSchema.parse(req.body);
      const data = await connectionRequestsService.setOperatorFactoryFavorite(
        factoryId,
        isFavorite,
        actorUserId,
        getScopeDetails(req, 'dashboard:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getFactoryGeneral(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { factoryId } = factoryGeneralParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getFactoryGeneral(
        factoryId,
        actorUserId,
        getScopeDetails(req, 'factories:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async listConnectedMeasurementPoints(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const query = listConnectedMeasurementPointsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.listConnectedMeasurementPoints(
        query,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listRequestsForConnectedMeasurementPoint(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointParamsSchema.parse(req.params);
      const result = await connectionRequestsService.listDetails(
        { stationId },
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async listConnectedMeasurementPointDetailsForFactory(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { factoryId } = factoryGeneralParamsSchema.parse(req.params);
      const result = await connectionRequestsService.getConnectedMeasurementPointDetailsByFactory(
        factoryId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getAddParameterFormDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getAddParameterFormDetail(
        stationId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getCurrentDeviceConfigFormDetail(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getCurrentDeviceConfigFormDetail(
        stationId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async saveCurrentDeviceConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointParamsSchema.parse(req.params);
      const payload = createDeviceConnectionConfigRequestSchema.parse(req.body);
      const data =
        'configs' in payload
          ? await connectionRequestsService.saveCurrentDeviceConfigs(
              stationId,
              payload,
              actorUserId,
              getScopeDetails(req, 'cems_wpms_requests:edit'),
              ...getRegionalAccessArg(req),
            )
          : await connectionRequestsService.saveCurrentDeviceConfig(
              stationId,
              payload,
              actorUserId,
              getScopeDetails(req, 'cems_wpms_requests:edit'),
              ...getRegionalAccessArg(req),
            );
      res.status(StatusCodes.CREATED).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getMeasurementMinutes(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointDetailParamsSchema.parse(req.params);
      const query = measurementMinutesQuerySchema.parse(req.query);
      const result = await connectionRequestsService.getMeasurementMinutes(
        stationId,
        query,
        actorUserId,
        getScopeDetails(req, 'dashboard.stats:view'),
        ...getRegionalAccessArg(req),
      );
      res.setHeader('Cache-Control', 'no-store');
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getMeasurementStatistics(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointDetailParamsSchema.parse(req.params);
      const query = measurementStatisticsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.getMeasurementStatistics(
        stationId,
        query,
        actorUserId,
        getScopeDetails(req, 'dashboard.stats:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getCalendarStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointDetailParamsSchema.parse(req.params);
      const query = calendarStatusQuerySchema.parse(req.query);
      const result = await connectionRequestsService.getCalendarStatus(
        stationId,
        query,
        actorUserId,
        getScopeDetails(req, 'dashboard.stats:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getCalendarStatusDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointDetailParamsSchema.parse(req.params);
      const query = calendarStatusDetailsQuerySchema.parse(req.query);
      const result = await connectionRequestsService.getCalendarStatusDetails(
        stationId,
        query,
        actorUserId,
        getScopeDetails(req, 'dashboard.stats:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getMeasurementCsvExport(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { stationId } = connectedMeasurementPointDetailParamsSchema.parse(req.params);
      const query = measurementCsvExportQuerySchema.parse(req.query);
      const result = await connectionRequestsService.getMeasurementCsvExport(
        stationId,
        query,
        actorUserId,
        getScopeDetails(req, 'dashboard.stats:export'),
        ...getRegionalAccessArg(req),
      );

      res.status(StatusCodes.OK);
      res.setHeader('Content-Type', result.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
      await pipeline(result.stream, res);
    } catch (err) {
      next(err);
    }
  },

  async uploadDocumentImage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      requireActorUserId(req);
      const service = createConnectionRequestDocumentImageService({
        uploadDir: env.UPLOAD_DIR,
        publicPath: env.UPLOAD_PUBLIC_PATH,
        publicBaseUrl: getPublicBaseUrl(req),
      });
      const documentImage = await service.createDocumentImage({
        title: getSingleBodyValue(req.body.title),
        description: getSingleBodyValue(req.body.description),
        link: getSingleBodyValue(req.body.link),
        file: req.file
          ? {
              buffer: req.file.buffer,
              originalName: req.file.originalname,
              mimeType: req.file.mimetype,
              size: req.file.size,
            }
          : null,
      });
      sendDocumentImageCreated(res, documentImage);
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getById(
        id,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getForm(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getForm(
        id,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getPreviousRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { factoryId } = factoryGeneralParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getPreviousRequest(
        factoryId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getDetail(
        id,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getDeviceConfigFormDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const { stationId } = deviceConfigFormQuerySchema.parse(req.query);
      const data = await connectionRequestsService.getDeviceConfigFormDetail(
        id,
        stationId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async getSingleDeviceConfigFormDetail(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id, configId } = connectionRequestDeviceConfigParamsSchema.parse(req.params);
      const data = await connectionRequestsService.getSingleDeviceConfigFormDetail(
        id,
        configId,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:view'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const payload = createConnectionRequestSchema.parse(req.body);
      const data = await connectionRequestsService.create(payload, actorUserId);
      res.status(StatusCodes.CREATED).location(`${req.baseUrl}/${data.id}`).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createMeasurementPointRequest(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const actor = requireAuthenticatedActor(req);
      const payload = addMeasurementPointRequestSchema.parse(req.body);
      const data = await connectionRequestsService.createMeasurementPointRequest(payload, {
        actorUserId: actor.id,
        userType: actor.userType,
        roles: actor.roles,
        editScope: getScopeDetails(req, 'cems_wpms_requests:edit'),
        directConnectScope: getScopeDetails(req, 'cems_wpms_requests:direct_connect'),
        regionalAccess: actor.regionalAccess,
      });
      res.status(StatusCodes.CREATED).location(`${req.baseUrl}/${data.id}`).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createDirectConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireAuthenticatedActor(req);
      const payload = directConnectionRequestSchema.parse(req.body);
      const data = await connectionRequestsService.createDirectConnection(payload, {
        actorUserId: actor.id,
        userType: actor.userType,
        roles: actor.roles,
        scope: getScopeDetails(req, 'cems_wpms_requests:direct_connect'),
        regionalAccess: actor.regionalAccess,
      });
      res.status(StatusCodes.CREATED).location(`${req.baseUrl}/${data.id}`).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async createParameterRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actor = requireAuthenticatedActor(req);
      const editScope = getScopeDetails(req, 'cems_wpms_requests:edit');
      const schema = canOmitParameterRequestSections({ editScope })
        ? officerAddParameterRequestSchema
        : addParameterRequestSchema;
      const payload = schema.parse(req.body);
      const data = await connectionRequestsService.createParameterRequest(payload, {
        actorUserId: actor.id,
        userType: actor.userType,
        roles: actor.roles,
        editScope,
        viewScope: getScopeDetails(req, 'cems_wpms_requests:view'),
        regionalAccess: actor.regionalAccess ?? undefined,
      });
      res.status(StatusCodes.CREATED).location(`${req.baseUrl}/${data.id}`).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async resubmit(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = resubmitConnectionRequestSchema.parse(req.body);
      const data = await connectionRequestsService.resubmit(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:edit'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async review(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = reviewConnectionRequestSchema.parse(req.body);
      const data = await connectionRequestsService.review(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:approve'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async changeStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = changeConnectionRequestStatusSchema.parse(req.body);
      const data = await connectionRequestsService.changeStatus(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:approve'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = cancelConnectionRequestSchema.parse(req.body);
      const data = await connectionRequestsService.cancel(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:edit'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async createDeviceConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = createDeviceConnectionConfigRequestSchema.parse(req.body);
      if ('configs' in payload) {
        const data = await connectionRequestsService.createDeviceConfigs(
          id,
          payload,
          actorUserId,
          getScopeDetails(req, 'cems_wpms_requests:edit'),
          ...getRegionalAccessArg(req),
        );
        res.status(StatusCodes.CREATED).json({
          success: true,
          data,
        });
        return;
      }

      const data = await connectionRequestsService.createDeviceConfig(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:edit'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.CREATED).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },

  async confirmConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = confirmConnectionSchema.parse(req.body);
      const data = await connectionRequestsService.confirmConnection(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:edit'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  async verifyConnection(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const actorUserId = requireActorUserId(req);
      const { id } = connectionRequestIdParamsSchema.parse(req.params);
      const payload = verifyConnectionSchema.parse(req.body);
      const data = await connectionRequestsService.verifyConnection(
        id,
        payload,
        actorUserId,
        getScopeDetails(req, 'cems_wpms_requests:approve'),
        ...getRegionalAccessArg(req),
      );
      res.status(StatusCodes.OK).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
};

function requireActorUserId(req: Request): number {
  return requireAuthenticatedActor(req).id;
}

function requireAuthenticatedActor(req: Request): NonNullable<Request['user']> {
  const actor = req.user;
  if (!actor) throw new Error('Authenticated user missing from request');
  return actor;
}

function getRegionalAccessArg(req: Request): [] | [RegionalAccessDTO] {
  return req.user?.regionalAccess ? [req.user.regionalAccess] : [];
}

function getSingleBodyValue(value: unknown): string | null {
  if (Array.isArray(value)) return getSingleBodyValue(value[0]);
  return typeof value === 'string' ? value : null;
}

function getPublicBaseUrl(req: Request): string {
  if (env.PUBLIC_BASE_URL) return env.PUBLIC_BASE_URL;
  return `${req.protocol}://${req.get('host')}`;
}

function withHomeLogoThumbnails<T extends { factoryLogoUrl: string | null }>(
  req: Request,
  rows: T[],
): T[] {
  const publicBaseUrl = getPublicBaseUrl(req);
  return rows.map((row) => ({
    ...row,
    factoryLogoUrl: homeLogoThumbnailUrl(row.factoryLogoUrl, publicBaseUrl, env.UPLOAD_PUBLIC_PATH),
  }));
}
