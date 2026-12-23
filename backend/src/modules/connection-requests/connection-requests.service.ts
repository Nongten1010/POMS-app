import { resolveMeasurementParameterFamily } from '../parameter-values/measurement-parameter-columns';
import { readMeasurementMinutes } from '../parameter-values/measurement-minutes';
import { isExcludedMonitoringPointStatus } from '../poms-factories/connected-point-visibility';
import { loadInBatches } from '../../shared/utils/sql-batches';
import { deriveCurrentParameterDetails } from '../../shared/utils/current-parameter-details';
import {
  approvedParameterLabel,
  alignPointInstruments,
  parameterKey,
} from '../poms-factories/poms-measurement-point-parameters';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/AppError';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { isCanonicalFactoryProfilesEnabled } from '../factory-profiles/factory-profile-mode';
import { isFactoryType88 } from '../../shared/utils/factory-type-scope';
import { toCanonicalStatusDateTime } from '../device-connections/device-connection-status-datetime';
import { deviceConnectionsService } from '../device-connections/device-connections.service';
import { normalizeDeviceConfigsForForm } from '../device-connections/normalize-device-config-form';
import { mergeSchedules } from '../device-connections/add-parameter-device-configs';
import type {
  CreateDeviceConnectionConfigInput,
  CreateDeviceConnectionConfigsInput,
  DeviceConnectionConfigDTO,
} from '../device-connections/device-connections.types';
import { measurementDisplayValue } from '../parameter-values/parameter-status';
import {
  evaluateHomeMeasurementRows,
  parameterValuesService,
} from '../parameter-values/parameter-values.service';
import { homeHourlySnapshotRepository } from '../parameter-values/home-hourly-snapshot.repository';
import {
  formatHomeHourlyCutoff,
  isHomeHourlyStationId as isSafeStationId,
  latestCompletedBangkokHourAt,
  toBangkokDateHour,
} from '../parameter-values/home-hourly-snapshot-time';
import type { PermissionScopeDetails } from '../auth/permissions';
import type { RegionalAccessDTO } from '../auth/regional-access';
import { resolveAssignedRegions } from '../auth/regional-access';
import { eligibleFactoriesService } from '../eligible-factories/eligible-factories.service';
import {
  type FactoryAreaNamesInput,
  normalizeFactoryAreaNamesForRead,
} from '../eligible-factories/factory-area-names';
import type { SelectedEligibleFactoryDTO } from '../eligible-factories/eligible-factories.types';
import type {
  CalendarStatusDetailsQuerySchemaInput,
  CalendarStatusQuerySchemaInput,
  MeasurementCsvExportQuerySchemaInput,
  MeasurementStatisticsQuerySchemaInput,
  MeasurementMinutesQuerySchemaInput,
} from '../parameter-values/parameter-values.validator';
import type {
  ParameterEvaluationOptions,
  ParameterValueAccessContext,
} from '../parameter-values/parameter-values.types';
import { connectionRequestsRepository } from './connection-requests.repository';
import {
  createPublicMapHourlyCache,
  type PublicMapHourlyRows,
  type PublicMapHourlySnapshot,
} from './public-map-hourly-cache';
import {
  HOME_POINT_GENERATION,
  CANCELLABLE_CONNECTION_REQUEST_STATUSES,
  CONNECTION_REQUEST_DOCUMENT_TITLE,
  PREVIOUS_REQUEST_GENERAL_FIELDS,
  type PreviousConnectionRequestDTO,
  type PreviousRequestFormData,
  CONNECTION_REQUEST_STATUS,
  CONNECTION_REQUEST_STATUS_LABELS,
  CONNECTION_REQUEST_SUBMISSION_SOURCE,
  CONNECTION_REQUEST_TYPE,
  POMS_MEMBERSHIP_STATUS,
  type AddParameterFormDetailDTO,
  type AddMeasurementPointRequestInput,
  type AddParameterRequestInput,
  type CancelConnectionRequestInput,
  type ChangeConnectionRequestStatusInput,
  type ConnectedMeasurementPointDetailDTO,
  type ConnectionSystemType,
  type ConfirmConnectionInput,
  type ConnectionRequestDTO,
  type ConnectionRequestFactoryTableRowDTO,
  type ConnectionRequestFormDTO,
  type ConnectionRequestDetailDTO,
  type ConnectionRequestStatus,
  type ConnectionRequestTableRowDTO,
  type ConnectionRequestType,
  type ConnectedMeasurementPointModalDetailDTO,
  type CreateConnectionRequestInput,
  type CurrentFactoryMeasurementPointDTO,
  type DeviceConfigFormConnectionDTO,
  type DeviceConfigFormDetailDTO,
  type DeviceConfigFormParameterMappingDTO,
  type DeviceConfigPayloadResponseDTO,
  type DirectConnectionRequestInput,
  type FactoryGeneralDTO,
  type FactoryFavoriteDTO,
  type FactorySummaryDTO,
  type ListConnectedMeasurementPointsQuery,
  type ListConnectionRequestsQuery,
  type ListOperatorFactoriesQuery,
  type ListOperatorFactoryOverviewQuery,
  type ListPublicFactoryMapPointsQuery,
  type MeasurementInstrumentsInput,
  type MeasurementPointDetailsInput,
  type MeasurementPointDTO,
  type MeasurementPointInput,
  type OperatorFactoryDashboardRowDTO,
  type OperatorFactoryEligibilityRequestDTO,
  type OperatorFactoryListRowDTO,
  type OperatorFactoryMeasurementPointDTO,
  type OperatorFactoryOverviewResultDTO,
  type OperatorFactoryOverviewRowDTO,
  type OperatorFactoryParameterStandardDTO,
  type PaginatedConnectionRequestsDTO,
  type PaginatedTableRowsDTO,
  type PublicFactoryMapPointDTO,
  type ResubmitConnectionRequestInput,
  type ReviewConnectionRequestInput,
  type VerifyConnectionInput,
} from './connection-requests.types';
import { resubmitConnectionRequestWithTypeSchema } from './connection-requests.validator';
import {
  canOmitParameterRequestSections,
  type ParameterRequestActorContext,
} from './parameter-request-policy';

interface FactoryAreaReadContext extends FactoryAreaNamesInput {
  province?: string | null;
  newRegistrationNo?: string | null;
  oldRegistrationNo?: string | null;
}

/** Add lookup context without adding fields to the public DTO or changing persisted snapshots. */
async function normalizeReadFactoryAreas<T extends FactoryAreaReadContext>(
  rows: T[],
): Promise<T[]> {
  const resolved = await normalizeFactoryAreaNamesForRead(
    rows.map((row) => ({
      ...row,
      provinceName: row.provinceName?.trim()
        ? row.provinceName
        : row.province?.trim()
          ? row.province
          : row.provinceName,
      factoryRegistrationNoNew:
        row.factoryRegistrationNoNew ??
        row.newRegistrationNo ??
        row.factoryRegistrationNo ??
        row.factoryId ??
        row.oldRegistrationNo,
    })),
  );
  return rows.map((row, index) => ({
    ...row,
    ...(Object.hasOwn(row, 'address') ? { address: resolved[index].address } : {}),
    ...(Object.hasOwn(row, 'provinceName') ? { provinceName: resolved[index].provinceName } : {}),
    ...(Object.hasOwn(row, 'province') && !row.province?.trim()
      ? { province: resolved[index].provinceName ?? row.province }
      : {}),
    ...(Object.hasOwn(row, 'districtName') ? { districtName: resolved[index].districtName } : {}),
    ...(Object.hasOwn(row, 'subdistrictName')
      ? { subdistrictName: resolved[index].subdistrictName }
      : {}),
  }));
}

async function normalizeFactorySummaryMap(
  summaries: Map<string, FactorySummaryDTO>,
): Promise<Map<string, FactorySummaryDTO>> {
  const entries = [...summaries.entries()];
  const resolved = await normalizeReadFactoryAreas(entries.map(([, factory]) => factory));
  return new Map(entries.map(([key], index) => [key, resolved[index]]));
}

const DESIGN_REVIEW_STATUSES: ConnectionRequestStatus[] = [
  CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
  CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
];

let nowProvider = () => new Date();
let useOperatorHomeHourlySnapshots = false;

type OperatorHomePointLookup = Parameters<
  typeof connectionRequestsRepository.listConnectedMeasurementPointsForFactories
>;
const pendingOperatorHomePointReads = new Map<
  string,
  Promise<CurrentFactoryMeasurementPointDTO[]>
>();
const pendingOperatorHomeSnapshotReads = new Map<
  string,
  ReturnType<typeof homeHourlySnapshotRepository.read>
>();

export function enableOperatorHomeHourlySnapshots(): () => void {
  useOperatorHomeHourlySnapshots = true;
  return () => {
    useOperatorHomeHourlySnapshots = false;
  };
}

const publicMapHourlyCache = createPublicMapHourlyCache({ now: () => nowProvider() });
const publicMapHourlyAccess = { actorUserId: 0, scope: 'ALL' } as const;
const DASHBOARD_HOURLY_CONCURRENCY = Math.min(8, env.DB_POOL_MAX);
const PUBLIC_MAP_HOURLY_CONCURRENCY = 2;
const PUBLIC_MAP_HOURLY_REQUEST_WAIT_MS = 15_000;

export function startPublicMapHourlyCache(
  prepareLogos?: (logoUrls: ReadonlySet<string>) => void,
): () => void {
  return publicMapHourlyCache.start(
    (startedAt) => buildPublicMapHourlySnapshot(startedAt, prepareLogos),
    (error) => {
      logger.warn('[public-map] Failed to refresh hourly measurements', {
        errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
      });
    },
  );
}

export async function waitForPublicMapHourlyCache(): Promise<boolean> {
  return Boolean(publicMapHourlyCache.get() ?? (await publicMapHourlyCache.waitForRefresh()));
}

const CONNECTION_TIMEOUT_AUTO_CANCEL_NOTE =
  'ระบบยกเลิกคำขออัตโนมัติเนื่องจากครบกำหนดเชื่อมต่อ 30 วัน';

const FACTORY_LOGO_DOCUMENT_TITLE = 'สัญลักษณ์ของโรงงานหรือโลโก้บริษัท';
const FACTORY_LOGO_DOCUMENT_INDEX = 3;


export interface DirectConnectionActorContext {
  actorUserId: number;
  userType: 'citizen' | 'operator' | 'officer' | 'admin';
  roles: string[];
  scope: AccessScope;
  regionalAccess?: RegionalAccessDTO | null;
}

export interface MeasurementPointSubmissionActorContext {
  actorUserId: number;
  userType: 'citizen' | 'operator' | 'officer' | 'admin';
  roles: string[];
  editScope?: AccessScope;
  directConnectScope?: AccessScope;
  regionalAccess?: RegionalAccessDTO | null;
}

export const connectionRequestsService = {
  setClockForTests(provider: () => Date): void {
    nowProvider = provider;
  },

  async list(
    query: ListConnectionRequestsQuery,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedConnectionRequestsDTO> {
    const { rows, total } = await connectionRequestsRepository.list(query, {
      actorUserId,
      scope: viewScope,
      regionalAccess,
    });
    return { data: await normalizeReadFactoryAreas(rows), meta: { total } };
  },

  async listTableRows(
    query: ListConnectionRequestsQuery,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<ConnectionRequestTableRowDTO>> {
    const { rows, total } = await connectionRequestsRepository.list(query, {
      actorUserId,
      scope: viewScope,
      regionalAccess,
      useAssignedFactoryAccess: true,
    });
    const [factoryMap, currentPomsFactoryNames] = await Promise.all([
      connectionRequestsRepository.findFactorySummariesForRequests(rows),
      connectionRequestsRepository.findCurrentPomsFactoryNamesForRequests(rows),
    ]);
    return {
      data: rows.map((request) =>
        toRequestTableRow(
          request,
          findFactorySummary(request, factoryMap),
          currentPomsFactoryNames.get(request.factoryId) ??
            currentPomsFactoryNames.get(request.factoryRegistrationNo) ??
            null,
        ),
      ),
      meta: { total },
    };
  },

  async listDetails(
    query: ListConnectionRequestsQuery,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<ConnectionRequestDetailDTO>> {
    const { rows, total } = await connectionRequestsRepository.list(query, {
      actorUserId,
      scope: viewScope,
      regionalAccess,
      useAssignedFactoryAccess: true,
    });
    const requests = await normalizeReadFactoryAreas(rows);
    const factoryMap = await normalizeFactorySummaryMap(
      await connectionRequestsRepository.findFactorySummariesForRequests(rows),
    );
    const data = await Promise.all(
      requests.map(async (request) => {
        const deviceConfigs = await deviceConnectionsService.listByRequestId(request.id);
        return {
          ...request,
          factory: findFactorySummary(request, factoryMap),
          deviceConfigs: toDeviceConfigPayloadGroups(deviceConfigs),
        };
      }),
    );

    return { data, meta: { total } };
  },

  async listOperatorFactories(
    actorUserId: number,
    factoryViewScope: AccessScope,
    query: ListOperatorFactoriesQuery = {},
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<OperatorFactoryListRowDTO>> {
    void query;
    const factories = await normalizeReadFactoryAreas(
      await connectionRequestsRepository.listFactoriesForAccess({
        actorUserId,
        scope: factoryViewScope,
        regionalAccess,
      }),
    );
    const eligibleFactories = factories.filter((factory) => factory.isEligible === true);
    const nonEligibleFactoryMasterIds = factories
      .filter((factory) => factory.isEligible !== true && factory.id !== null)
      .map((factory) => factory.id as number);
    const factoryIdByLookupKey = buildFactoryLookupKeyMap(eligibleFactories);
    const factoryIdByEligibleFactoryId = buildEligibleFactoryIdMap(eligibleFactories);
    const [requests, connectedPoints, openEligibilityRequestsByFactoryMasterId] = await Promise.all(
      [
        connectionRequestsRepository.listRequestsForFactories(
          eligibleFactories.map((factory) => factory.factoryId),
        ),
        listCurrentPointsForOperatorFactories(eligibleFactories),
        connectionRequestsRepository.listOpenEligibleFactoryAddRequestsForFactoryMasterIds(
          nonEligibleFactoryMasterIds,
        ),
      ],
    );
    const officerNotificationEmailsByFactory =
      await connectionRequestsRepository.listOfficerNotificationEmailsForFactories(
        eligibleFactories.map((factory) => ({
          factoryId: factory.factoryId,
          provinceName: factory.provinceName ?? factory.province,
          industrialAreaType: factory.industrialAreaType ?? 'OUTSIDE_INDUSTRIAL_ESTATE',
        })),
      );
    const latestRequestByFactory = new Map<string, ConnectionRequestDTO>();
    const measurementPointsByFactory = mapConnectedMeasurementPointsToDashboardFactories(
      connectedPoints,
      factoryIdByLookupKey,
      factoryIdByEligibleFactoryId,
    );

    requests.forEach((request) => {
      if (!latestRequestByFactory.has(request.factoryId)) {
        latestRequestByFactory.set(request.factoryId, request);
      }
    });

    const data = factories.map<OperatorFactoryListRowDTO>((factory) => {
      const id = factory.id ?? `factory-${factory.factoryId}`;
      if (factory.isEligible !== true) {
        return {
          ...toNonEligibleOperatorFactoryTableRow(
            factory,
            factory.id === null
              ? undefined
              : openEligibilityRequestsByFactoryMasterId.get(factory.id),
          ),
          id,
        };
      }

      const latestRequest = latestRequestByFactory.get(factory.factoryId);
      const currentPoints = measurementPointsByFactory.get(factory.factoryId) ?? [];
      return {
        id,
        factoryId: factory.factoryId,
        factoryName: factory.factoryName,
        newRegistrationNo: factory.newRegistrationNo,
        oldRegistrationNo: factory.oldRegistrationNo,
        industryType: factory.businessActivity,
        industryMainOrder:
          factory.industryMainOrder === 'ไม่ระบุ' ? null : factory.industryMainOrder,
        industrySubOrder: factory.industrySubOrder === 'ไม่ระบุ' ? null : factory.industrySubOrder,
        businessActivity: factory.businessActivity,
        eia: factory.eia,
        ...(factory.eiaOther !== undefined ? { eiaOther: factory.eiaOther } : {}),
        projectName: factory.projectName,
        address: factory.address,
        latitude: factory.latitude,
        longitude: factory.longitude,
        province: factory.province,
        industrialEstateName: factory.industrialEstateName ?? null,
        officerNotificationEmails: officerNotificationEmailsByFactory.get(factory.factoryId) ?? [],
        isEligible: factory.isEligible ?? false,
        eligibilityStatus: factory.eligibilityStatus ?? 'ไม่เข้าข่าย',
        monitoringPointCount: currentPoints.length,
        requestStatusCode: latestRequest?.status ?? null,
        eligibilityRequest: null,
        canRequestEligibility: false,
        status: currentPoints[0]?.factoryStatus ?? 'แสดง',
      };
    });

    return { data, meta: { total: data.length } };
  },

  async listOfficerEligibleFactories(
    actorUserId: number,
    viewScope: AccessScope,
    query: ListOperatorFactoriesQuery = {},
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<ConnectionRequestFactoryTableRowDTO>> {
    const result = await eligibleFactoriesService.list(
      {},
      { actorUserId, scope: viewScope, regionalAccess },
    );
    const accessibleFactories = result.data;
    const factoryIdByLookupKey = buildEligibleFactoryLookupKeyMap(accessibleFactories);
    const eligibleFactoryIds = accessibleFactories.map((factory) => factory.id);
    const connectedPoints = await loadInBatches(eligibleFactoryIds, (batch) =>
      connectionRequestsRepository.listConnectedMeasurementPointsForFactories([], batch),
    );
    const measurementPointsByFactory = mapConnectedMeasurementPointsToDashboardFactories(
      connectedPoints,
      factoryIdByLookupKey,
      new Map(accessibleFactories.map((factory) => [factory.id, factory.factoryId])),
    );
    const eligibleFactories = filterEligibleFactoryRowsByQuery(
      accessibleFactories,
      query,
      measurementPointsByFactory,
    );
    const officerNotificationEmailsByFactory =
      await connectionRequestsRepository.listOfficerNotificationEmailsForFactories(
        eligibleFactories.map((factory) => ({
          factoryId: factory.factoryId,
          provinceName: factory.provinceName,
          industrialAreaType: factory.industrialEstateName
            ? 'INDUSTRIAL_ESTATE'
            : 'OUTSIDE_INDUSTRIAL_ESTATE',
        })),
      );

    const data = eligibleFactories.map<ConnectionRequestFactoryTableRowDTO>((factory) => ({
      ...toOfficerEligibleFactoryTableRow(factory),
      status: measurementPointsByFactory.get(factory.factoryId)?.[0]?.factoryStatus ?? 'แสดง',
      officerNotificationEmails: officerNotificationEmailsByFactory.get(factory.factoryId) ?? [],
      monitoringPointCount: filterMeasurementPointsBySystem(
        measurementPointsByFactory.get(factory.factoryId) ?? [],
        query.systemType,
      ).length,
    }));

    return { data, meta: { total: data.length } };
  },

  async listOperatorFactoryDashboard(
    actorUserId: number,
    factoryViewScope: AccessScope,
    query: ListOperatorFactoriesQuery = {},
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<OperatorFactoryDashboardRowDTO>> {
    const startedAt = performance.now();
    const factories = await connectionRequestsRepository.listFactoriesForAccess({
      actorUserId,
      scope: factoryViewScope,
      regionalAccess,
      connectedPomsOnly: query.connectedOnly === true,
      homeDashboard: true,
    });
    const factoriesLoadedAt = performance.now();
    const visibleFactories = factories.filter((factory) => factory.isActive !== false);
    const eligibleVisibleFactories = visibleFactories.filter(
      (factory) => factory.isEligible === true,
    );
    const factoryIdByLookupKey = buildFactoryLookupKeyMap(eligibleVisibleFactories);
    const factoryIdByEligibleFactoryId = buildEligibleFactoryIdMap(eligibleVisibleFactories);
    const factoryLookupKeys = [...factoryIdByLookupKey.keys()];
    const eligibleFactoryIds = [...factoryIdByEligibleFactoryId.keys()];
    const connectedPointLookup: OperatorHomePointLookup =
      eligibleFactoryIds.length > 0 ? [factoryLookupKeys, eligibleFactoryIds] : [factoryLookupKeys];
    if (useOperatorHomeHourlySnapshots) {
      connectedPointLookup[2] = { includeHomeGeneration: true };
    }
    const [normalizedFactories, connectedPoints, favoriteFactoryIds, factoryMainTypeLabels] =
      await Promise.all([
        normalizeReadFactoryAreas(visibleFactories),
        readOperatorHomeConnectedPoints(connectedPointLookup),
        connectionRequestsRepository.listFavoriteFactoryIds(actorUserId),
        listFactoryMainTypeLabelsForDashboard(eligibleVisibleFactories),
      ]);
    const favoriteFactoryIdSet = new Set(favoriteFactoryIds);
    const measurementPointsByFactory = mapConnectedMeasurementPointsToDashboardFactories(
      connectedPoints,
      factoryIdByLookupKey,
      factoryIdByEligibleFactoryId,
    );

    const pointSources = new Map<
      OperatorFactoryMeasurementPointDTO,
      CurrentFactoryMeasurementPointDTO
    >();
    const data = normalizedFactories
      .filter((factory) =>
        isHomeFactoryVisible(measurementPointsByFactory.get(factory.factoryId) ?? []),
      )
      .map<OperatorFactoryDashboardRowDTO>((factory) => {
        const currentMeasurementPoints = homeMeasurementPoints(
          measurementPointsByFactory.get(factory.factoryId) ?? [],
        );
        const baseRow = toFactoryDashboardBaseRow(
          factory,
          currentMeasurementPoints,
          factoryMainTypeLabels,
        );
        baseRow.measurementPoints.forEach((point, index) => {
          pointSources.set(point, currentMeasurementPoints[index]);
        });
        return {
          ...baseRow,
          isFavorite: factory.isEligible === true && favoriteFactoryIdSet.has(factory.factoryId),
          hasLatestHourlyMeasurement: false,
        };
      })
      .filter((factory) => matchesOperatorFactoryDashboardQuery(factory, query));

    const measurementsStartedAt = performance.now();
    const access: ParameterValueAccessContext = {
      actorUserId,
      scope: factoryViewScope,
      ...(regionalAccess ? { regionalAccess } : {}),
    };
    const cutoff = latestCompletedBangkokHourAt(nowProvider());
    const preparedRows = useOperatorHomeHourlySnapshots && cutoff
      ? await readOperatorHomeHourlySnapshots(
          data.flatMap((factory) => factory.measurementPoints),
          pointSources,
          access,
          cutoff,
        )
      : undefined;
    const dataWithLatestHourlyMeasurements = await populateLatestHourlyMeasurements(
      data,
      access,
      'home',
      preparedRows,
      cutoff,
    );
    logger.debug('[operator-factories] Dashboard loaded', {
      factoriesMs: Math.round(factoriesLoadedAt - startedAt),
      metadataMs: Math.round(measurementsStartedAt - factoriesLoadedAt),
      hourlyMs: Math.round(performance.now() - measurementsStartedAt),
      factoryCount: data.length,
    });

    return { data: dataWithLatestHourlyMeasurements, meta: { total: data.length } };
  },

  async listOperatorFactoryOverview(
    actorUserId: number,
    query: ListOperatorFactoryOverviewQuery = {},
  ): Promise<OperatorFactoryOverviewResultDTO> {
    const factories = await normalizeReadFactoryAreas(
      await connectionRequestsRepository.listFactoriesForAccess({
        actorUserId,
        scope: 'OWN_FACTORY',
      }),
    );
    const visibleFactories = factories.filter((factory) => factory.isActive !== false);
    const factoryIdByLookupKey = buildFactoryLookupKeyMap(visibleFactories);
    const factoryIdByEligibleFactoryId = buildEligibleFactoryIdMap(visibleFactories);
    const factoryLookupKeys = [...factoryIdByLookupKey.keys()];
    const eligibleFactoryIds = [...factoryIdByEligibleFactoryId.keys()];
    const [connectedPoints, favoriteFactoryIds, requests, factoryMainTypeLabels] =
      await Promise.all([
        eligibleFactoryIds.length > 0
          ? connectionRequestsRepository.listConnectedMeasurementPointsForFactories(
              factoryLookupKeys,
              eligibleFactoryIds,
            )
          : connectionRequestsRepository.listConnectedMeasurementPointsForFactories(
              factoryLookupKeys,
            ),
        connectionRequestsRepository.listFavoriteFactoryIds(actorUserId),
        connectionRequestsRepository.listRequestsForFactories(factoryLookupKeys),
        listFactoryMainTypeLabelsForDashboard(visibleFactories),
      ]);
    const measurementPointsByFactory = mapConnectedMeasurementPointsToDashboardFactories(
      connectedPoints,
      factoryIdByLookupKey,
      factoryIdByEligibleFactoryId,
    );
    const latestNewConnectionRequestByFactory = mapLatestNewConnectionRequestsToFactories(
      requests,
      factoryIdByLookupKey,
      factoryIdByEligibleFactoryId,
    );
    const favoriteFactoryIdSet = new Set(favoriteFactoryIds);

    const filteredRows = visibleFactories
      .map<OperatorFactoryOverviewRowDTO>((factory) => {
        const currentMeasurementPoints = measurementPointsByFactory.get(factory.factoryId) ?? [];
        const pomsMembershipStatus =
          currentMeasurementPoints.length > 0
            ? POMS_MEMBERSHIP_STATUS.IN_POMS
            : POMS_MEMBERSHIP_STATUS.NOT_IN_POMS;
        return {
          ...toOperatorFactoryOverviewBaseRow(
            factory,
            currentMeasurementPoints,
            factoryMainTypeLabels,
          ),
          isFavorite: favoriteFactoryIdSet.has(factory.factoryId),
          hasLatestHourlyMeasurement: false,
          pomsMembershipStatus,
          pomsMembershipStatusLabel:
            pomsMembershipStatus === POMS_MEMBERSHIP_STATUS.IN_POMS
              ? 'อยู่ในระบบ POMS'
              : 'ยังไม่อยู่ในระบบ POMS',
        };
      })
      .filter((factory) => matchesOperatorFactoryOverviewQuery(factory, query));

    const data = await populateLatestHourlyMeasurements(filteredRows, {
      actorUserId,
      scope: 'OWN_FACTORY',
    });

    return {
      data,
      meta: {
        total: data.length,
        summary: summarizeOperatorFactoryOverview(data, latestNewConnectionRequestByFactory),
      },
    };
  },

  async listPublicFactoryMapPoints(
    query: ListPublicFactoryMapPointsQuery = {},
  ): Promise<PaginatedTableRowsDTO<PublicFactoryMapPointDTO>> {
    const eligibleFactories = await listPublicMapFactories(query.registrationNo);
    const [factories, factoryMainTypeLabels, pointsByFactory] = await Promise.all([
      normalizeReadFactoryAreas(eligibleFactories),
      listFactoryMainTypeLabelsForDashboard(eligibleFactories),
      listPublicMapPointGroups(eligibleFactories),
    ]);
    const snapshot =
      !query.registrationNo && publicMapHourlyCache.isStarted()
        ? (publicMapHourlyCache.get() ??
          (await publicMapHourlyCache.waitForRefresh(PUBLIC_MAP_HOURLY_REQUEST_WAIT_MS)))
        : undefined;
    const cachedRows = new Map<OperatorFactoryMeasurementPointDTO, PublicMapHourlyRows>();
    const data = factories
      .filter((factory) => isHomeFactoryVisible(pointsByFactory.get(factory.factoryId) ?? []))
      .map((factory) => {
        const points = homeMeasurementPoints(pointsByFactory.get(factory.factoryId) ?? []);
        const row: PublicFactoryMapPointDTO = {
          ...toFactoryDashboardBaseRow(factory, points, factoryMainTypeLabels),
          hasLatestHourlyMeasurement: false,
        };
        if (snapshot) {
          row.measurementPoints.forEach((point, index) => {
            const key = publicMapHourlyPointKey(points[index]);
            const rows = key === undefined ? undefined : snapshot.get(key);
            if (rows !== undefined) cachedRows.set(point, rows);
          });
        }
        return row;
      })
      .filter((factory) => matchesPublicFactoryMapPointsQuery(factory, query));

    const dataWithLatestHourlyMeasurements = await populateLatestHourlyMeasurements(
      data,
      publicMapHourlyAccess,
      'public-map',
      cachedRows,
    );

    return { data: dataWithLatestHourlyMeasurements, meta: { total: data.length } };
  },

  async setOperatorFactoryFavorite(
    factoryId: string,
    isFavorite: boolean,
    actorUserId: number,
    factoryViewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<FactoryFavoriteDTO> {
    const factory = await connectionRequestsRepository.findFactoryGeneral(factoryId, {
      actorUserId,
      scope: factoryViewScope,
      regionalAccess,
    });
    if (!factory) throw new NotFoundError('Factory not found for this user');

    return connectionRequestsRepository.setFactoryFavorite(
      actorUserId,
      factory.factoryId,
      isFavorite,
    );
  },

  async getFactoryGeneral(
    factoryId: string,
    actorUserId: number,
    factoryViewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<FactoryGeneralDTO> {
    const factory = await connectionRequestsRepository.findFactoryGeneral(factoryId, {
      actorUserId,
      scope: factoryViewScope,
      regionalAccess,
    });
    if (!factory) throw new NotFoundError('Factory general information not found');
    return (await normalizeReadFactoryAreas([factory]))[0];
  },

  async getById(
    id: number,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await connectionRequestsRepository.findByIdForReadAccess(id, {
      actorUserId,
      scope: viewScope,
      regionalAccess,
    });
    if (!request) throw new NotFoundError('Connection request not found');
    return (await normalizeReadFactoryAreas([request]))[0];
  },

  async getDetail(
    id: number,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDetailDTO> {
    const request = await this.getById(id, actorUserId, viewScope, regionalAccess);
    const factoryMap = await normalizeFactorySummaryMap(
      await connectionRequestsRepository.findFactorySummariesForRequests([request]),
    );
    const deviceConfigs = await deviceConnectionsService.listByRequestId(id);

    return {
      ...request,
      factory: findFactorySummary(request, factoryMap),
      deviceConfigs: toDeviceConfigPayloadGroups(deviceConfigs),
    };
  },

  async getForm(
    id: number,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestFormDTO> {
    const request = await this.getById(id, actorUserId, viewScope, regionalAccess);
    return { ...toConnectionRequestFormDTO(request), expectedUpdatedAt: request.updatedAt };
  },

  async getPreviousRequest(
    factoryId: string,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PreviousConnectionRequestDTO> {
    const storedRequest = await connectionRequestsRepository.findPreviousRequestForReadAccess(
      factoryId,
      {
        actorUserId,
        scope: viewScope,
        regionalAccess,
      },
    );
    if (!storedRequest) {
      return {
        hasPreviousRequest: false,
        sourceRequestId: null,
        formData: null,
        message: 'ไม่พบคำขอก่อนหน้าของโรงงานนี้',
      };
    }

    const [request] = await normalizeReadFactoryAreas([storedRequest]);
    const documents = request.measurementPoints.flatMap((point) => point.documentsAndImages ?? []);
    const frontPhotos = documents.filter(
      (document) => document.title === CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_FRONT_PHOTO,
    );
    // The same factory photo may be attached to several measurement points.
    const uniquePhotos = [
      ...new Map(
        frontPhotos.map((document) => [
          document.fileUrl || document.link || JSON.stringify(document),
          document,
        ]),
      ).values(),
    ];
    const logo = documents.find(
      (document) => document.title === CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO,
    );
    const general = Object.fromEntries(
      PREVIOUS_REQUEST_GENERAL_FIELDS.map((field) => [field, request[field] ?? null]),
    ) as Pick<PreviousRequestFormData, (typeof PREVIOUS_REQUEST_GENERAL_FIELDS)[number]>;

    return {
      hasPreviousRequest: true,
      sourceRequestId: request.id,
      message: 'พบข้อมูลจากคำขอก่อนหน้า',
      formData: {
        ...general,
        factoryFrontPhotos: uniquePhotos.map((document) => ({ ...document })),
        factoryLogo: logo ? { ...logo } : null,
        contactName: request.contactName,
        contactPhone: request.contactPhone,
        contactEmail: request.contactEmail ?? null,
        contactPersons: request.contactPersons.map((contact) => ({ ...contact })),
        notificationEmails: [...request.notificationEmails],
      },
    };
  },

  async getDeviceConfigFormDetail(
    id: number,
    stationId: string | undefined,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigFormDetailDTO> {
    const request = await this.getById(id, actorUserId, viewScope, regionalAccess);
    if (
      request.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER &&
      request.status === CONNECTION_REQUEST_STATUS.WAITING_CONNECTION
    ) {
      const target = findMonitoringPoint(request, stationId);
      if (!target?.pointCode)
        throw new NotFoundError('Measurement point not found for this request');
      const { point, configs } = await deviceConnectionsService.getAdditionForm(
        id,
        target.pointCode,
      );
      const formRequest = {
        ...request,
        measurementPoints: request.measurementPoints.map((item) =>
          item.id === target.id ? { ...item, parameters: point.parameters } : item,
        ),
      };
      return toDeviceConfigFormDetail(formRequest, configs, point.stationId, true);
    }
    const configs = await deviceConnectionsService.listByRequestId(id);
    return toDeviceConfigFormDetail(request, configs, stationId);
  },

  async getSingleDeviceConfigFormDetail(
    id: number,
    configId: number,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigFormDetailDTO> {
    const request = await this.getById(id, actorUserId, viewScope, regionalAccess);
    const configs = await deviceConnectionsService.listByRequestId(id);
    const config = configs.find((item) => item.id === configId);
    if (!config) throw new NotFoundError('Device connection config not found for request');
    return toDeviceConfigFormDetail(request, [config], config.stationId);
  },

  async getAddParameterFormDetail(
    stationId: string,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<AddParameterFormDetailDTO> {
    const { request, point, currentPoint } = await loadLatestConnectedRequestForStation(
      stationId,
      actorUserId,
      viewScope,
      true,
      regionalAccess,
    );

    const [factoryReference, currentFactory] = await Promise.all([
      connectionRequestsRepository.findActiveEligibleFactoryReference({
        factoryId: request.factoryId,
        factoryRegistrationNo: request.factoryRegistrationNo,
      }),
      isCanonicalFactoryProfilesEnabled()
        ? connectionRequestsRepository.findFactoryGeneral(request.factoryId, {
            actorUserId,
            scope: viewScope,
            regionalAccess,
          })
        : Promise.resolve(null),
    ]);
    if (isCanonicalFactoryProfilesEnabled() && !currentFactory) {
      throw new NotFoundError('Current factory profile not found');
    }
    const currentRequest = currentFactory
      ? {
          ...request,
          factoryName: currentFactory.factoryName,
          industryMainOrder: currentFactory.industryMainOrder,
          industrySubOrder: currentFactory.industrySubOrder,
          businessActivity: currentFactory.businessActivity,
          eia: currentFactory.eia,
          eiaOther: currentFactory.eiaOther ?? null,
          hasEia: currentFactory.hasEia,
          projectName: currentFactory.projectName,
          address: currentFactory.address,
          latitude: currentFactory.latitude === null ? null : Number(currentFactory.latitude),
          longitude: currentFactory.longitude === null ? null : Number(currentFactory.longitude),
        }
      : request;

    const inferredOldRegistrationNo =
      request.factoryRegistrationNo !== request.factoryId ? request.factoryRegistrationNo : null;

    const [displayRequest] = await normalizeReadFactoryAreas([currentRequest]);
    return toAddParameterFormDetail(
      displayRequest,
      withCurrentFactoryDocuments(point, currentPoint),
      stationId,
      {
        newRegistrationNo: factoryReference?.factoryRegistrationNoNew ?? request.factoryId,
        oldRegistrationNo: factoryReference?.factoryRegistrationNoOld ?? inferredOldRegistrationNo,
      },
    );
  },

  async getCurrentDeviceConfigFormDetail(
    stationId: string,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigFormDetailDTO> {
    const { request, point } = await loadCurrentDeviceConfigPoint(
      stationId,
      actorUserId,
      viewScope,
      true,
      regionalAccess,
    );
    const configs = await listActiveDeviceConfigsForPoint(point, stationId);
    return toDeviceConfigFormDetail(request, configs, stationId, true);
  },

  async getConnectedMeasurementPointDetailsByFactory(
    factoryId: string,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<ConnectedMeasurementPointModalDetailDTO>> {
    const result = await connectionRequestsService.listConnectedMeasurementPoints(
      { factoryId },
      actorUserId,
      viewScope,
      regionalAccess,
    );
    const currentPoints =
      await connectionRequestsRepository.listConnectedMeasurementPointsForFactories([factoryId]);
    const connectedPointIdsBySourcePointId = new Map(
      currentPoints.flatMap((point) =>
        point.connectedPointId !== undefined && point.sourceMeasurementPointId !== undefined
          ? [[point.sourceMeasurementPointId, point.connectedPointId] as const]
          : [],
      ),
    );
    return {
      data: result.data.map((detail) =>
        toConnectedMeasurementPointModalDetail(
          detail,
          connectedPointIdsBySourcePointId.get(detail.point.id) ?? null,
        ),
      ),
      meta: { total: result.data.length },
    };
  },

  async listConnectedMeasurementPoints(
    query: ListConnectedMeasurementPointsQuery,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<PaginatedTableRowsDTO<ConnectedMeasurementPointDetailDTO>> {
    const { rows } = await connectionRequestsRepository.list(
      {
        factoryId: query.factoryId,
        status: CONNECTION_REQUEST_STATUS.CONNECTED,
      },
      {
        actorUserId,
        scope: viewScope,
        regionalAccess,
        useAssignedFactoryAccess: true,
      },
    );
    const requests = await normalizeReadFactoryAreas(rows);
    const factoryMap = await normalizeFactorySummaryMap(
      await connectionRequestsRepository.findFactorySummariesForRequests(rows),
    );
    const currentPoints = rows.length
      ? await connectionRequestsRepository.listConnectedMeasurementPointsForFactories(
          [...new Set(rows.map((request) => request.factoryId))],
          [
            ...new Set(
              requests.flatMap((request) =>
                request.eligibleFactoryId != null ? [request.eligibleFactoryId] : [],
              ),
            ),
          ],
        )
      : [];
    const currentPointsBySourcePointId = new Map(
      currentPoints.flatMap((point) =>
        point.sourceMeasurementPointId !== undefined
          ? [[point.sourceMeasurementPointId, point] as const]
          : [],
      ),
    );
    const details = await Promise.all(
      requests.flatMap((request) =>
        request.measurementPoints
          .flatMap((point) => {
            const current = currentPointsBySourcePointId.get(point.id);
            if (
              !current ||
              (current.sourceRequestId !== undefined && current.sourceRequestId !== request.id)
            ) {
              return [];
            }
            const livePoint = toCurrentMeasurementPoint(point, current);
            return stationMatchesMeasurementPoint(livePoint, query.stationId) ? [livePoint] : [];
          })
          .map(async (point) => {
            const pointDeviceConfigs = await listActiveDeviceConfigsForPoint(
              point,
              query.stationId,
            );
            return {
              id: point.id,
              requestId: request.id,
              requestNo: request.requestNo,
              factory: findFactorySummary(request, factoryMap),
              type: request.systemType,
              status: point.status ?? request.statusLabel,
              statusCode: request.status,
              connectedAt: request.verifiedAt,
              point,
              deviceConfigs: toDeviceConfigPayloadGroups(pointDeviceConfigs),
            };
          }),
      ),
    );

    return { data: details, meta: { total: details.length } };
  },

  async getMeasurementMinutes(
    stationId: string,
    query: MeasurementMinutesQuerySchemaInput,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ) {
    return readMeasurementMinutes(
      { stationId, ...query },
      { actorUserId, scope: viewScope, regionalAccess },
      async () => {
        const point = await loadConnectedMeasurementPointDetail(
          stationId,
          actorUserId,
          viewScope,
          regionalAccess,
        );
        const options = await toHomeParameterEvaluationOptions(stationId, point);
        return {
          pointName: point.point.pointName,
          parameters: options.allowedParameterLabels ?? [],
          registeredParameters: point.point.parameters,
        };
      },
    );
  },

  async getMeasurementStatistics(
    stationId: string,
    query: MeasurementStatisticsQuerySchemaInput,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ) {
    const point = await loadConnectedMeasurementPointDetail(
      stationId,
      actorUserId,
      viewScope,
      regionalAccess,
    );
    const result = await parameterValuesService.measurementStatistics(
      { stationId, ...query },
      { actorUserId, scope: viewScope },
      await toHomeParameterEvaluationOptions(stationId, point),
    );

    return {
      ...result,
      data: {
        ...result.data,
        factory: toMeasurementDetailFactory(point),
        measurementPoints: result.data.measurementPoints.map((measurementPoint) => ({
          ...measurementPoint,
          pointName: point.point.pointName,
          latitude: measurementPointLatitude(point.point),
          longitude: measurementPointLongitude(point.point),
        })),
      },
    };
  },

  async getCalendarStatus(
    stationId: string,
    query: CalendarStatusQuerySchemaInput,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ) {
    const point = await loadConnectedMeasurementPointDetail(
      stationId,
      actorUserId,
      viewScope,
      regionalAccess,
    );
    const result = await parameterValuesService.calendarStatus(
      { stationId, ...query },
      { actorUserId, scope: viewScope },
      await toHomeParameterEvaluationOptions(stationId, point),
    );

    return {
      ...result,
      data: {
        ...result.data,
        factory: toMeasurementDetailFactory(point),
      },
    };
  },

  async getCalendarStatusDetails(
    stationId: string,
    query: CalendarStatusDetailsQuerySchemaInput,
    actorUserId: number,
    viewScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ) {
    const point = await loadConnectedMeasurementPointDetail(
      stationId,
      actorUserId,
      viewScope,
      regionalAccess,
    );
    const result = await parameterValuesService.calendarStatusDetails(
      { stationId, ...query },
      { actorUserId, scope: viewScope },
      await toHomeParameterEvaluationOptions(stationId, point),
    );

    return {
      ...result,
      data: {
        ...result.data,
        factory: toMeasurementDetailFactory(point),
      },
    };
  },

  async getMeasurementCsvExport(
    stationId: string,
    query: MeasurementCsvExportQuerySchemaInput,
    actorUserId: number,
    exportScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ) {
    return parameterValuesService.measurementCsvExport(
      { stationId, ...query },
      { actorUserId, scope: exportScope },
      () =>
        loadConnectedMeasurementPointExportContext(
          stationId,
          actorUserId,
          exportScope,
          regionalAccess,
        ),
    );
  },

  async create(
    input: CreateConnectionRequestInput,
    actorUserId: number,
  ): Promise<ConnectionRequestDTO> {
    const eligibleFactory = await requireActiveEligibleFactory(input);

    return connectionRequestsRepository.create(
      { ...clearPendingPointCodes(input), ...eligibleFactory },
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
  },

  async createMeasurementPointRequest(
    input: AddMeasurementPointRequestInput,
    actor: number | MeasurementPointSubmissionActorContext,
  ): Promise<ConnectionRequestDTO> {
    const actorContext = typeof actor === 'number' ? null : actor;
    const actorUserId = typeof actor === 'number' ? actor : actor.actorUserId;

    if (input.submissionAction === 'REQUEST_FACTORY_REVISION') {
      ensureMeasurementPointWorkflowActor(actorContext);
      const editScope = actorContext.editScope;
      if (!editScope) {
        throw new ForbiddenError(
          'Revision workflow from the add measurement point form requires edit permission',
        );
      }

      const factory = await connectionRequestsRepository.findDirectConnectionFactory(
        {
          factoryId: input.factoryId ?? '',
          factoryRegistrationNo: input.factoryRegistrationNo ?? '',
        },
        {
          actorUserId,
          scope: editScope,
          regionalAccess: actorContext.regionalAccess,
        },
      );
      if (!factory) {
        throw new NotFoundError('Active eligible factory not found within officer access scope');
      }

      return connectionRequestsRepository.create(
        clearPendingPointCodes({
          ...input,
          eligibleFactoryId: factory.eligibleFactoryId,
          factoryId: factory.factoryId,
          factoryName: factory.factoryName,
          factoryRegistrationNo: factory.oldRegistrationNo ?? factory.newRegistrationNo,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
        }),
        actorUserId,
        CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        {
          revisionReason: input.revisionReason,
          officerNote: input.officerNote,
          historyNote: 'เจ้าหน้าที่บันทึกคำขอเพิ่มจุดและส่งกลับให้โรงงานแก้ไข',
        },
      );
    }

    if (input.submissionAction === 'CONNECT') {
      ensureMeasurementPointWorkflowActor(actorContext);
      const directConnectScope = actorContext.directConnectScope;
      if (!directConnectScope) {
        throw new ForbiddenError(
          'Immediate connect from the add measurement point form requires direct-connect permission',
        );
      }

      if (input.measurementPoints.length !== 1) {
        throw new BadRequestError('CONNECT requires exactly one measurement point', {
          path: 'measurementPoints',
        });
      }

      const point = input.measurementPoints[0];
      const pointCode = point?.pointCode?.trim();
      if (!pointCode) {
        throw new BadRequestError('CONNECT requires measurementPoints[0].pointCode', {
          path: 'measurementPoints.0.pointCode',
        });
      }

      const factory = await connectionRequestsRepository.findDirectConnectionFactory(
        {
          factoryId: input.factoryId,
          factoryRegistrationNo: input.factoryRegistrationNo,
        },
        {
          actorUserId,
          scope: directConnectScope,
          regionalAccess: actorContext.regionalAccess,
        },
      );
      if (!factory) {
        throw new NotFoundError('Active eligible factory not found within officer access scope');
      }

      return connectionRequestsRepository.createDirectConnection(
        {
          ...input,
          eligibleFactoryId: factory.eligibleFactoryId,
          requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
          factoryId: factory.factoryId,
          factoryName: factory.factoryName,
          factoryRegistrationNo: factory.oldRegistrationNo ?? factory.newRegistrationNo,
          measurementPoints: [{ ...point, pointCode }],
        },
        actorUserId,
      );
    }

    const eligibleFactory = await requireActiveEligibleFactory(input);

    return connectionRequestsRepository.create(
      clearPendingPointCodes({
        ...input,
        ...eligibleFactory,
        requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
      }),
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
  },

  async createDirectConnection(
    input: DirectConnectionRequestInput,
    actor: DirectConnectionActorContext,
  ): Promise<ConnectionRequestDTO> {
    ensureDirectConnectionActor(actor);
    const initialStatus = input.status ?? CONNECTION_REQUEST_STATUS.CONNECTED;
    if (
      initialStatus !== CONNECTION_REQUEST_STATUS.CONNECTED &&
      initialStatus !== CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION
    ) {
      throw new BadRequestError('Unsupported direct connection status', {
        path: 'status',
        received: initialStatus,
      });
    }
    if (
      initialStatus === CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION &&
      !input.revisionReason?.trim()
    ) {
      throw new BadRequestError(
        'revisionReason is required when status is WAITING_FACTORY_REVISION',
        {
          path: 'revisionReason',
        },
      );
    }

    if (input.measurementPoints.length !== 1) {
      throw new BadRequestError(
        'Direct connection request must contain exactly one measurement point',
        {
          path: 'measurementPoints',
        },
      );
    }

    const point = input.measurementPoints[0];
    if (!point) {
      throw new BadRequestError(
        'Direct connection request must contain exactly one measurement point',
        { path: 'measurementPoints' },
      );
    }
    const pointCode = point.pointCode?.trim();
    if (!pointCode || pointCode.length > 64) {
      throw new BadRequestError(
        'Measurement point code is required and must not exceed 64 characters',
        {
          path: 'measurementPoints.0.pointCode',
        },
      );
    }

    const factory = await connectionRequestsRepository.findDirectConnectionFactory(
      {
        factoryId: input.factoryId,
        factoryRegistrationNo: input.factoryRegistrationNo,
      },
      {
        actorUserId: actor.actorUserId,
        scope: actor.scope,
        regionalAccess: actor.regionalAccess,
      },
    );
    if (!factory) {
      throw new NotFoundError('Active eligible factory not found within officer access scope');
    }

    const directInput: DirectConnectionRequestInput = {
      ...input,
      eligibleFactoryId: factory.eligibleFactoryId,
      requestType: CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT,
      factoryId: factory.factoryId,
      factoryName: factory.factoryName,
      factoryRegistrationNo: factory.oldRegistrationNo ?? factory.newRegistrationNo,
      status: initialStatus,
      revisionReason:
        initialStatus === CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION
          ? (input.revisionReason?.trim() ?? null)
          : null,
      officerNote: input.officerNote ?? null,
      measurementPoints: [{ ...point, pointCode }],
    };

    return connectionRequestsRepository.createDirectConnection(directInput, actor.actorUserId);
  },

  async createParameterRequest(
    input: AddParameterRequestInput,
    actor: number | ParameterRequestActorContext,
  ): Promise<ConnectionRequestDTO> {
    if (typeof actor === 'number' || actor.editScope === undefined) {
      throw new ForbiddenError('Parameter request creation requires edit permission');
    }
    // Binary edit grants retain their granted view scope, never broadening data access.
    const dataScope =
      getAccessScopeValue(actor.editScope) === null ? actor.viewScope : actor.editScope;
    if (!getAccessScopeValue(dataScope)) {
      throw new ForbiddenError('Parameter request edit permission requires a data scope');
    }
    const scope =
      typeof dataScope === 'string'
        ? { scope: dataScope as PermissionScopeDetails['scope'] }
        : dataScope;
    const actorUserId = actor.actorUserId;
    ensureRequestFormSections(
      input,
      CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      canOmitParameterRequestSections(actor),
    );
    const factory = await connectionRequestsRepository.findDirectConnectionFactory(
      { factoryId: input.factoryId, factoryRegistrationNo: input.factoryRegistrationNo },
      { actorUserId, scope, regionalAccess: actor.regionalAccess },
    );
    if (!factory) {
      throw new NotFoundError(
        'Active eligible factory not found within parameter edit access scope',
      );
    }
    const eligibleFactory = {
      eligibleFactoryId: factory.eligibleFactoryId,
      factoryId: /^\d{14}$/.test(factory.newRegistrationNo)
        ? factory.newRegistrationNo
        : input.factoryId,
      factoryRegistrationNo:
        factory.oldRegistrationNo ?? input.factoryRegistrationNo ?? factory.newRegistrationNo,
    };

    return connectionRequestsRepository.create(
      {
        ...input,
        ...eligibleFactory,
        requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      },
      actorUserId,
      CONNECTION_REQUEST_STATUS.PENDING_DESIGN_REVIEW,
    );
  },

  async resubmit(
    id: number,
    input: ResubmitConnectionRequestInput,
    actorUserId: number,
    editScope: AccessScope = 'OWN_FACTORY',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    const access = { actorUserId, scope: editScope, regionalAccess };
    await ensureRequestEditAccess(id, actorUserId, editScope, regionalAccess);
    if (
      input.expectedUpdatedAt !== undefined &&
      new Date(input.expectedUpdatedAt).getTime() !== new Date(request.updatedAt).getTime()
    ) {
      throw new ConflictError(
        'Connection request has changed; reload the form before resubmitting',
        {
          reason: 'REQUEST_CHANGED',
        },
      );
    }
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION]);
    if (
      input.factoryId !== request.factoryId ||
      input.factoryRegistrationNo !== request.factoryRegistrationNo ||
      input.systemType !== request.systemType
    ) {
      throw new BadRequestError(
        'Factory identity and system type cannot be changed during resubmission',
      );
    }
    if (input.requestType && input.requestType !== request.requestType) {
      throw new BadRequestError('Request type cannot be changed during resubmission', {
        path: 'requestType',
        expected: request.requestType,
        received: input.requestType,
      });
    }
    const effectiveInputResult = resubmitConnectionRequestWithTypeSchema.safeParse({
      ...input,
      requestType: request.requestType,
    });
    if (!effectiveInputResult.success) {
      throw effectiveInputResult.error;
    }
    const effectiveInput = effectiveInputResult.data;
    ensureRequestFormSections(effectiveInput, effectiveInput.requestType);
    const eligibleFactory = await requireActiveEligibleFactory(effectiveInput);

    return connectionRequestsRepository.replaceForm(
      id,
      { ...effectiveInput, eligibleFactoryId: eligibleFactory.eligibleFactoryId },
      actorUserId,
      CONNECTION_REQUEST_STATUS.REVISED_PENDING_DESIGN_REVIEW,
      { ...access, expectedUpdatedAt: input.expectedUpdatedAt ?? request.updatedAt },
    );
  },

  async review(
    id: number,
    input: ReviewConnectionRequestInput,
    actorUserId: number,
    approveScope: AccessScope = 'ALL',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    await ensureCanApprove(request, actorUserId, approveScope, regionalAccess);
    if (input.decision === 'REJECT') {
      return connectionRequestsRepository.rejectRequest(
        id,
        actorUserId,
        { scope: approveScope, regionalAccess },
        { officerNote: input.officerNote ?? null, revisionReason: input.revisionReason ?? null },
      );
    }
    ensureStatus(request, DESIGN_REVIEW_STATUSES);
    const approvalAccess = { scope: approveScope, regionalAccess };

    if (input.decision === 'REQUEST_REVISION') {
      return connectionRequestsRepository.updateStatus(
        id,
        CONNECTION_REQUEST_STATUS.WAITING_FACTORY_REVISION,
        actorUserId,
        {
          officerNote: input.officerNote ?? null,
          revisionReason: input.revisionReason,
        },
        { approvalAccess },
      );
    }

    if (isAddPointRequestWithoutDeviceSetup(request)) {
      return connectionRequestsRepository.updateStatus(
        id,
        CONNECTION_REQUEST_STATUS.CONNECTED,
        actorUserId,
        {
          officerNote: input.officerNote ?? null,
          revisionReason: null,
          verifiedAt: nowProvider().toISOString(),
        },
        {
          approvalAccess,
          activateFullyExemptedPoints: true,
          ...(input.pointCodeAssignments
            ? { pointCodeAssignments: input.pointCodeAssignments }
            : {}),
        },
      );
    }

    const update = {
      officerNote: input.officerNote ?? null,
      revisionReason: null,
      connectionDueAt: addDays(nowProvider(), 30).toISOString(),
    };
    if (input.pointCodeAssignments) {
      return connectionRequestsRepository.updateStatus(
        id,
        CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        actorUserId,
        update,
        { approvalAccess, pointCodeAssignments: input.pointCodeAssignments },
      );
    }

    return connectionRequestsRepository.updateStatus(
      id,
      CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
      actorUserId,
      update,
      { approvalAccess },
    );
  },

  async changeStatus(
    id: number,
    input: ChangeConnectionRequestStatusInput,
    actorUserId: number,
    approveScope: AccessScope = 'ALL',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    if (input.action === 'REJECT') {
      return this.review(
        id,
        {
          decision: 'REJECT',
          officerNote: input.officerNote,
          revisionReason: input.revisionReason,
        },
        actorUserId,
        approveScope,
        regionalAccess,
      );
    }
    if (input.action === 'RETURN_TO_WAITING_CONNECTION') {
      return this.returnToWaitingConnection(id, input, actorUserId, approveScope, regionalAccess);
    }

    if (input.action === 'REQUEST_REVISION') {
      if (isCanonicalFactoryProfilesEnabled()) {
        const request = await loadRequest(id);
        if (
          request.status === CONNECTION_REQUEST_STATUS.WAITING_CONNECTION ||
          request.status === CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED
        ) {
          const revisionReason = input.revisionReason?.trim();
          if (!revisionReason) {
            throw new BadRequestError('revisionReason is required when requesting revision', {
              path: 'revisionReason',
            });
          }
          // Recovery checks current factory access and profile revision together under locks.
          // The request's historical location can differ from the current eligible factory.
          return connectionRequestsRepository.returnToFactoryRevisionAfterProfileChange(
            id,
            actorUserId,
            { scope: approveScope, regionalAccess },
            { revisionReason, officerNote: input.officerNote ?? null },
          );
        }
      }
      return this.review(
        id,
        {
          decision: 'REQUEST_REVISION',
          revisionReason: input.revisionReason,
          officerNote: input.officerNote,
        },
        actorUserId,
        approveScope,
        regionalAccess,
      );
    }

    return this.review(
      id,
      {
        decision: 'APPROVE_DESIGN',
        officerNote: input.officerNote,
        pointCodeAssignments: input.pointCodeAssignments,
      },
      actorUserId,
      approveScope,
      regionalAccess,
    );
  },

  async cancel(
    id: number,
    input: CancelConnectionRequestInput,
    actorUserId: number,
    editScope: AccessScope = 'OWN_FACTORY',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    await ensureRequestEditAccess(id, actorUserId, editScope, regionalAccess);

    if (request.submissionSource !== CONNECTION_REQUEST_SUBMISSION_SOURCE.OPERATOR_FORM) {
      throw new ConflictError('Only operator-form connection requests can be canceled', {
        submissionSource: request.submissionSource,
      });
    }

    if (!CANCELLABLE_CONNECTION_REQUEST_STATUSES.includes(request.status)) {
      throw new ConflictError('Connection request cannot be canceled from its current status', {
        currentStatus: request.status,
        allowedStatuses: CANCELLABLE_CONNECTION_REQUEST_STATUSES,
      });
    }

    return connectionRequestsRepository.cancelOperatorRequest(
      id,
      actorUserId,
      input.reason ?? null,
      { scope: editScope, regionalAccess },
    );
  },

  async returnToWaitingConnection(
    id: number,
    input: ChangeConnectionRequestStatusInput,
    actorUserId: number,
    approveScope: AccessScope = 'ALL',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    await ensureCanApprove(request, actorUserId, approveScope, regionalAccess);
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED]);
    const shouldAutoCancel =
      env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED &&
      isPastConnectionDueDate(request.connectionDueAt, nowProvider());
    const nextStatus = shouldAutoCancel
      ? CONNECTION_REQUEST_STATUS.CANCELED
      : CONNECTION_REQUEST_STATUS.WAITING_CONNECTION;

    return connectionRequestsRepository.updateStatus(
      id,
      nextStatus,
      actorUserId,
      {
        officerNote: input.officerNote ?? null,
        revisionReason: shouldAutoCancel
          ? appendAutoCancelNote(input.revisionReason)
          : input.revisionReason,
        confirmedAt: null,
      },
      {
        approvalAccess: { scope: approveScope, regionalAccess },
        issueWaitingConnectionSideEffects: false,
      },
    );
  },

  autoCancelExpiredWaitingConnections(): Promise<number> {
    if (!env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED) return Promise.resolve(0);
    return connectionRequestsRepository.autoCancelExpiredWaitingConnectionRequests(
      nowProvider().toISOString(),
    );
  },

  async createDeviceConfig(
    id: number,
    input: CreateDeviceConnectionConfigInput,
    actorUserId: number,
    editScope: AccessScope = 'OWN_FACTORY',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigPayloadResponseDTO> {
    const request = await loadRequest(id);
    await ensureRequestEditAccess(id, actorUserId, editScope, regionalAccess);
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.WAITING_CONNECTION]);
    ensureStationBelongsToRequest(request, input.stationId);
    if (request.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER) {
      const saved = await deviceConnectionsService.saveAddition([input], actorUserId, id);
      return toDeviceConfigPayloadResponse(saved);
    }
    ensureStatusScheduleParametersBelongToRequest(request, input);

    const created = await deviceConnectionsService.createForRequest(input, actorUserId, id);
    return toDeviceConfigPayloadResponse([created]);
  },

  async createDeviceConfigs(
    id: number,
    input: CreateDeviceConnectionConfigsInput,
    actorUserId: number,
    editScope: AccessScope = 'OWN_FACTORY',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigPayloadResponseDTO> {
    const request = await loadRequest(id);
    await ensureRequestEditAccess(id, actorUserId, editScope, regionalAccess);
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.WAITING_CONNECTION]);
    for (const config of input.configs) {
      ensureStationBelongsToRequest(request, config.stationId);
      // ADD_PARAMETER validates against the union under the station lock.
      if (request.requestType !== CONNECTION_REQUEST_TYPE.ADD_PARAMETER)
        ensureStatusScheduleParametersBelongToRequest(request, config);
    }

    const created =
      request.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER
        ? await deviceConnectionsService.saveAddition(input.configs, actorUserId, id)
        : await deviceConnectionsService.createManyForRequest(input.configs, actorUserId, id);
    return toDeviceConfigPayloadResponse(created);
  },

  async saveCurrentDeviceConfig(
    stationId: string,
    input: CreateDeviceConnectionConfigInput,
    actorUserId: number,
    editScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigPayloadResponseDTO> {
    const { request } = await loadCurrentDeviceConfigPoint(
      stationId,
      actorUserId,
      editScope,
      true,
      regionalAccess,
    );
    ensureCurrentChannelsBelongToPoint(request, input);
    ensureConfigStationMatchesRoute(stationId, input.stationId);
    ensureStatusScheduleParametersBelongToRequest(request, input);

    const [saved] = await deviceConnectionsService.replaceCurrentStation(
      stationId,
      [input],
      actorUserId,
    );
    return toDeviceConfigPayloadResponse([saved]);
  },

  async saveCurrentDeviceConfigs(
    stationId: string,
    input: CreateDeviceConnectionConfigsInput,
    actorUserId: number,
    editScope: AccessScope,
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<DeviceConfigPayloadResponseDTO> {
    const { request } = await loadCurrentDeviceConfigPoint(
      stationId,
      actorUserId,
      editScope,
      true,
      regionalAccess,
    );
    for (const config of input.configs) {
      ensureCurrentChannelsBelongToPoint(request, config);
      ensureConfigStationMatchesRoute(stationId, config.stationId);
      ensureStatusScheduleParametersBelongToRequest(request, config);
    }

    const saved = await deviceConnectionsService.replaceCurrentStation(
      stationId,
      input.configs,
      actorUserId,
    );
    return toDeviceConfigPayloadResponse(saved);
  },

  async confirmConnection(
    id: number,
    input: ConfirmConnectionInput,
    actorUserId: number,
    editScope: AccessScope = 'OWN_FACTORY',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    await ensureRequestEditAccess(id, actorUserId, editScope, regionalAccess);
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.WAITING_CONNECTION]);

    if ((input.action ?? 'CONFIRM') === 'SAVE') {
      return connectionRequestsRepository.updateStatus(
        id,
        CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
        actorUserId,
        {
          officerNote: input.note ?? null,
        },
      );
    }

    if (!request.connectionDueAt) {
      throw new BadRequestError('Connection due date is not set');
    }

    const confirmedAt = input.confirmedAt ?? nowProvider().toISOString();
    if (
      env.CONNECTION_REQUEST_AUTO_CANCEL_ENABLED &&
      isPastConnectionDueDate(request.connectionDueAt, new Date(confirmedAt))
    ) {
      throw new BadRequestError('Connection confirmation must be submitted within 30 days');
    }

    return connectionRequestsRepository.updateStatus(
      id,
      CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED,
      actorUserId,
      {
        confirmedAt,
        officerNote: input.note ?? null,
      },
    );
  },

  async verifyConnection(
    id: number,
    input: VerifyConnectionInput,
    actorUserId: number,
    approveScope: AccessScope = 'ALL',
    regionalAccess?: RegionalAccessDTO | null,
  ): Promise<ConnectionRequestDTO> {
    const request = await loadRequest(id);
    await ensureCanApprove(request, actorUserId, approveScope, regionalAccess);
    ensureStatus(request, [CONNECTION_REQUEST_STATUS.CONNECTION_CONFIRMED]);

    return connectionRequestsRepository.connect(
      id,
      actorUserId,
      {
        verifiedAt: input.verifiedAt ?? nowProvider().toISOString(),
        officerNote: input.note ?? null,
      },
      { scope: approveScope, regionalAccess },
    );
  },
};

export function toConnectionRequestFormDTO(
  request: ConnectionRequestDTO,
): ConnectionRequestFormDTO {
  return {
    requestType: request.requestType,
    factoryId: request.factoryId,
    factoryName: request.factoryName,
    factoryRegistrationNo: request.factoryRegistrationNo,
    industryMainOrder: request.industryMainOrder ?? null,
    industryMainOrderLabel: request.industryMainOrderLabel ?? null,
    industrySubOrder: request.industrySubOrder ?? null,
    businessActivity: request.businessActivity ?? null,
    eia: request.eia ?? null,
    eiaOther: request.eiaOther ?? null,
    hasEia: request.hasEia ?? null,
    projectName: request.projectName ?? null,
    address: request.address ?? null,
    regionCode: request.regionCode ?? null,
    regionName: request.regionName ?? null,
    provinceCode: request.provinceCode ?? null,
    provinceName: request.provinceName ?? null,
    districtCode: request.districtCode ?? null,
    districtName: request.districtName ?? null,
    subdistrictCode: request.subdistrictCode ?? null,
    subdistrictName: request.subdistrictName ?? null,
    industrialEstateCode: request.industrialEstateCode ?? null,
    industrialEstateName: request.industrialEstateName ?? null,
    latitude: request.latitude ?? null,
    longitude: request.longitude ?? null,
    systemType: request.systemType,
    contactName: request.contactName,
    contactPhone: request.contactPhone,
    contactEmail: request.contactEmail ?? null,
    ...(request.contactPersons.length > 0
      ? { contactPersons: request.contactPersons.map((contact) => ({ ...contact })) }
      : {}),
    notificationEmails: [...request.notificationEmails],
    officerNotificationEmails: [...request.officerNotificationEmails],
    informationProviderName: request.informationProviderName ?? null,
    informationProviderPosition: request.informationProviderPosition ?? null,
    measurementPoints: request.measurementPoints.map((point) => {
      const parameters = point.parameters.length > 0 ? [...point.parameters] : null;
      return {
        pointName: point.pointName,
        pointCode: point.pointCode ?? null,
        pointType: point.pointType,
        latitude: point.latitude ?? null,
        longitude: point.longitude ?? null,
        ...(parameters ? { parameters } : {}),
        description: point.description ?? null,
        monitoringPointStatus: point.monitoringPointStatus ?? null,
        details: point.details ? { ...point.details } : null,
        documentsAndImages: point.documentsAndImages?.map((document) => ({ ...document })) ?? [],
        measurementInstruments: point.measurementInstruments
          ? {
              ...point.measurementInstruments,
              parameters: point.measurementInstruments.parameters.map((parameter) => ({
                ...parameter,
              })),
            }
          : null,
      };
    }),
    remarks: request.remarks ?? null,
  };
}

async function requireActiveEligibleFactory(input: {
  factoryId: string;
  factoryRegistrationNo: string;
}): Promise<{ eligibleFactoryId: number; factoryId: string; factoryRegistrationNo: string }> {
  const eligibleFactory =
    await connectionRequestsRepository.findActiveEligibleFactoryReference(input);
  if (!eligibleFactory) throw new NotFoundError('Active eligible factory not found');
  return {
    eligibleFactoryId: eligibleFactory.id,
    factoryId: /^\d{14}$/.test(eligibleFactory.factoryRegistrationNoNew)
      ? eligibleFactory.factoryRegistrationNoNew
      : input.factoryId,
    factoryRegistrationNo:
      eligibleFactory.factoryRegistrationNoOld ??
      input.factoryRegistrationNo ??
      eligibleFactory.factoryRegistrationNoNew,
  };
}

function toCurrentMeasurementPoint(
  snapshot: MeasurementPointDTO,
  current: CurrentFactoryMeasurementPointDTO,
): MeasurementPointDTO {
  const details = current.details ?? null;
  return {
    ...snapshot,
    ...currentManagedStatus(current),
    latitude:
      details && ('stackLatitude' in details || 'instrumentLatitude' in details)
        ? (coordinateFromDetails(details, 'stackLatitude') ??
          coordinateFromDetails(details, 'instrumentLatitude'))
        : snapshot.latitude,
    longitude:
      details && ('stackLongitude' in details || 'instrumentLongitude' in details)
        ? (coordinateFromDetails(details, 'stackLongitude') ??
          coordinateFromDetails(details, 'instrumentLongitude'))
        : snapshot.longitude,
    pointName: current.pointName,
    pointCode: current.pointCode,
    pointType: current.pointType ?? snapshot.pointType,
    parameters: current.parameters,
    monitoringPointStatus: current.monitoringPointStatus,
    details,
    documentsAndImages: current.documentsAndImages ?? [],
    measurementInstruments: current.measurementInstruments ?? null,
  };
}

function stationMatchesMeasurementPoint(point: MeasurementPointDTO, stationId?: string): boolean {
  if (!stationId) return true;
  return point.pointCode === stationId || point.pointName === stationId;
}

async function loadCurrentDeviceConfigPoint(
  stationId: string,
  actorUserId: number,
  scope: AccessScope,
  useAssignedFactoryAccess: boolean,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<{ request: ConnectionRequestDTO; point: MeasurementPointDTO }> {
  const { request, point } = await loadLatestConnectedRequestForStation(
    stationId,
    actorUserId,
    scope,
    useAssignedFactoryAccess,
    regionalAccess,
  );
  const livePoint: MeasurementPointDTO = {
    ...point,
    measurementInstruments: alignPointInstruments(
      point.measurementInstruments ?? null,
      point.parameters,
    ),
    details: {
      ...point.details,
      requestedParameters: point.parameters,
      connectedParameters: point.parameters,
    },
  };
  return {
    point: livePoint,
    request: {
      ...request,
      measurementPoints: request.measurementPoints.map((item) =>
        item.id === point.id ? livePoint : item,
      ),
    },
  };
}

function ensureCurrentChannelsBelongToPoint(
  request: ConnectionRequestDTO,
  config: CreateDeviceConnectionConfigInput,
): void {
  const point = findMonitoringPoint(request, config.stationId);
  const allowed = point?.parameters ?? [];
  const invalid = config.channels
    .filter((channel) => approvedParameterLabel(channel.dataType, allowed) === undefined)
    .map((channel) => channel.dataType);
  if (invalid.length > 0)
    throw new BadRequestError(
      'Device channels must match the current approved measurement-point parameters',
      { stationId: config.stationId, invalidParameters: invalid, allowedParameters: allowed },
    );
}

async function loadLatestConnectedRequestForStation(
  stationId: string,
  actorUserId: number,
  scope: AccessScope,
  useAssignedFactoryAccess: boolean,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<{
  request: ConnectionRequestDTO;
  point: MeasurementPointDTO;
  currentPoint: CurrentFactoryMeasurementPointDTO;
}> {
  const { rows } = await connectionRequestsRepository.list(
    {
      stationId,
      status: CONNECTION_REQUEST_STATUS.CONNECTED,
    },
    {
      actorUserId,
      scope,
      regionalAccess,
      useAssignedFactoryAccess,
    },
  );

  const currentPoints = rows.length
    ? await connectionRequestsRepository.listConnectedMeasurementPointsForFactories([
        ...new Set(rows.map((request) => request.factoryId)),
      ])
    : [];
  for (const request of rows) {
    for (const snapshot of request.measurementPoints) {
      const current = currentPoints.find(
        (candidate) =>
          candidate.sourceMeasurementPointId === snapshot.id &&
          (candidate.sourceRequestId === undefined || candidate.sourceRequestId === request.id) &&
          (candidate.pointCode === stationId ||
            candidate.pointName === stationId ||
            candidate.stationId === stationId),
      );
      if (!current) continue;
      const point = toCurrentMeasurementPoint(snapshot, current);
      return {
        currentPoint: current,
        request: {
          ...request,
          measurementPoints: request.measurementPoints.map((item) =>
            item.id === point.id ? point : item,
          ),
        },
        point,
      };
    }
  }

  throw new NotFoundError('Active connected measurement point not found');
}

function withCurrentFactoryDocuments(
  point: MeasurementPointDTO,
  current: CurrentFactoryMeasurementPointDTO,
): MeasurementPointDTO {
  // Current factory assets are authoritative, including explicit removals.
  // Keep this merge local to parameter-form; history and other point reads stay unchanged.
  const pointDocuments = (point.documentsAndImages ?? []).filter(
    (document) =>
      document.title !== CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_FRONT_PHOTO &&
      document.title !== CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO,
  );
  const frontPhotos = [
    ...new Map(
      (current.factoryFrontPhotos ?? []).map((document) => [
        document.fileUrl || document.link || JSON.stringify(document),
        document,
      ]),
    ).values(),
  ];
  return {
    ...point,
    documentsAndImages: [
      ...pointDocuments,
      ...frontPhotos.map((document) => ({
        ...document,
        title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_FRONT_PHOTO,
      })),
      ...(current.factoryLogo
        ? [{ ...current.factoryLogo, title: CONNECTION_REQUEST_DOCUMENT_TITLE.FACTORY_LOGO }]
        : []),
    ],
  };
}

function toAddParameterFormDetail(
  request: ConnectionRequestDTO,
  point: MeasurementPointDTO,
  stationId: string,
  currentState: {
    newRegistrationNo: string;
    oldRegistrationNo: string | null;
  },
): AddParameterFormDetailDTO {
  const currentDetails = deriveCurrentParameterDetails(point);

  return {
    requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
    sourceRequestId: request.id,
    sourceRequestNo: request.requestNo,
    stationId,
    formDefaults: {
      requestType: CONNECTION_REQUEST_TYPE.ADD_PARAMETER,
      factoryId: request.factoryId,
      factoryName: request.factoryName,
      // Keep the legacy field as the old registration number because the current
      // request-form client uses it as the old-registration fallback.
      factoryRegistrationNo: currentState.oldRegistrationNo ?? currentState.newRegistrationNo,
      newRegistrationNo: currentState.newRegistrationNo,
      oldRegistrationNo: currentState.oldRegistrationNo,
      industryMainOrder: request.industryMainOrder,
      industrySubOrder: request.industrySubOrder,
      businessActivity: request.businessActivity,
      eia: request.eia,
      eiaOther: request.eiaOther,
      hasEia: request.hasEia,
      projectName: request.projectName,
      address: request.address,
      latitude: request.latitude,
      longitude: request.longitude,
      systemType: request.systemType,
      contactName: request.contactName,
      contactPhone: request.contactPhone,
      contactEmail: request.contactEmail,
      contactPersons: request.contactPersons,
      notificationEmails: request.notificationEmails,
      officerNotificationEmails: request.officerNotificationEmails,
      informationProviderName: request.informationProviderName,
      informationProviderPosition: request.informationProviderPosition,
      measurementPoints: [toMeasurementPointInput(point, currentDetails)],
      remarks: null,
    },
  };
}

function toMeasurementPointInput(
  point: MeasurementPointDTO,
  details: MeasurementPointDetailsInput | null | undefined = point.details,
): MeasurementPointInput {
  return {
    pointName: point.pointName,
    pointCode: point.pointCode,
    pointType: point.pointType,
    latitude: point.latitude,
    longitude: point.longitude,
    parameters: point.parameters,
    description: point.description,
    monitoringPointStatus: point.monitoringPointStatus ?? null,
    details,
    documentsAndImages: point.documentsAndImages,
    measurementInstruments: point.measurementInstruments,
  };
}

function measurementPointLatitude(point: MeasurementPointDTO): number | null {
  return (
    point.latitude ??
    coordinateFromDetails(point.details, 'stackLatitude') ??
    coordinateFromDetails(point.details, 'instrumentLatitude')
  );
}

function measurementPointLongitude(point: MeasurementPointDTO): number | null {
  return (
    point.longitude ??
    coordinateFromDetails(point.details, 'stackLongitude') ??
    coordinateFromDetails(point.details, 'instrumentLongitude')
  );
}

function coordinateFromDetails(
  details: MeasurementPointDTO['details'],
  key: string,
): number | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;

  const value = (details as Record<string, unknown>)[key];
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }

  return null;
}

function toRequestTableRow(
  request: ConnectionRequestDTO,
  factory: FactorySummaryDTO | null,
  currentPomsFactoryName: string | null,
): ConnectionRequestTableRowDTO {
  const firstPoint = request.measurementPoints[0] ?? null;
  const codeIssuedAt = findCodeIssuedAt(request);
  const waitingConnection = toWaitingConnectionCountdown(request);
  return {
    id: request.id,
    factoryId: request.factoryId,
    factoryName: currentPomsFactoryName ?? factory?.factoryName ?? request.factoryName,
    industryType: factory?.industryType ?? null,
    province: request.provinceName ?? factory?.province ?? null,
    type: request.systemType,
    requestNo: request.requestNo,
    submittedAt: request.createdAt,
    submittedDate: formatThaiDate(request.createdAt),
    monitoringPointCode: firstPoint?.pointCode ?? null,
    monitoringPointName: firstPoint?.pointName ?? null,
    codeIssuedAt,
    codeIssuedDate: codeIssuedAt ? formatThaiDate(codeIssuedAt) : null,
    connectionDueAt: waitingConnection.connectionDueAt,
    waitingConnectionDaysRemaining: waitingConnection.daysRemaining,
    waitingConnectionText: waitingConnection.text,
    form: request.requestTypeLabel,
    status: request.statusLabel,
    statusCode: request.status,
    requestType: request.requestType,
  };
}

function toWaitingConnectionCountdown(request: ConnectionRequestDTO): {
  connectionDueAt: string | null;
  daysRemaining: number | null;
  text: string | null;
} {
  if (request.status !== CONNECTION_REQUEST_STATUS.WAITING_CONNECTION || !request.connectionDueAt) {
    return { connectionDueAt: null, daysRemaining: null, text: null };
  }

  const dueAt = new Date(request.connectionDueAt);
  const now = nowProvider();
  if (Number.isNaN(dueAt.getTime())) {
    return { connectionDueAt: null, daysRemaining: null, text: null };
  }

  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  const daysRemaining = Math.max(
    0,
    Math.ceil((dueAt.getTime() - now.getTime()) / millisecondsPerDay),
  );

  return {
    connectionDueAt: request.connectionDueAt,
    daysRemaining,
    text: `${CONNECTION_REQUEST_STATUS_LABELS.WAITING_CONNECTION}ภายใน ${daysRemaining} วัน`,
  };
}

async function listActiveDeviceConfigsForPoint(
  point: MeasurementPointDTO,
  stationId?: string,
): Promise<DeviceConnectionConfigDTO[]> {
  const stationIds = [
    ...new Set(
      (stationId ? [point.pointCode, stationId] : [point.pointCode, point.pointName]).filter(
        (value): value is string => Boolean(value),
      ),
    ),
  ];

  for (const stationId of stationIds) {
    const configs = await deviceConnectionsService.listActiveSettings({ stationId });
    if (configs.length > 0) return configs;
  }

  return [];
}

function toDeviceConfigFormDetail(
  request: ConnectionRequestDTO,
  configs: DeviceConnectionConfigDTO[],
  requestedStationId?: string,
  useLiveParameters = false,
): DeviceConfigFormDetailDTO {
  const monitoringPoint = findMonitoringPoint(request, requestedStationId);
  const stationId =
    requestedStationId ??
    monitoringPoint?.pointCode ??
    monitoringPoint?.pointName ??
    request.measurementPoints[0]?.pointCode ??
    request.measurementPoints[0]?.pointName ??
    '';
  const stationAliases = new Set(
    [stationId, monitoringPoint?.pointCode, monitoringPoint?.pointName].filter(Boolean),
  );
  const instrumentParameterOptions = getMeasurementInstrumentParameterOptions(monitoringPoint);
  const monitoringPointParameterOptions = useLiveParameters
    ? (monitoringPoint?.parameters ?? [])
    : getDeviceConfigParameterOptions(monitoringPoint);
  const isAddition = request.requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER;
  const allowedParameterOptions = useLiveParameters
    ? monitoringPointParameterOptions
    : !isAddition && instrumentParameterOptions.length > 0
      ? instrumentParameterOptions
      : null;
  const stationConfigs = normalizeDeviceConfigsForForm(
    configs
      .filter((config) => stationAliases.has(config.stationId))
      .map((config) =>
        allowedParameterOptions
          ? {
              ...config,
              channels: config.channels.flatMap((channel) => {
                const parameter = useLiveParameters
                  ? approvedParameterLabel(channel.dataType, monitoringPointParameterOptions)
                  : allowedParameterOptions.find(
                      (label) => parameterKey(label) === parameterKey(channel.dataType),
                    );
                return parameter === undefined ? [] : [{ ...channel, dataType: parameter }];
              }),
            }
          : config,
      ),
  );
  const responseMonitoringPoint = monitoringPoint
    ? { ...monitoringPoint, parameters: monitoringPointParameterOptions }
    : null;
  const parameterOptions = [
    ...new Set([
      ...monitoringPointParameterOptions,
      ...stationConfigs.flatMap((config) => config.channels.map((channel) => channel.dataType)),
    ]),
  ];
  const connectionForms = stationConfigs.map((config, index) =>
    toDeviceConfigFormConnection(config, stationId, index),
  );
  const deviceCodeOptions =
    connectionForms.length > 0
      ? connectionForms.map((connection) => connection.deviceCode)
      : [toDeviceCode(stationId, 0)];
  const savedStatusManagement = isAddition
    ? mergeSchedules(stationConfigs)
    : stationConfigs.find((config) => config.statusManagement)?.statusManagement;
  const statusManagement = normalizeStatusManagementDateTimes(
    savedStatusManagement ?? {
      selectedParameters: ['ทั้งหมด'],
      startAt: null,
      endAt: null,
      status: 'Normal',
      schedules: [],
    },
  );

  const parameterMappings = stationConfigs.flatMap((config, configIndex) =>
    config.channels.map((channel) =>
      toDeviceConfigParameterMapping(
        config.id,
        getDeviceCode(config, stationId, configIndex),
        channel,
      ),
    ),
  );
  if (useLiveParameters) {
    const mapped = new Set(parameterMappings.map((mapping) => mapping.parameter));
    for (const parameter of monitoringPointParameterOptions) {
      if (mapped.has(parameter)) continue;
      const onlyConfig = stationConfigs.length === 1 ? stationConfigs[0] : null;
      parameterMappings.push({
        ...toDeviceConfigParameterMapping(
          onlyConfig?.id ?? 0,
          onlyConfig ? getDeviceCode(onlyConfig, stationId, 0) : '',
          { dataType: parameter, addressId: null, offset: null },
        ),
        configId: onlyConfig?.id ?? null,
      });
    }
  }
  return {
    requestId: request.id,
    requestNo: request.requestNo,
    stationId,
    monitoringPoint: responseMonitoringPoint,
    parameterOptions,
    deviceCodeOptions,
    connectionForms,
    statusManagement,
    parameterMappings,
    testResults: [],
    rawConfigs: toDeviceConfigRawConfig(stationId, stationConfigs, statusManagement),
  };
}

function getDeviceConfigParameterOptions(point: MeasurementPointDTO | null): string[] {
  if (!point) return [];
  const instrumentParameters = getMeasurementInstrumentParameterOptions(point);
  return instrumentParameters.length > 0 ? instrumentParameters : point.parameters;
}

function getMeasurementInstrumentParameterOptions(point: MeasurementPointDTO | null): string[] {
  return (
    point?.measurementInstruments?.parameters
      ?.map((parameter) => parameter.parameter)
      .filter((parameter): parameter is string => Boolean(parameter)) ?? []
  );
}

function findMonitoringPoint(
  request: ConnectionRequestDTO,
  stationId?: string,
): MeasurementPointDTO | null {
  if (!stationId) return request.measurementPoints[0] ?? null;
  return (
    request.measurementPoints.find(
      (point) => point.pointCode === stationId || point.pointName === stationId,
    ) ?? null
  );
}

function toDeviceConfigFormConnection(
  config: DeviceConnectionConfigDTO,
  stationId: string,
  index: number,
): DeviceConfigFormConnectionDTO {
  return {
    id: config.id,
    configId: config.id,
    type: protocolToConnectionType(config.protocol),
    protocol: config.protocol,
    deviceCode: getDeviceCode(config, stationId, index),
    values: settingsToFormValues(config.protocol, config.settings),
  };
}

function toDeviceConfigParameterMapping(
  configId: number,
  deviceCode: string,
  channel: DeviceConnectionConfigDTO['channels'][number],
): DeviceConfigFormParameterMappingDTO {
  return {
    configId,
    deviceCode,
    addressId: valueToString(channel.addressId),
    parameter: channel.dataType,
    testMode: false,
    min: channel.valueRange ? valueToString(channel.valueRange.min) : '',
    max: channel.valueRange ? valueToString(channel.valueRange.max) : '',
    alertLow: channel.alertLow == null ? '' : String(channel.alertLow),
    alertHigh: channel.alertHigh == null ? '' : String(channel.alertHigh),
    valueFormat: valueFormatToThai(channel.valueFormat ?? null),
    scaleMin: valueToString(channel.scaleMin),
    scaleMax: valueToString(channel.scaleMax),
    gain: valueToString(channel.gain),
    offset: valueToString(channel.offset),
    oxygenCorrection7Percent: channel.oxygenCorrection7Percent ?? false,
    encodingData: encodingToFormLabel(channel.encoding ?? null),
    status: channel.status ?? '',
  };
}

function toDeviceConfigRawConfig(
  stationId: string,
  configs: DeviceConnectionConfigDTO[],
  statusManagement: DeviceConfigFormDetailDTO['statusManagement'],
): DeviceConfigFormDetailDTO['rawConfigs'] {
  return {
    stationId,
    device: configs.map((config, index) => ({
      deviceCode: getDeviceCode(config, stationId, index),
      protocol: config.protocol,
      settings: config.settings,
    })),
    channels: configs.flatMap((config, configIndex) =>
      config.channels.map((channel) => ({
        deviceCode: getDeviceCode(config, stationId, configIndex),
        addressId: channel.addressId,
        dataType: channel.dataType,
        testMode: false,
        valueRange: channel.valueRange ?? null,
        alertLow: channel.alertLow ?? null,
        alertHigh: channel.alertHigh ?? null,
        valueFormat: channel.valueFormat ?? null,
        scaleMin: channel.scaleMin ?? null,
        scaleMax: channel.scaleMax ?? null,
        gain: channel.gain ?? null,
        offset: channel.offset,
        oxygenCorrection7Percent: channel.oxygenCorrection7Percent ?? false,
        encoding: channel.encoding ?? null,
        status: channel.status ?? null,
      })),
    ),
    statusManagement,
  };
}

function toDeviceConfigPayloadGroups(
  configs: DeviceConnectionConfigDTO[],
): DeviceConfigFormDetailDTO['rawConfigs'][] {
  const groups = new Map<string, DeviceConnectionConfigDTO[]>();
  for (const config of configs) {
    const group = groups.get(config.stationId) ?? [];
    group.push(config);
    groups.set(config.stationId, group);
  }

  return Array.from(groups.entries()).map(([stationId, stationConfigs]) =>
    toDeviceConfigRawConfig(stationId, stationConfigs, toStatusManagement(stationConfigs)),
  );
}

function toDeviceConfigPayloadResponse(
  configs: DeviceConnectionConfigDTO[],
): DeviceConfigPayloadResponseDTO {
  const groups = toDeviceConfigPayloadGroups(configs);
  return groups.length === 1 ? groups[0] : groups;
}

function toStatusManagement(
  configs: DeviceConnectionConfigDTO[],
): DeviceConfigFormDetailDTO['statusManagement'] {
  return normalizeStatusManagementDateTimes(
    configs.find((config) => config.statusManagement)?.statusManagement ?? {
      selectedParameters: ['ทั้งหมด'],
      startAt: null,
      endAt: null,
      status: 'Normal',
      schedules: [],
    },
  );
}

function normalizeStatusManagementDateTimes(
  statusManagement: DeviceConfigFormDetailDTO['statusManagement'],
): DeviceConfigFormDetailDTO['statusManagement'] {
  return {
    ...statusManagement,
    startAt: toCanonicalStatusDateTime(statusManagement.startAt),
    endAt: toCanonicalStatusDateTime(statusManagement.endAt),
    schedules: statusManagement.schedules.map((schedule) => ({
      ...schedule,
      startAt: toCanonicalStatusDateTime(schedule.startAt),
      endAt: toCanonicalStatusDateTime(schedule.endAt),
    })),
  };
}

function getDeviceCode(
  config: Pick<DeviceConnectionConfigDTO, 'deviceCode'>,
  stationId: string,
  index: number,
): string {
  return config.deviceCode || toDeviceCode(stationId, index);
}

function protocolToConnectionType(protocol: string): DeviceConfigFormConnectionDTO['type'] {
  if (protocol === 'POMS_BOX') return 'POMS Box';
  if (protocol === 'MODBUS_RTU') return 'Modbus RTU';
  if (protocol === 'DCON_ASCII') return 'DCON';
  if (protocol === 'SERIAL_ASCII') return 'Serial ASCII';
  if (protocol === 'MODBUS_TCP') return 'Modbus TCP';
  if (protocol === 'MSSQL') return 'Microsoft SQL';
  return 'MySQL';
}

function settingsToFormValues(
  protocol: string,
  settings: Record<string, unknown>,
): Record<string, string> {
  if (protocol === 'POMS_BOX') return {};

  if (protocol === 'MODBUS_RTU' || protocol === 'DCON_ASCII' || protocol === 'SERIAL_ASCII') {
    const range = readRange(settings.valueRange);
    return {
      comport: valueToString(settings.comPort),
      slaveId: valueToString(settings.slaveId),
      baudRate: valueToString(settings.baudRate),
      parity: parityToFormLabel(settings.parity),
      stopBits: valueToString(settings.stopBits),
      dataBits: valueToString(settings.dataBits),
      measureMin: range.min,
      measureMax: range.max,
      quantity: valueToString(settings.quantity),
      ...(protocol === 'MODBUS_RTU' && settings.readFunction !== undefined
        ? { readFunction: valueToString(settings.readFunction) }
        : {}),
    };
  }

  if (protocol === 'MODBUS_TCP') {
    const range = readRange(settings.valueRange);
    return {
      slaveId: valueToString(settings.slaveId),
      hostIp: valueToString(settings.hostIp),
      port: valueToString(settings.port),
      measureMin: range.min,
      measureMax: range.max,
      quantity: valueToString(settings.quantity),
      ...(settings.readFunction !== undefined
        ? { readFunction: valueToString(settings.readFunction) }
        : {}),
    };
  }

  const range = readRange(settings.valueRange);
  return {
    hostIp: valueToString(settings.hostIp),
    port: valueToString(settings.port),
    dbUser: valueToString(settings.dbUser),
    dbPass: valueToString(settings.dbPass),
    dbName: valueToString(settings.dbName),
    minuteTableName: valueToString(settings.minuteTableName),
    fiveMinuteTableName: valueToString(settings.fiveMinuteTableName),
    hourlyTableName: valueToString(settings.hourlyTableName),
    measureMin: range.min,
    measureMax: range.max,
  };
}

function readRange(value: unknown): { min: string; max: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { min: '', max: '' };
  }
  const range = value as { min?: unknown; max?: unknown };
  return {
    min: valueToString(range.min),
    max: valueToString(range.max),
  };
}

function parityToFormLabel(value: unknown): string {
  if (value === 'EVEN') return 'Even';
  if (value === 'ODD') return 'Odd';
  if (value === 'NONE') return 'None';
  return valueToString(value);
}

function valueFormatToThai(value: string | null): string {
  if (!value) return '';
  if (value === 'CURRENT') return 'ค่ากระแสไฟฟ้า';
  if (value === 'VOLTAGE') return 'ค่าแรงดันไฟฟ้า';
  if (value === 'MEASUREMENT_VALUE') return 'ค่าข้อมูลตรวจวัด';
  return value;
}

function encodingToFormLabel(value: string | null): string {
  if (!value) return '';
  const known: Record<string, string> = {
    SIGNED: 'Signed',
    UNSIGNED: 'Unsigned',
    BIG_ENDIAN: 'Big Endian',
    LITTLE_ENDIAN: 'Little Endian',
    SIGNED16_BIG_ENDIAN: 'Signed16 - Big Endian',
    SIGNED16_LITTLE_ENDIAN: 'Signed16 - Little Endian',
    UNSIGNED16_BIG_ENDIAN: 'Unsigned16 - Big Endian',
    UNSIGNED16_LITTLE_ENDIAN: 'Unsigned16 - Little Endian',
    SIGNED32_BIG_ENDIAN: 'Signed32 - Big Endian',
    SIGNED32_LITTLE_ENDIAN: 'Signed32 - Little Endian',
    UNSIGNED32_BIG_ENDIAN: 'Unsigned32 - Big Endian',
    UNSIGNED32_LITTLE_ENDIAN: 'Unsigned32 - Little Endian',
    FLOAT32_BIG_ENDIAN: 'Float32 - Big Endian',
    FLOAT32_LITTLE_ENDIAN: 'Float32 - Little Endian',
    FLOAT64_BIG_ENDIAN: 'Float64 - Big Endian',
    FLOAT64_LITTLE_ENDIAN: 'Float64 - Little Endian',
  };
  return known[value] ?? value;
}

function toDeviceCode(stationId: string, index: number): string {
  return `${stationId || 'STATION'}/${String(index + 1).padStart(2, '0')}`;
}

function valueToString(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function findFactorySummary(
  request: ConnectionRequestDTO,
  factoryMap: Map<string, FactorySummaryDTO>,
): FactorySummaryDTO | null {
  const summary =
    factoryMap.get(request.factoryId) ?? factoryMap.get(request.factoryRegistrationNo);
  if (summary) {
    return {
      ...summary,
      industryMainOrder: summary.industryMainOrder ?? request.industryMainOrder,
      industrySubOrder: summary.industrySubOrder ?? request.industrySubOrder,
      businessActivity: summary.businessActivity ?? request.businessActivity,
      eia: summary.eia ?? toLegacyEiaLabel(request.hasEia),
      projectName: summary.projectName ?? request.projectName,
      address: summary.address ?? request.address,
      ...(summary.address == null
        ? {
            province: summary.province?.trim()
              ? summary.province
              : (request.provinceName ?? summary.province),
            ...(Object.hasOwn(summary, 'provinceName') && !summary.provinceName?.trim()
              ? { provinceName: request.provinceName ?? summary.provinceName }
              : {}),
            ...(Object.hasOwn(summary, 'districtName') && !summary.districtName?.trim()
              ? { districtName: request.districtName ?? summary.districtName }
              : {}),
          }
        : {}),
      latitude: summary.latitude ?? (request.latitude === null ? null : String(request.latitude)),
      longitude:
        summary.longitude ?? (request.longitude === null ? null : String(request.longitude)),
    };
  }

  return {
    id: null,
    factoryId: request.factoryId,
    factoryName: request.factoryName,
    newRegistrationNo: /^\d{14}$/.test(request.factoryId)
      ? request.factoryId
      : request.factoryRegistrationNo,
    oldRegistrationNo:
      /^\d{14}$/.test(request.factoryId) && request.factoryRegistrationNo !== request.factoryId
        ? request.factoryRegistrationNo
        : null,
    industryType: null,
    industryMainOrder: request.industryMainOrder,
    industrySubOrder: request.industrySubOrder,
    businessActivity: request.businessActivity,
    eia: toLegacyEiaLabel(request.hasEia),
    projectName: request.projectName,
    address: request.address,
    latitude: request.latitude === null ? null : String(request.latitude),
    longitude: request.longitude === null ? null : String(request.longitude),
    province: request.provinceName ?? null,
  };
}

function toLegacyEiaLabel(hasEia: boolean | null): 'มี' | 'ไม่มี' | null {
  if (hasEia === null) return null;
  return hasEia ? 'มี' : 'ไม่มี';
}

function findCodeIssuedAt(request: ConnectionRequestDTO): string | null {
  const history = request.statusHistory.find(
    (item) => item.status === CONNECTION_REQUEST_STATUS.WAITING_CONNECTION,
  );
  return history?.changedAt ?? request.connectionDueAt ?? null;
}

function isAddPointRequestWithoutDeviceSetup(request: ConnectionRequestDTO): boolean {
  return (
    request.requestType === CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT &&
    request.measurementPoints.length > 0 &&
    request.measurementPoints.every(
      (point) =>
        point.monitoringPointStatus === 'ได้รับการยกเว้นทั้งหมด' ||
        (point.monitoringPointStatus === 'อยู่ระหว่างขยายเวลา' && point.parameters.length === 0),
    )
  );
}

function isPastConnectionDueDate(connectionDueAt: string | null, now: Date): boolean {
  if (!connectionDueAt) return false;
  return new Date(connectionDueAt).getTime() < now.getTime();
}

function appendAutoCancelNote(revisionReason: string | null | undefined): string {
  return [revisionReason, CONNECTION_TIMEOUT_AUTO_CANCEL_NOTE]
    .filter((note): note is string => typeof note === 'string' && note.length > 0)
    .join('\n');
}

function formatThaiDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear() + 543}`;
}

function ensureSingleMeasurementPoint(input: CreateConnectionRequestInput): void {
  if (input.measurementPoints.length !== 1) {
    throw new BadRequestError('Add parameter request must reference exactly one measurement point');
  }
}

function ensureRequestFormSections(
  input: CreateConnectionRequestInput,
  requestType: ConnectionRequestType,
  allowMissingSections = false,
): void {
  if (requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER) {
    ensureSingleMeasurementPoint(input);
  }

  input.measurementPoints.forEach((point, index) => {
    if (requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER && !point.pointCode) {
      throw new BadRequestError(
        'Existing measurement point code is required for add parameter request',
        {
          path: `measurementPoints.${index}.pointCode`,
        },
      );
    }

    if (
      requestType === CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT ||
      requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER
    ) {
      if (
        (!point.details && !allowMissingSections) ||
        (point.details && Object.keys(point.details).length === 0)
      ) {
        throw new BadRequestError('Measurement point detail section is required', {
          path: `measurementPoints.${index}.details`,
        });
      }
      if (
        requestType === CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT &&
        input.systemType === 'CEMS' &&
        (!point.documentsAndImages || point.documentsAndImages.length === 0)
      ) {
        throw new BadRequestError('Documents and images section is required for CEMS', {
          path: `measurementPoints.${index}.documentsAndImages`,
        });
      }
    }

    if (
      requestType === CONNECTION_REQUEST_TYPE.ADD_MEASUREMENT_POINT ||
      requestType === CONNECTION_REQUEST_TYPE.ADD_PARAMETER
    ) {
      if (!point.measurementInstruments && !allowMissingSections) {
        throw new BadRequestError('Measurement instruments section is required', {
          path: `measurementPoints.${index}.measurementInstruments`,
        });
      }
    }
  });
}

function clearPendingPointCodes(input: CreateConnectionRequestInput): CreateConnectionRequestInput {
  return {
    ...input,
    measurementPoints: input.measurementPoints.map((point) => ({
      ...point,
      pointCode: null,
    })),
  };
}

function toOperatorFactoryMeasurementPoint(
  point: CurrentFactoryMeasurementPointDTO,
): OperatorFactoryMeasurementPointDTO {
  const parameters = uniqueParameterDisplayNames(point.parameters);

  return {
    ...currentManagedStatus(point),
    stationId: point.stationId,
    pointName: point.pointName,
    pointCode: point.pointCode,
    systemType: point.systemType,
    parameters,
    monitoringPointStatus: point.monitoringPointStatus ?? null,
    parameterStandards: toParameterStandards(parameters, point.measurementInstruments),
    data: [],
  };
}

function getFactoryLogoUrl(points: CurrentFactoryMeasurementPointDTO[]): string | null {
  for (const point of points) {
    const fileUrl = point.factoryLogo?.fileUrl;
    if (typeof fileUrl === 'string' && fileUrl) return fileUrl;
  }

  const cemsPoints = points.filter((point) => point.systemType === 'CEMS');

  for (const point of cemsPoints) {
    const documentsAndImages = point.documentsAndImages ?? [];
    const logoDocument = documentsAndImages.find(
      (document) =>
        typeof document?.title === 'string' &&
        document.title.trim() === FACTORY_LOGO_DOCUMENT_TITLE &&
        typeof document.fileUrl === 'string' &&
        document.fileUrl,
    );
    if (logoDocument?.fileUrl) return logoDocument.fileUrl;
  }

  for (const point of cemsPoints) {
    const fileUrl = point.documentsAndImages?.[FACTORY_LOGO_DOCUMENT_INDEX]?.fileUrl;
    if (typeof fileUrl === 'string' && fileUrl) return fileUrl;
  }

  return null;
}

function buildFactoryLookupKeyMap(factories: FactorySummaryDTO[]): Map<string, string> {
  const keys = new Map<string, string>();

  factories.forEach((factory) => {
    [factory.factoryId, factory.newRegistrationNo, factory.oldRegistrationNo].forEach((key) => {
      if (key) keys.set(key, factory.factoryId);
    });
  });

  return keys;
}

function buildEligibleFactoryIdMap(factories: FactorySummaryDTO[]): Map<number, string> {
  return new Map(
    factories.flatMap((factory) =>
      factory.eligibleFactoryId === null || factory.eligibleFactoryId === undefined
        ? []
        : [[factory.eligibleFactoryId, factory.factoryId] as const],
    ),
  );
}

async function listCurrentPointsForOperatorFactories(
  factories: FactorySummaryDTO[],
): Promise<CurrentFactoryMeasurementPointDTO[]> {
  // Legacy summaries without an eligible ID can require three aliases per factory.
  return loadInBatches(factories, (batch) => {
    const eligibleIds = [...buildEligibleFactoryIdMap(batch).keys()];
    const legacyKeys = [
      ...buildFactoryLookupKeyMap(
        batch.filter((factory) => factory.eligibleFactoryId == null),
      ).keys(),
    ];
    return connectionRequestsRepository.listConnectedMeasurementPointsForFactories(
      legacyKeys,
      eligibleIds,
    );
  });
}

const parameterUnitLabels: Record<string, string> = {
  co: 'CO (ppm)',
  nox: 'NOx (ppm)',
  temp: 'Temp. (°C)',
  temperature: 'Temp. (°C)',
  o2: 'O2 (%)',
  flow: 'Flow Rate (m3/hr)',
  bod: 'BOD (mg/L)',
  cod: 'COD (mg/L)',
  tss: 'TSS (mg/L)',
};
const canonicalFlowRateLabel = parameterUnitLabels.flow;

function toParameterDisplayName(parameter: string): string {
  const trimmed = parameter.trim();
  if (!trimmed) return trimmed;
  if (isCubicMetersPerHourFlowParameter(trimmed)) return canonicalFlowRateLabel;
  if (/\([^)]*\)/.test(trimmed)) return trimmed;

  const normalized = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return parameterUnitLabels[normalized] ?? trimmed;
}

function uniqueParameterDisplayNames(parameters: string[]): string[] {
  const displayNames = new Map<string, string>();

  for (const parameter of parameters) {
    const displayName = toParameterDisplayName(parameter);
    const key = displayName.toLowerCase();
    if (displayName && !displayNames.has(key)) displayNames.set(key, displayName);
  }

  return [...displayNames.values()];
}

function toParameterStandards(
  parameters: string[],
  measurementInstruments: MeasurementInstrumentsInput | null | undefined,
): OperatorFactoryParameterStandardDTO[] {
  const candidates = (measurementInstruments?.parameters ?? []).flatMap((instrument) => {
    const rawParameter = instrument.parameter?.trim();
    if (!rawParameter) return [];

    const displayParameter = toParameterDisplayName(rawParameter);
    return [
      {
        rawExactKey: normalizeParameterDisplayKey(rawParameter),
        displayExactKey: normalizeParameterDisplayKey(displayParameter),
        identityKey: toParameterIdentityKey(displayParameter),
        looseKey: toCanonicalParameterNameKey(displayParameter),
        unit: normalizeParameterUnit(extractParameterUnit(displayParameter)),
        standardCriteria: toOperatorFactoryMeasurementCriteria(instrument.standardCriteria),
        eiaCriteria: toOperatorFactoryMeasurementCriteria(instrument.eiaCriteria),
      },
    ];
  });

  return parameters.map((parameter) => {
    const exactKey = normalizeParameterDisplayKey(parameter);
    const identityKey = toParameterIdentityKey(parameter);
    const looseKey = toCanonicalParameterNameKey(parameter);
    const unit = normalizeParameterUnit(extractParameterUnit(parameter));
    const looseMatches = candidates.filter(
      (candidate) => candidate.looseKey === looseKey && (!unit || !candidate.unit),
    );
    const standards =
      candidates.find((candidate) => candidate.rawExactKey === exactKey) ??
      candidates.find((candidate) => candidate.displayExactKey === exactKey) ??
      candidates.find((candidate) => candidate.identityKey === identityKey) ??
      (looseMatches.length === 1 ? looseMatches[0] : undefined);

    return {
      parameter,
      standardCriteria: standards?.standardCriteria ?? null,
      eiaCriteria: standards?.eiaCriteria ?? null,
    };
  });
}

function toOperatorFactoryMeasurementCriteria(
  value: unknown,
): OperatorFactoryParameterStandardDTO['standardCriteria'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const criteria = value as Record<string, unknown>;
  if (typeof criteria.enabled !== 'boolean') return null;

  const standardValue = toOperatorFactoryStandardValue(criteria.standardValue);
  if (standardValue === undefined) return null;

  if (!Array.isArray(criteria.rows) || criteria.rows.length > 3) return null;
  const rows = criteria.rows.map(toOperatorFactoryMeasurementCriteriaRow);
  if (rows.some((row) => row === null)) return null;

  return {
    enabled: criteria.enabled,
    standardValue,
    rows: rows.filter((row): row is NonNullable<typeof row> => row !== null),
  };
}

function toOperatorFactoryStandardValue(value: unknown): string | number | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string') return undefined;

  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.length <= 255 ? trimmed : undefined;
}

function toOperatorFactoryMeasurementCriteriaRow(value: unknown): {
  level: 'normal' | 'warning' | 'critical';
  min: number | null;
  max: number | null;
} | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const row = value as Record<string, unknown>;
  if (row.level !== 'normal' && row.level !== 'warning' && row.level !== 'critical') return null;
  if (!isNullableFiniteNumber(row.min) || !isNullableFiniteNumber(row.max)) return null;

  return { level: row.level, min: row.min, max: row.max };
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function toParameterIdentityKey(parameter: string): string {
  return `${toCanonicalParameterNameKey(parameter)}:${normalizeParameterUnit(
    extractParameterUnit(parameter),
  )}`;
}

function toCanonicalParameterNameKey(parameter: string): string {
  const key = toParameterColumnPrefix(parameter);
  if (key === 'temperature') return 'temp';
  if (key === 'flowrate') return 'flow';
  return key;
}

function normalizeParameterDisplayKey(parameter: string): string {
  return parameter
    .normalize('NFKD')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, '');
}

function isCubicMetersPerHourFlowParameter(parameter: string): boolean {
  const normalizedName = toParameterColumnPrefix(parameter);
  const normalizedUnit = normalizeParameterUnit(extractParameterUnit(parameter));
  const isFlowName = normalizedName === 'flow' || normalizedName === 'flowrate';
  return isFlowName && (!normalizedUnit || normalizedUnit === 'm3hr');
}

function filterEligibleFactoryRowsByQuery(
  factories: SelectedEligibleFactoryDTO[],
  query: ListOperatorFactoriesQuery,
  measurementPointsByFactory: Map<string, CurrentFactoryMeasurementPointDTO[]>,
): SelectedEligibleFactoryDTO[] {
  if (!query.systemType) return factories;

  return factories.filter(
    (factory) =>
      filterMeasurementPointsBySystem(
        measurementPointsByFactory.get(factory.factoryId) ?? [],
        query.systemType,
      ).length > 0,
  );
}

function buildEligibleFactoryLookupKeyMap(
  factories: SelectedEligibleFactoryDTO[],
): Map<string, string> {
  const keys = new Map<string, string>();

  factories.forEach((factory) => {
    [factory.factoryId, factory.factoryRegistrationNo].forEach((key) => {
      if (key) keys.set(key, factory.factoryId);
    });
  });

  return keys;
}

function mapConnectedMeasurementPointsToDashboardFactories(
  connectedPoints: CurrentFactoryMeasurementPointDTO[],
  factoryIdByLookupKey: Map<string, string>,
  factoryIdByEligibleFactoryId: Map<number, string>,
): Map<string, CurrentFactoryMeasurementPointDTO[]> {
  const measurementPointsByFactory = new Map<string, CurrentFactoryMeasurementPointDTO[]>();

  connectedPoints.forEach((point) => {
    const factoryId =
      (point.eligibleFactoryId === null || point.eligibleFactoryId === undefined
        ? undefined
        : factoryIdByEligibleFactoryId.get(point.eligibleFactoryId)) ??
      factoryIdByLookupKey.get(point.factoryId) ??
      point.factoryId;
    const currentPoints = measurementPointsByFactory.get(factoryId) ?? [];
    measurementPointsByFactory.set(factoryId, [...currentPoints, { ...point, factoryId }]);
  });

  return measurementPointsByFactory;
}

function mapLatestNewConnectionRequestsToFactories(
  requests: ConnectionRequestDTO[],
  factoryIdByLookupKey: Map<string, string>,
  factoryIdByEligibleFactoryId: Map<number, string>,
): Map<string, ConnectionRequestDTO> {
  const latestRequestByFactory = new Map<string, ConnectionRequestDTO>();

  requests.forEach((request) => {
    if (request.requestType !== CONNECTION_REQUEST_TYPE.NEW_CONNECTION) return;

    const factoryId =
      (request.eligibleFactoryId === null || request.eligibleFactoryId === undefined
        ? undefined
        : factoryIdByEligibleFactoryId.get(request.eligibleFactoryId)) ??
      factoryIdByLookupKey.get(request.factoryId) ??
      factoryIdByLookupKey.get(request.factoryRegistrationNo);
    if (!factoryId) return;

    const currentLatest = latestRequestByFactory.get(factoryId);
    if (!currentLatest || isRequestNewer(request, currentLatest)) {
      latestRequestByFactory.set(factoryId, request);
    }
  });

  return latestRequestByFactory;
}

function isRequestNewer(candidate: ConnectionRequestDTO, current: ConnectionRequestDTO): boolean {
  const candidateUpdatedAt = Date.parse(candidate.updatedAt);
  const currentUpdatedAt = Date.parse(current.updatedAt);
  if (
    Number.isFinite(candidateUpdatedAt) &&
    Number.isFinite(currentUpdatedAt) &&
    candidateUpdatedAt !== currentUpdatedAt
  ) {
    return candidateUpdatedAt > currentUpdatedAt;
  }
  return candidate.id > current.id;
}

function toOperatorFactoryOverviewBaseRow(
  factory: FactorySummaryDTO,
  currentMeasurementPoints: CurrentFactoryMeasurementPointDTO[],
  factoryMainTypeLabels: Map<string, string>,
): Omit<
  OperatorFactoryOverviewRowDTO,
  'isFavorite' | 'hasLatestHourlyMeasurement' | 'pomsMembershipStatus' | 'pomsMembershipStatusLabel'
> {
  const isInIndustrialEstate = Boolean(
    factory.industrialEstateCode || factory.industrialEstateName,
  );

  return {
    id: factory.id,
    eligibleFactoryId: factory.eligibleFactoryId ?? null,
    factoryId: factory.factoryId,
    factoryName: factory.factoryName,
    newRegistrationNo: factory.newRegistrationNo,
    oldRegistrationNo: factory.oldRegistrationNo,
    factoryLogoUrl: getFactoryLogoUrl(currentMeasurementPoints),
    industryMainOrder: factory.industryMainOrder,
    industryMainOrderLabel:
      (factory.industryMainOrder
        ? factoryMainTypeLabels.get(factory.industryMainOrder)
        : undefined) ??
      factory.industryMainOrderLabel ??
      null,
    industrySubOrder: factory.industrySubOrder,
    eia: factory.eia,
    hasEia: factory.hasEia ?? null,
    regionCode: factory.regionCode ?? factory.regionName ?? null,
    regionName: factory.regionName ?? factory.regionCode ?? null,
    provinceCode: factory.provinceCode ?? null,
    provinceName: factory.provinceName ?? factory.province,
    province: factory.province,
    address: factory.address,
    latitude: factory.latitude,
    longitude: factory.longitude,
    districtCode: factory.districtCode ?? null,
    districtName: factory.districtName ?? null,
    industrialAreaType:
      factory.industrialAreaType ??
      (isInIndustrialEstate ? 'INDUSTRIAL_ESTATE' : 'OUTSIDE_INDUSTRIAL_ESTATE'),
    industrialAreaTypeLabel:
      factory.industrialAreaTypeLabel ??
      (isInIndustrialEstate ? 'ในนิคมอุตสาหกรรม' : 'นอกนิคมอุตสาหกรรม'),
    industrialEstateCode: factory.industrialEstateCode ?? null,
    industrialEstateName: factory.industrialEstateName ?? null,
    isEligible: factory.isEligible === true,
    eligibilityStatus:
      factory.eligibilityStatus ?? (factory.isEligible === true ? 'เข้าข่าย' : 'ไม่เข้าข่าย'),
    monitoringPointCountBySystem: countMeasurementPointsBySystem(currentMeasurementPoints),
    status: currentMeasurementPoints[0]?.factoryStatus ?? 'แสดง',
    measurementPoints: currentMeasurementPoints.map(toOperatorFactoryMeasurementPoint),
  };
}

async function listPublicMapFactories(registrationNo?: string) {
  const factories = await connectionRequestsRepository.listFactoriesForAccess({
    ...publicMapHourlyAccess,
    regionalAccess: undefined,
    connectedPomsOnly: true,
    homeDashboard: true,
  });
  return factories.filter(
    (factory) =>
      factory.isEligible !== false &&
      factory.isActive !== false &&
      (!registrationNo || factory.newRegistrationNo === registrationNo),
  );
}

async function listPublicMapPointGroups(eligibleFactories: FactorySummaryDTO[]) {
  const factoryIdByLookupKey = buildFactoryLookupKeyMap(eligibleFactories);
  const factoryIdByEligibleFactoryId = buildEligibleFactoryIdMap(eligibleFactories);
  const lookupKeys = [...factoryIdByLookupKey.keys()];
  const eligibleFactoryIds = [...factoryIdByEligibleFactoryId.keys()];
  const connectedPoints =
    eligibleFactoryIds.length > 0
      ? await connectionRequestsRepository.listPublicConnectedMeasurementPointsForFactories(
          lookupKeys,
          eligibleFactoryIds,
        )
      : await connectionRequestsRepository.listPublicConnectedMeasurementPointsForFactories(
          lookupKeys,
        );
  return mapConnectedMeasurementPointsToDashboardFactories(
    connectedPoints,
    factoryIdByLookupKey,
    factoryIdByEligibleFactoryId,
  );
}

function publicMapHourlyPointKey(point: CurrentFactoryMeasurementPointDTO): string | undefined {
  const { connectedPointId, stationId } = point;
  if (
    connectedPointId === undefined ||
    !Number.isSafeInteger(connectedPointId) ||
    connectedPointId < 1
  ) {
    return undefined;
  }
  if (!stationId || !isSafeStationId(stationId)) return undefined;
  return JSON.stringify([connectedPointId, stationId, [...point.parameters].sort()]);
}

async function buildPublicMapHourlySnapshot(
  startedAt: Date,
  prepareLogos?: (logoUrls: ReadonlySet<string>) => void,
): Promise<PublicMapHourlySnapshot> {
  const cutoff = latestCompletedBangkokHourAt(startedAt);
  if (!cutoff) throw new Error('Could not determine latest completed Bangkok hour');
  const eligibleFactories = await listPublicMapFactories();
  const pointsByFactory = await listPublicMapPointGroups(eligibleFactories);
  const keysByStation = new Map<string, string[]>();
  const logoUrls = new Set<string>();
  for (const factory of eligibleFactories) {
    const points = pointsByFactory.get(factory.factoryId) ?? [];
    if (factory.isEligible !== true || !isHomeFactoryVisible(points)) continue;

    const visiblePoints = homeMeasurementPoints(points);
    if (prepareLogos) {
      const logo = getFactoryLogoUrl(visiblePoints);
      if (logo) logoUrls.add(logo);
    }
    for (const point of visiblePoints) {
      const key = publicMapHourlyPointKey(point);
      if (!key || !point.stationId) continue;
      const keys = keysByStation.get(point.stationId) ?? [];
      keys.push(key);
      keysByStation.set(point.stationId, keys);
    }
  }
  prepareLogos?.(logoUrls);
  const snapshot = new Map<string, PublicMapHourlyRows>();
  if (keysByStation.size === 0) return snapshot;

  const stationIds = [...keysByStation.keys()];
  const readHourly = await parameterValuesService.prepareHomeHourlyReader(
    stationIds,
    publicMapHourlyAccess,
    cutoff,
    { maxConcurrency: PUBLIC_MAP_HOURLY_CONCURRENCY },
  );

  for (let offset = 0; offset < stationIds.length; offset += PUBLIC_MAP_HOURLY_CONCURRENCY) {
    const batch = stationIds.slice(offset, offset + PUBLIC_MAP_HOURLY_CONCURRENCY);
    const reads = await Promise.allSettled(
      batch.map(async (stationId) => {
        try {
          return (await readHourly(stationId)).data;
        } catch (error) {
          if (error instanceof NotFoundError || error instanceof ForbiddenError) return [];
          throw error;
        }
      }),
    );
    for (const [index, result] of reads.entries()) {
      if (result.status === 'rejected') throw result.reason;
      for (const key of keysByStation.get(batch[index]) ?? []) snapshot.set(key, result.value);
    }
  }
  return snapshot;
}

function isHomeFactoryVisible(points: CurrentFactoryMeasurementPointDTO[]): boolean {
  return !points.some(
    (point) =>
      point.homeVisibility?.factoryVisible === false ||
      (!point.homeVisibility && point.factoryStatus === 'ซ่อน'),
  );
}

function homeMeasurementPoints(
  points: CurrentFactoryMeasurementPointDTO[],
): CurrentFactoryMeasurementPointDTO[] {
  return points
    .filter((point) =>
      point.homeVisibility
        ? point.homeVisibility.factoryVisible &&
          point.homeVisibility.pointVisible &&
          !point.homeVisibility.fullyExempt
        : !isExcludedMonitoringPointStatus(point.monitoringPointStatus) &&
          point.effectiveVisibility !== 'HIDDEN' &&
          point.effectiveConnectionStatus !== 'DISCONNECTED',
    )
    .map((point) => ({
      ...point,
      parameters: point.homeVisibility?.parameters ?? point.parameters,
    }));
}

function toFactoryDashboardBaseRow(
  factory: FactorySummaryDTO,
  currentMeasurementPoints: CurrentFactoryMeasurementPointDTO[],
  factoryMainTypeLabels: Map<string, string>,
): Omit<PublicFactoryMapPointDTO, 'hasLatestHourlyMeasurement'> {
  if (factory.isEligible !== true) {
    return {
      id: factory.id,
      eligibleFactoryId: null,
      factoryId: factory.factoryId,
      factoryName: factory.factoryName,
      newRegistrationNo: null,
      oldRegistrationNo: null,
      factoryLogoUrl: null,
      industryMainOrder: null,
      industryMainOrderLabel: null,
      industrySubOrder: null,
      eia: null,
      hasEia: null,
      regionCode: null,
      regionName: null,
      provinceCode: null,
      provinceName: null,
      province: null,
      address: null,
      latitude: null,
      longitude: null,
      districtCode: null,
      districtName: null,
      industrialAreaType: null,
      industrialAreaTypeLabel: null,
      industrialEstateCode: null,
      industrialEstateName: null,
      isEligible: false,
      eligibilityStatus: 'ไม่เข้าข่าย',
      monitoringPointCountBySystem: countMeasurementPointsBySystem([]),
      status: 'แสดง',
      measurementPoints: [],
    };
  }

  const industrialEstateCode = factory.industrialEstateCode?.trim() || null;
  const industrialEstateName = factory.industrialEstateName?.trim() || null;
  const isInIndustrialEstate =
    Boolean(industrialEstateCode || industrialEstateName) ||
    factory.industrialAreaType === 'INDUSTRIAL_ESTATE';

  return {
    id: factory.id,
    eligibleFactoryId: factory.eligibleFactoryId ?? null,
    factoryId: factory.factoryId,
    factoryName: factory.factoryName,
    newRegistrationNo: factory.newRegistrationNo,
    oldRegistrationNo: factory.oldRegistrationNo,
    factoryLogoUrl: getFactoryLogoUrl(currentMeasurementPoints),
    industryMainOrder: factory.industryMainOrder,
    industryMainOrderLabel:
      (factory.industryMainOrder
        ? factoryMainTypeLabels.get(factory.industryMainOrder)
        : undefined) ??
      factory.industryMainOrderLabel ??
      null,
    industrySubOrder: factory.industrySubOrder,
    eia: factory.eia,
    hasEia: factory.hasEia ?? null,
    regionCode: factory.regionCode ?? factory.regionName ?? null,
    regionName: factory.regionName ?? factory.regionCode ?? null,
    provinceCode: factory.provinceCode ?? null,
    provinceName: factory.provinceName ?? factory.province,
    province: factory.province,
    address: factory.address,
    latitude: factory.latitude,
    longitude: factory.longitude,
    districtCode: factory.districtCode ?? null,
    districtName: factory.districtName ?? null,
    industrialAreaType: isInIndustrialEstate ? 'INDUSTRIAL_ESTATE' : 'OUTSIDE_INDUSTRIAL_ESTATE',
    industrialAreaTypeLabel: isInIndustrialEstate ? 'ในนิคมอุตสาหกรรม' : 'นอกนิคมอุตสาหกรรม',
    industrialEstateCode,
    industrialEstateName,
    isEligible: factory.isEligible ?? false,
    eligibilityStatus: factory.eligibilityStatus ?? 'ไม่เข้าข่าย',
    monitoringPointCountBySystem: countMeasurementPointsBySystem(currentMeasurementPoints),
    status: currentMeasurementPoints[0]?.factoryStatus ?? 'แสดง',
    measurementPoints: currentMeasurementPoints.map(toOperatorFactoryMeasurementPoint),
  };
}

function toNonEligibleOperatorFactoryTableRow(
  factory: FactorySummaryDTO,
  eligibilityRequest?: OperatorFactoryEligibilityRequestDTO,
): ConnectionRequestFactoryTableRowDTO {
  return {
    id: factory.id,
    factoryId: factory.factoryId,
    factoryName: factory.factoryName,
    newRegistrationNo: null,
    oldRegistrationNo: null,
    industryType: null,
    industryMainOrder: null,
    industrySubOrder: null,
    businessActivity: null,
    eia: null,
    projectName: null,
    address: null,
    latitude: null,
    longitude: null,
    province: null,
    industrialEstateName: null,
    officerNotificationEmails: [],
    isEligible: false,
    eligibilityStatus: 'ไม่เข้าข่าย',
    monitoringPointCount: 0,
    requestStatusCode: null,
    eligibilityRequest: eligibilityRequest ?? null,
    canRequestEligibility: eligibilityRequest === undefined,
    status: 'แสดง',
  };
}

function toOfficerEligibleFactoryTableRow(
  factory: SelectedEligibleFactoryDTO,
): Omit<
  ConnectionRequestFactoryTableRowDTO,
  'officerNotificationEmails' | 'monitoringPointCount' | 'status'
> {
  return {
    id: factory.id,
    factoryId: factory.factoryId,
    factoryName: factory.factoryName,
    newRegistrationNo: factory.factoryId,
    oldRegistrationNo:
      factory.factoryRegistrationNo === factory.factoryId ? null : factory.factoryRegistrationNo,
    industryType: factory.businessActivity,
    industryMainOrder: factory.factoryClass,
    industrySubOrder: factory.factorySubclass,
    businessActivity: factory.businessActivity,
    eia: factory.eia ?? toEiaLabel(factory.hasEia),
    ...(factory.eiaOther !== undefined ? { eiaOther: factory.eiaOther } : {}),
    projectName: factory.projectName ?? null,
    address: factory.address,
    latitude: toStringOrNull(factory.latitude),
    longitude: toStringOrNull(factory.longitude),
    province: factory.provinceName,
    industrialEstateName: factory.industrialEstateName ?? null,
    isEligible: true,
    eligibilityStatus: 'เข้าข่าย',
    requestStatusCode: null,
    eligibilityRequest: null,
    canRequestEligibility: false,
  };
}

function filterMeasurementPointsBySystem<T extends { systemType: ConnectionSystemType }>(
  measurementPoints: T[],
  systemType: ConnectionSystemType | undefined,
): T[] {
  if (!systemType) return measurementPoints;
  return measurementPoints.filter((point) => point.systemType === systemType);
}

function toEiaLabel(value: boolean | null | undefined): 'มี' | 'ไม่มี' | null {
  if (value === null || value === undefined) return null;
  return value ? 'มี' : 'ไม่มี';
}

function toStringOrNull(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

function readSharedOperatorHomeData<T>(
  reads: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  const pending = reads.get(key);
  if (pending) return pending;

  const read = load().finally(() => {
    reads.delete(key);
  });
  reads.set(key, read);
  return read;
}

function readOperatorHomeConnectedPoints(
  lookup: OperatorHomePointLookup,
): Promise<CurrentFactoryMeasurementPointDTO[]> {
  // Each caller has already scoped the factories before a matching read can share work.
  return readSharedOperatorHomeData(pendingOperatorHomePointReads, JSON.stringify(lookup), () =>
    connectionRequestsRepository.listConnectedMeasurementPointsForFactories(...lookup),
  );
}

async function readOperatorHomeHourlySnapshots(
  points: OperatorFactoryMeasurementPointDTO[],
  sources: ReadonlyMap<OperatorFactoryMeasurementPointDTO, CurrentFactoryMeasurementPointDTO>,
  access: ParameterValueAccessContext,
  cutoff: DateHour,
): Promise<ReadonlyMap<OperatorFactoryMeasurementPointDTO, PublicMapHourlyRows> | undefined> {
  const ids = points.flatMap((point) => {
    const id = sources.get(point)?.connectedPointId;
    return id === undefined ? [] : [id];
  });
  const emptyRows = () =>
    new Map<OperatorFactoryMeasurementPointDTO, PublicMapHourlyRows>(points.map((point) => [point, []]));
  if (ids.length === 0) return emptyRows();

  try {
    const { hasCompleted, snapshots } = await readSharedOperatorHomeData(
      pendingOperatorHomeSnapshotReads,
      JSON.stringify(ids),
      () => homeHourlySnapshotRepository.read(ids),
    );
    // The first sweep fills the database in the background while the existing read still serves Home.
    if (!hasCompleted) return undefined;

    const cut = formatHomeHourlyCutoff(cutoff);
    const rawRows = new Map<OperatorFactoryMeasurementPointDTO, PublicMapHourlyRows>();
    const stationIds = new Set<string>();
    for (const point of points) {
      const source = sources.get(point);
      if (!point.stationId || source?.connectedPointId === undefined) continue;
      const snapshot = snapshots.get(source.connectedPointId);
      if (
        snapshot?.stationId === point.stationId &&
        snapshot.pointGeneration === source[HOME_POINT_GENERATION] &&
        snapshot.cutoff <= cut &&
        snapshot.rows.length > 0
      ) {
        rawRows.set(point, snapshot.rows);
        stationIds.add(point.stationId);
      }
    }

    if (stationIds.size === 0) return emptyRows();

    const filterRows = await parameterValuesService.prepareStoredHomeHourlyReader(
      [...stationIds],
      access,
      { maxConcurrency: DASHBOARD_HOURLY_CONCURRENCY },
    );
    return new Map(
      points.map((point) => [
        point,
        point.stationId ? (filterRows(point.stationId, rawRows.get(point)) ?? []) : [],
      ]),
    );
  } catch (error) {
    logger.warn('[operator-factories] Failed to read or authorize the hourly snapshot', {
      errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
    });
    return emptyRows();
  }
}

async function populateLatestHourlyMeasurements<
  TFactory extends { measurementPoints: OperatorFactoryMeasurementPointDTO[] },
>(
  factories: TFactory[],
  access: ParameterValueAccessContext,
  mode: 'overview' | 'home' | 'public-map' = 'overview',
  cachedRows?: ReadonlyMap<OperatorFactoryMeasurementPointDTO, PublicMapHourlyRows>,
  latestCompletedBangkokHour = latestCompletedBangkokHourAt(nowProvider()),
): Promise<TFactory[]> {
  const homeDashboard = mode !== 'overview';
  let readLatestHourly = (stationId: string) =>
    parameterValuesService.latestHourly(
      stationId,
      access,
      latestCompletedBangkokHour ?? undefined,
      ...(homeDashboard ? [{ homeHour: true } as const] : []),
    );

  if (homeDashboard && latestCompletedBangkokHour) {
    const stationIds = new Set<string>();
    for (const factory of factories) {
      for (const point of factory.measurementPoints) {
        if (point.stationId && isSafeStationId(point.stationId) && !cachedRows?.has(point)) {
          stationIds.add(point.stationId);
        }
      }
    }

    if (stationIds.size > 0) {
      try {
        const options = mode === 'home' ? [{ maxConcurrency: DASHBOARD_HOURLY_CONCURRENCY }] : [];
        readLatestHourly = await parameterValuesService.prepareHomeHourlyReader(
          [...stationIds],
          access,
          latestCompletedBangkokHour,
          ...options,
        );
      } catch (error) {
        logger.warn('[operator-factories] Failed to prepare hourly measurement lookup', {
          mode,
          errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
        });
      }
      if (mode === 'home') {
        readLatestHourly = await readDashboardHourlyStations(stationIds, readLatestHourly);
      }
    }
  }

  const factoriesWithLatestMeasurements = await Promise.all(
    factories.map(async (factory) => {
      const measurementPoints = await Promise.all(
        factory.measurementPoints.map(async (point) => ({
          ...point,
          ...(await loadLatestHourlyMeasurementData(
            point.stationId,
            readLatestHourly,
            point.parameters,
            latestCompletedBangkokHour,
            homeDashboard,
            point.parameterStandards,
            cachedRows?.get(point),
          )),
        })),
      );
      const factoryWithLatestMeasurements = {
        ...factory,
        measurementPoints,
      };
      return factoryWithLatestMeasurements;
    }),
  );

  return factoriesWithLatestMeasurements.map((factory) => ({
    ...factory,
    hasLatestHourlyMeasurement: hasMeasurementsForHour(
      factory.measurementPoints,
      latestCompletedBangkokHour,
    ),
  }));
}

async function readDashboardHourlyStations(
  stationIds: ReadonlySet<string>,
  readStation: (stationId: string) => ReturnType<typeof parameterValuesService.latestHourly>,
): Promise<typeof readStation> {
  const reads = new Map<string, ReturnType<typeof readStation>>();
  const remaining = stationIds.values();
  await Promise.all(
    Array.from({ length: Math.min(DASHBOARD_HOURLY_CONCURRENCY, stationIds.size) }, async () => {
      for (const stationId of remaining) {
        const read = Promise.resolve().then(() => readStation(stationId));
        reads.set(stationId, read);
        // Let the existing per-point projection handle a failed station independently.
        await read.catch(() => undefined);
      }
    }),
  );
  return (stationId) => reads.get(stationId) ?? readStation(stationId);
}

interface DateHour {
  date: string;
  hour: number;
}

function hasMeasurementsForHour(
  measurementPoints: OperatorFactoryMeasurementPointDTO[],
  currentHour: DateHour | null,
): boolean {
  if (!currentHour || measurementPoints.length === 0) return false;

  return measurementPoints.every(
    (point) =>
      point.data.length > 0 && point.data.every((row) => isMeasurementRowInHour(row, currentHour)),
  );
}

function isMeasurementRowInHour(row: Record<string, unknown>, currentHour: DateHour): boolean {
  const sourceHour = measurementRowDateHour(row);
  return sourceHour?.date === currentHour.date && sourceHour.hour === currentHour.hour;
}

function measurementRowDateHour(row: Record<string, unknown>): DateHour | null {
  if (typeof row.cdate !== 'string' || typeof row.ctime !== 'string') return null;
  const date = row.cdate.trim();
  const hour = Number(row.ctime.trim().match(/^(\d{1,2})(?::|\.)/)?.[1]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(hour) || hour < 0 || hour > 23)
    return null;
  return { date, hour };
}

async function listFactoryMainTypeLabelsForDashboard(
  factories: FactorySummaryDTO[],
): Promise<Map<string, string>> {
  const codes = [
    ...new Set(
      factories
        .map((factory) => factory.industryMainOrder)
        .filter((code): code is string => Boolean(code?.trim()) && code !== 'ไม่ระบุ'),
    ),
  ];
  if (codes.length === 0) return new Map();

  try {
    return await connectionRequestsRepository.listFactoryMainTypeLabels(codes);
  } catch (error) {
    logger.warn('[operator-factories] Failed to load factory main type labels', {
      reason: error instanceof Error ? error.message : 'Unknown error',
    });
    return new Map();
  }
}

async function loadLatestHourlyMeasurementData(
  stationId: string | null,
  readLatestHourly: (stationId: string) => ReturnType<typeof parameterValuesService.latestHourly>,
  parameterDisplayNames: string[],
  cutoff: DateHour | null,
  strictParameters = false,
  parameterStandards: OperatorFactoryParameterStandardDTO[] = [],
  cachedRows?: PublicMapHourlyRows,
): Promise<Pick<OperatorFactoryMeasurementPointDTO, 'data' | 'latestMeasurement'>> {
  const project = (
    rows: Record<string, unknown>[],
  ): Pick<OperatorFactoryMeasurementPointDTO, 'data' | 'latestMeasurement'> => {
    const completedRows =
      strictParameters && cutoff
        ? rows
            .filter((row) => {
              const source = measurementRowDateHour(row);
              return (
                source !== null &&
                (source.date < cutoff.date ||
                  (source.date === cutoff.date && source.hour <= cutoff.hour))
              );
            })
            .sort((left, right) =>
              `${right.cdate} ${right.ctime}`.localeCompare(
                `${left.cdate} ${left.ctime}`,
                undefined,
                { numeric: true },
              ),
            )
        : rows;
    const latestRow = completedRows[0];
    const latestHour = latestRow ? measurementRowDateHour(latestRow) : null;
    const selectedRows =
      strictParameters && latestHour
        ? completedRows.filter((row) => isMeasurementRowInHour(row, latestHour))
        : completedRows;
    const data = selectedRows.map((row) =>
      toDashboardMeasurementRow(row, parameterDisplayNames, strictParameters),
    );
    if (!strictParameters || !cutoff) return { data };
    const options = {
      // Latest hourly values use DIW criteria only; statistics retain the EIA fallback.
      parameterEvaluations: parameterStandards.map(({ parameter, standardCriteria }) => ({
        parameter,
        standardCriteria,
      })),
      allowedParameterLabels: parameterDisplayNames,
    };
    const values = evaluateHomeMeasurementRows(selectedRows, parameterDisplayNames, options);
    return {
      data,
      latestMeasurement: {
        date: latestRow ? String(latestRow.cdate) : null,
        time: latestRow ? String(latestRow.ctime) : null,
        freshness: !latestRow
          ? 'noData'
          : isMeasurementRowInHour(latestRow, cutoff)
            ? 'current'
            : 'stale',
        values,
      },
    };
  };
  if (!stationId || !isSafeStationId(stationId) || !cutoff) return project([]);
  if (cachedRows !== undefined) return project(cachedRows);

  try {
    const result = await readLatestHourly(stationId);
    return project(result.data);
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return project([]);
    logger.warn('[operator-factories] Failed to load latest hourly measurement values', {
      errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
    });
    return project([]);
  }
}

const dashboardBaseMeasurementColumns = new Set(['station_id', 'cdate', 'ctime']);
type AccessScope = string | null | undefined | PermissionScopeDetails;

function ensureMeasurementPointWorkflowActor(
  actor: MeasurementPointSubmissionActorContext | null,
): asserts actor is MeasurementPointSubmissionActorContext {
  if (!actor) {
    throw new ForbiddenError('Submission action requires an authenticated workflow actor');
  }
  if (actor.editScope === undefined || actor.editScope === null) {
    throw new ForbiddenError('Measurement point workflow submission requires edit permission');
  }
}

function ensureDirectConnectionActor(actor: DirectConnectionActorContext): void {
  if (actor.scope === undefined || actor.scope === null) {
    throw new ForbiddenError('Direct connection requires direct-connect permission');
  }
}

function getAccessScopeValue(scope: AccessScope): string | null | undefined {
  return scope && typeof scope === 'object' ? scope.scope : scope;
}

function normalizeLocationValue(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'all' ? trimmed : null;
}

function getScopeRegion(scope: AccessScope): string | null {
  if (!scope || typeof scope !== 'object') return null;
  const region = Reflect.get(scope as unknown as Record<string, unknown>, 'region');
  return typeof region === 'string' ? normalizeLocationValue(region) : null;
}

function resolveEffectiveRegionValues(
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): string[] {
  if (!scope || typeof scope !== 'object' || scope.scope !== 'IN_REGION') return [];
  return resolveAssignedRegions(getScopeRegion(scope), regionalAccess);
}

function toDashboardMeasurementRow(
  row: Record<string, unknown>,
  parameterDisplayNames: string[],
  strictParameters = false,
): Record<string, unknown> {
  if (strictParameters) {
    return {
      ...Object.fromEntries(
        parameterDisplayNames.map((label) => {
          const family = resolveMeasurementParameterFamily(row, label, parameterDisplayNames);
          return [
            label,
            family
              ? toDashboardMeasurementDisplayValue(
                  family.valueColumn ? row[family.valueColumn] : null,
                  family.statusColumn ? row[family.statusColumn] : null,
                )
              : null,
          ];
        }),
      ),
      ...Object.fromEntries(
        Object.entries(row).filter(([key]) => dashboardBaseMeasurementColumns.has(key)),
      ),
    };
  }
  const parametersByColumnPrefix = groupParametersByColumnPrefix(parameterDisplayNames);
  const result: Record<string, unknown> = Object.fromEntries(
    parameterDisplayNames.map((parameter) => [parameter, null]),
  );

  Object.entries(row).forEach(([key, value]) => {
    if (dashboardBaseMeasurementColumns.has(key)) {
      result[key] = value;
      return;
    }

    const valueColumnMatch = key.match(/^(.+)_value$/i);
    if (!valueColumnMatch) return;

    const columnPrefix = valueColumnMatch[1].toLowerCase();
    const displayName = findDashboardParameterDisplayName(
      parametersByColumnPrefix.get(columnPrefix) ?? [],
      row[`${columnPrefix}_units`],
      columnPrefix,
    );
    if (displayName) {
      result[displayName] = toDashboardMeasurementDisplayValue(
        value,
        row[`${columnPrefix}_status`],
      );
    }
  });

  return result;
}

function toDashboardMeasurementDisplayValue(value: unknown, status: unknown): unknown {
  const displayValue = measurementDisplayValue(value, status);
  if (typeof displayValue === 'number') return displayValue < 0 ? 'ERROR' : displayValue;
  if (typeof displayValue !== 'string' || displayValue.trim() === '') return displayValue;

  const numericValue = Number(displayValue.trim());
  return Number.isFinite(numericValue) && numericValue < 0 ? 'ERROR' : displayValue;
}

function groupParametersByColumnPrefix(parameters: string[]): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const parameter of parameters) {
    const prefix =
      parameter === canonicalFlowRateLabel ? 'flow' : toParameterColumnPrefix(parameter);
    grouped.set(prefix, [...(grouped.get(prefix) ?? []), parameter]);
  }
  return grouped;
}

function findDashboardParameterDisplayName(
  candidates: string[],
  sourceUnit: unknown,
  columnPrefix: string,
): string | null {
  if (candidates.length === 1) return candidates[0];

  const unit = typeof sourceUnit === 'string' ? normalizeParameterUnit(sourceUnit) : '';
  if (unit) {
    const unitMatch = candidates.find(
      (candidate) => normalizeParameterUnit(extractParameterUnit(candidate)) === unit,
    );
    if (unitMatch) return unitMatch;
  }

  if (candidates.length > 1) return null;
  return parameterUnitLabels[columnPrefix] ?? null;
}

function extractParameterUnit(parameter: string): string {
  const match = parameter.match(/\(([^)]+)\)/);
  return match?.[1] ?? '';
}

function normalizeParameterUnit(unit: string): string {
  return unit
    .normalize('NFKD')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, '');
}

function toParameterColumnPrefix(parameter: string): string {
  return parameter
    .split('(')[0]
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

function countMeasurementPointsBySystem(
  points: Array<{ systemType: ConnectionSystemType }>,
): OperatorFactoryDashboardRowDTO['monitoringPointCountBySystem'] {
  return [
    { systemType: 'CEMS', count: points.filter((point) => point.systemType === 'CEMS').length },
    { systemType: 'WPMS', count: points.filter((point) => point.systemType === 'WPMS').length },
  ];
}

function matchesOperatorFactoryDashboardQuery(
  factory: OperatorFactoryDashboardRowDTO,
  query: ListOperatorFactoriesQuery,
): boolean {
  if (factory.measurementPoints.length === 0) return false;
  if (
    query.systemType &&
    !factory.measurementPoints.some((point) => point.systemType === query.systemType)
  ) {
    return false;
  }
  if (query.favoriteOnly && !factory.isFavorite) return false;
  return true;
}

function matchesOperatorFactoryOverviewQuery(
  factory: OperatorFactoryOverviewRowDTO,
  query: ListOperatorFactoryOverviewQuery,
): boolean {
  if (
    query.systemType &&
    !factory.measurementPoints.some((point) => point.systemType === query.systemType)
  ) {
    return false;
  }
  if (query.favoriteOnly && !factory.isFavorite) return false;
  if (query.pomsMembershipStatus && factory.pomsMembershipStatus !== query.pomsMembershipStatus) {
    return false;
  }
  return true;
}

function summarizeOperatorFactoryOverview(
  factories: OperatorFactoryOverviewRowDTO[],
  latestNewConnectionRequestByFactory: ReadonlyMap<string, ConnectionRequestDTO>,
): OperatorFactoryOverviewResultDTO['meta']['summary'] {
  return factories.reduce<OperatorFactoryOverviewResultDTO['meta']['summary']>(
    (summary, factory) => {
      summary.all += 1;
      if (factory.pomsMembershipStatus === POMS_MEMBERSHIP_STATUS.IN_POMS) {
        summary.inPoms += 1;
      } else if (
        isConnectionRequestInProgress(latestNewConnectionRequestByFactory.get(factory.factoryId))
      ) {
        summary.connectionInProgress += 1;
      } else {
        summary.notConnected += 1;
      }
      return summary;
    },
    { all: 0, inPoms: 0, connectionInProgress: 0, notConnected: 0 },
  );
}

function isConnectionRequestInProgress(request: ConnectionRequestDTO | undefined): boolean {
  return (
    request !== undefined &&
    request.status !== CONNECTION_REQUEST_STATUS.CONNECTED &&
    request.status !== CONNECTION_REQUEST_STATUS.CANCELED &&
    request.status !== CONNECTION_REQUEST_STATUS.REJECTED
  );
}

function matchesPublicFactoryMapPointsQuery(
  factory: PublicFactoryMapPointDTO,
  query: ListPublicFactoryMapPointsQuery,
): boolean {
  if (factory.measurementPoints.length === 0) return false;
  if (
    query.systemType &&
    !factory.measurementPoints.some((point) => point.systemType === query.systemType)
  ) {
    return false;
  }
  return true;
}

async function loadConnectedMeasurementPointDetail(
  stationId: string,
  actorUserId: number,
  viewScope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<ConnectedMeasurementPointDetailDTO> {
  const result = await connectionRequestsService.listConnectedMeasurementPoints(
    { stationId },
    actorUserId,
    viewScope,
    regionalAccess,
  );
  const point = result.data[0];
  if (!point) throw new NotFoundError(`Connected measurement point ${stationId} not found`);
  return point;
}

async function loadConnectedMeasurementPointExportContext(
  stationId: string,
  actorUserId: number,
  exportScope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<{ factoryName: string; factoryRegistrationNumber: string }> {
  const { rows } = await connectionRequestsRepository.list(
    { stationId, status: CONNECTION_REQUEST_STATUS.CONNECTED },
    {
      actorUserId,
      scope: exportScope,
      regionalAccess,
      useAssignedFactoryAccess: true,
    },
  );
  const request = rows.find((row) =>
    row.measurementPoints.some((point) => stationMatchesMeasurementPoint(point, stationId)),
  );
  if (!request) throw new NotFoundError(`Connected measurement point ${stationId} not found`);

  const currentNames = await connectionRequestsRepository.findCurrentPomsFactoryNamesForRequests([
    request,
  ]);
  return {
    factoryName:
      currentNames.get(request.factoryId) ??
      currentNames.get(request.factoryRegistrationNo) ??
      request.factoryName,
    factoryRegistrationNumber: request.factoryRegistrationNo,
  };
}

function toConnectedMeasurementPointModalDetail(
  detail: ConnectedMeasurementPointDetailDTO,
  connectedPointId: number | null,
): ConnectedMeasurementPointModalDetailDTO {
  const isCems = detail.type === 'CEMS';
  const productionCapacity = isCems
    ? deriveCemsProductionCapacity(detail.point.details)
    : { value: null, unit: null };
  const baseDetail = {
    connectedPointId,
    pointCode: detail.point.pointCode ?? null,
    pointName: detail.point.pointName,
    pointType: detail.type,
    parameterDetails: detail.point.parameters,
    parameterInstrumentDetails: isCems ? deriveCemsParameterInstrumentDetails(detail.point) : [],
    primaryFuel: stringDetail(detail.point.details, 'primaryFuel'),
    secondaryFuel: stringDetail(detail.point.details, 'secondaryFuel'),
    productionStack: isCems
      ? firstStringDetail(detail.point.details, 'productionStack', 'productionUnitType')
      : null,
    combustionSystem: isCems ? deriveCemsCombustionSystem(detail.point.details) : null,
    productionCapacity: productionCapacity.value,
    productionCapacityUnit: productionCapacity.unit,
    cemsModel: isCems ? deriveCemsModel(detail.point) : null,
  };

  if (detail.type !== 'WPMS') return baseDetail;

  return {
    ...baseDetail,
    instruments: deriveWpmsInstrumentOptions(detail.point),
    measurementTimes: deriveWpmsMeasurementTimes(detail.point),
    wastewaterSource: stringDetail(detail.point.details, 'wastewaterSource'),
    receivingSource: stringDetail(detail.point.details, 'dischargeReceivingSource'),
    treatmentSystemType: joinedStringDetail(detail.point.details, 'treatmentSystem'),
    dischargePoint: buildWpmsDischargePoint(detail.point.details),
    averageDischarge: scalarDetail(detail.point.details, 'averageWastewaterDischarge'),
    minimumDischarge: scalarDetail(detail.point.details, 'minWastewaterDischarge'),
    maximumDischarge: scalarDetail(detail.point.details, 'maxWastewaterDischarge'),
  };
}

function stringDetail(details: MeasurementPointDTO['details'], key: string): string | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;

  const value = details[key];
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstStringDetail(
  details: MeasurementPointDTO['details'],
  ...keys: string[]
): string | null {
  for (const key of keys) {
    const value = stringDetail(details, key);
    if (value) return value;
  }
  return null;
}

function deriveCemsCombustionSystem(
  details: MeasurementPointDTO['details'],
): 'ระบบปิด' | 'ระบบเปิด' | null {
  const value = firstStringDetail(details, 'combustionSystem', 'combustionControlSystem');
  return value === 'ระบบปิด' || value === 'ระบบเปิด' ? value : null;
}

function deriveCemsProductionCapacity(details: MeasurementPointDTO['details']): {
  value: string | null;
  unit: string | null;
} {
  const unit = stringDetail(details, 'productionCapacityUnit');
  const explicitValue = scalarTextDetail(details, 'productionCapacityValue');
  if (explicitValue) return { value: explicitValue, unit };

  const combinedValue = scalarTextDetail(details, 'productionCapacity');
  if (!combinedValue || !unit || !combinedValue.endsWith(unit)) {
    return { value: combinedValue, unit };
  }

  const valueWithoutUnit = combinedValue.slice(0, -unit.length).trim();
  return { value: valueWithoutUnit || combinedValue, unit };
}

function deriveCemsModel(point: MeasurementPointDTO): string | null {
  const brands =
    point.measurementInstruments?.parameters
      .map((parameter) => parameter.brand?.trim())
      .filter((brand): brand is string => Boolean(brand)) ?? [];
  const uniqueBrands = [...new Set(brands)];
  return uniqueBrands.length > 0 ? uniqueBrands.join(', ') : null;
}

function deriveCemsParameterInstrumentDetails(
  point: MeasurementPointDTO,
): ConnectedMeasurementPointModalDetailDTO['parameterInstrumentDetails'] {
  const instrumentParameters = point.measurementInstruments?.parameters ?? [];

  return point.parameters.map((parameter) => {
    const normalizedParameter = normalizeParameterName(parameter);
    const brands = instrumentParameters
      .filter(
        (instrumentParameter) =>
          normalizeParameterName(instrumentParameter.parameter) === normalizedParameter,
      )
      .map((instrumentParameter) => instrumentParameter.brand?.trim())
      .filter((brand): brand is string => Boolean(brand));
    const uniqueBrands = [...new Set(brands)];

    return {
      parameter,
      cemsModel: uniqueBrands.length > 0 ? uniqueBrands.join(', ') : null,
    };
  });
}

function normalizeParameterName(parameter: string): string {
  return parameter.trim().toLowerCase();
}

function joinedStringDetail(details: MeasurementPointDTO['details'], key: string): string | null {
  const scalarValue = stringDetail(details, key);
  if (scalarValue) return scalarValue;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;

  const value = details[key];
  if (!Array.isArray(value)) return null;

  const normalizedValues = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
  return normalizedValues.length > 0 ? [...new Set(normalizedValues)].join(', ') : null;
}

function scalarDetail(
  details: MeasurementPointDTO['details'],
  key: string,
): number | string | null {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return null;

  const value = details[key];
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function scalarTextDetail(details: MeasurementPointDTO['details'], key: string): string | null {
  const value = scalarDetail(details, key);
  return value === null ? null : String(value);
}

function buildWpmsDischargePoint(details: MeasurementPointDTO['details']): string | null {
  const directValue = stringDetail(details, 'dischargePoint');
  if (directValue) return directValue;

  const latitude = scalarDetail(details, 'instrumentLatitude');
  const longitude = scalarDetail(details, 'instrumentLongitude');
  if (latitude === null || longitude === null) return null;

  return `${latitude}, ${longitude}`;
}

function deriveWpmsInstrumentOptions(point: MeasurementPointDTO): string[] {
  const parameterNames = point.parameters.map((parameter) => parameter.toLowerCase());
  const hasBod = parameterNames.some((parameter) => parameter.includes('bod'));
  const hasCod = parameterNames.some((parameter) => parameter.includes('cod'));

  if (hasBod && hasCod) return ['ค่าบีโอดี (BOD) และ ค่าซีโอดี (COD)'];
  if (hasBod) return ['ค่าบีโอดี (BOD)'];
  if (hasCod) return ['ค่าซีโอดี (COD)'];

  return [];
}

function deriveWpmsMeasurementTimes(point: MeasurementPointDTO): string[] {
  const measurementTimes = point.measurementInstruments?.parameters
    .map((parameter) => parameter.technique?.trim())
    .filter((value): value is string => Boolean(value));

  return [...new Set(measurementTimes ?? [])];
}

function toMeasurementDetailFactory(point: ConnectedMeasurementPointDetailDTO): {
  factoryId: string;
  factoryName: string;
  systemType: string;
} {
  return {
    factoryId: point.factory?.factoryId ?? '',
    factoryName: point.factory?.factoryName ?? '',
    systemType: point.type,
  };
}

async function toHomeParameterEvaluationOptions(
  stationId: string,
  point: ConnectedMeasurementPointDetailDTO,
): Promise<ParameterEvaluationOptions> {
  const visibility =
    await connectionRequestsRepository.getHomeMeasurementPointVisibility(stationId);
  if (
    !visibility ||
    !visibility.factoryVisible ||
    !visibility.pointVisible ||
    visibility.fullyExempt
  ) {
    throw new NotFoundError(`Connected measurement point ${stationId} not found`);
  }
  const visiblePoint = {
    ...point,
    point: {
      ...point.point,
      parameters: visibility.parameters,
      measurementInstruments: alignPointInstruments(
        visibility.measurementInstruments,
        visibility.parameters,
      ),
    },
  };
  const connectedAt = point.connectedAt ? new Date(point.connectedAt) : null;
  const expectedStartDate =
    connectedAt && Number.isFinite(connectedAt.getTime())
      ? toBangkokDateHour(connectedAt)?.date
      : undefined;
  return {
    ...toParameterEvaluationOptions(visiblePoint),
    allowedParameterLabels: visibility.parameters,
    ...(expectedStartDate ? { expectedStartDate } : {}),
  };
}

function toParameterEvaluationOptions(
  point: ConnectedMeasurementPointDetailDTO,
): ParameterEvaluationOptions {
  const instrumentParameters = point.point.measurementInstruments?.parameters ?? [];
  const instrumentsByParameter = new Map(
    instrumentParameters.map((parameter) => [parameterKey(parameter.parameter), parameter]),
  );
  const channelStatusesByParameter = buildChannelStatusesByParameter(point);
  const parameterNamesByKey = new Map<string, string>();

  for (const parameter of point.point.parameters) {
    parameterNamesByKey.set(parameterKey(parameter), parameter);
  }
  for (const parameter of instrumentParameters) {
    parameterNamesByKey.set(parameterKey(parameter.parameter), parameter.parameter);
  }
  for (const [key, channel] of channelStatusesByParameter) {
    parameterNamesByKey.set(key, channel.parameter);
  }

  return {
    parameterEvaluations: [...parameterNamesByKey.entries()].map(([key, parameter]) => ({
      parameter,
      standardCriteria: instrumentsByParameter.get(key)?.standardCriteria ?? null,
      eiaCriteria: instrumentsByParameter.get(key)?.eiaCriteria ?? null,
      channelStatus: channelStatusesByParameter.get(key)?.status ?? null,
    })),
  };
}

function buildChannelStatusesByParameter(
  point: ConnectedMeasurementPointDetailDTO,
): Map<string, { parameter: string; status: string | null }> {
  const statuses = new Map<string, { parameter: string; status: string | null }>();

  for (const config of point.deviceConfigs) {
    for (const channel of config.channels) {
      const parameter = approvedParameterLabel(channel.dataType, point.point.parameters);
      if (!parameter) continue;
      const key = parameterKey(parameter);
      const current = statuses.get(key);
      const nextStatus = channel.status ?? null;
      statuses.set(key, {
        parameter: current?.parameter ?? parameter,
        status: mergeChannelStatus(current?.status ?? null, nextStatus),
      });
    }
  }

  return statuses;
}

function mergeChannelStatus(current: string | null, next: string | null): string | null {
  if (current && !isNormalDeviceChannelStatus(current)) return current;
  if (next && !isNormalDeviceChannelStatus(next)) return next;
  return current ?? next;
}

function isNormalDeviceChannelStatus(value: string): boolean {
  return value.trim().toLowerCase() === 'normal';
}

async function loadRequest(id: number): Promise<ConnectionRequestDTO> {
  const request = await connectionRequestsRepository.findById(id);
  if (!request) throw new NotFoundError('Connection request not found');
  return request;
}

async function ensureCanApprove(
  request: ConnectionRequestDTO,
  actorUserId: number,
  approveScope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<void> {
  if (getAccessScopeValue(approveScope) === 'OWN_FACTORY') {
    if (
      await connectionRequestsRepository.canApproveRequest(request.id, {
        actorUserId,
        scope: approveScope,
        regionalAccess,
      })
    )
      return;
    throw new NotFoundError('Connection request not found');
  }
  if (
    requestMatchesPermissionScope(request, approveScope, regionalAccess) &&
    requestMatchesRegionalAccess(request, approveScope, regionalAccess)
  ) {
    return;
  }
  throw new NotFoundError('Connection request not found');
}

function requestMatchesPermissionScope(
  request: ConnectionRequestDTO,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): boolean {
  const scopeValue = getAccessScopeValue(scope);
  if (scopeValue === 'ALL') return true;
  if (scopeValue === 'FACTORY_TYPE_88') {
    return isFactoryType88(request.industryMainOrder);
  }
  if (!scope || typeof scope !== 'object') return false;

  const regionValues = resolveEffectiveRegionValues(scope, regionalAccess);
  const province = normalizeLocationValue(scope.province);
  if (scope.scope === 'IN_REGION' && regionValues.length > 0) {
    return (
      regionValues.includes(request.regionName ?? '') ||
      regionValues.includes(request.regionCode ?? '')
    );
  }
  if (scope.scope === 'IN_PROVINCE' && province) {
    return request.provinceName === province || request.provinceCode === province;
  }
  if (scope.scope === 'IN_ESTATE') {
    const estateCode = getScopeEstateCode(scope);
    return Boolean(estateCode && request.industrialEstateCode === estateCode);
  }
  return false;
}

function requestMatchesRegionalAccess(
  request: ConnectionRequestDTO,
  scope: AccessScope,
  regionalAccess: RegionalAccessDTO | null | undefined,
): boolean {
  if (
    ['ALL', 'FACTORY_TYPE_88', 'IN_REGION', 'IN_PROVINCE', 'IN_ESTATE'].includes(
      getAccessScopeValue(scope) ?? '',
    )
  )
    return true;
  const allowedRegions = new Set(normalizedRegionalValues(regionalAccess));
  if (allowedRegions.size === 0) return true;
  return Boolean(
    (request.regionName && allowedRegions.has(request.regionName)) ||
    (request.regionCode && allowedRegions.has(request.regionCode)),
  );
}

function normalizedRegionalValues(regionalAccess: RegionalAccessDTO | null | undefined): string[] {
  return (regionalAccess?.regions ?? []).map((value) => value.trim()).filter(Boolean);
}

function getScopeEstateCode(scope: PermissionScopeDetails): string | null {
  const estateCode = Reflect.get(scope as unknown as Record<string, unknown>, 'estateCode');
  if (typeof estateCode === 'string') return normalizeLocationValue(estateCode);

  const legacyEstateCode = Reflect.get(
    scope as unknown as Record<string, unknown>,
    'industrialEstateCode',
  );
  if (typeof legacyEstateCode === 'string') return normalizeLocationValue(legacyEstateCode);

  const estate = Reflect.get(scope as unknown as Record<string, unknown>, 'estate');
  if (typeof estate === 'string') return normalizeLocationValue(estate);

  const estateId = Reflect.get(scope as unknown as Record<string, unknown>, 'estateId');
  if (typeof estateId === 'string') return normalizeLocationValue(estateId);
  if (typeof estateId === 'number' && Number.isFinite(estateId)) return String(estateId);

  const legacyEstateId = Reflect.get(
    scope as unknown as Record<string, unknown>,
    'industrialEstateId',
  );
  if (typeof legacyEstateId === 'string') return normalizeLocationValue(legacyEstateId);
  if (typeof legacyEstateId === 'number' && Number.isFinite(legacyEstateId)) {
    return String(legacyEstateId);
  }
  return null;
}

async function ensureRequestEditAccess(
  id: number,
  actorUserId: number,
  scope: AccessScope,
  regionalAccess?: RegionalAccessDTO | null,
): Promise<void> {
  if (
    !(await connectionRequestsRepository.canEditRequest(id, { actorUserId, scope, regionalAccess }))
  ) {
    throw new ForbiddenError('You do not have permission to edit requests for this factory');
  }
}

function ensureStatus(
  request: ConnectionRequestDTO,
  allowedStatuses: ConnectionRequestStatus[],
): void {
  if (!allowedStatuses.includes(request.status)) {
    throw new BadRequestError('Invalid connection request status for this action', {
      currentStatus: request.status,
      allowedStatuses,
    });
  }
}

function ensureStationBelongsToRequest(request: ConnectionRequestDTO, stationId: string): void {
  const matched = request.measurementPoints.some(
    (point) => point.pointCode === stationId || point.pointName === stationId,
  );
  if (!matched) {
    throw new BadRequestError('Device config stationId must match a measurement point in request', {
      stationId,
      measurementPoints: request.measurementPoints.map((point) => ({
        pointCode: point.pointCode,
        pointName: point.pointName,
      })),
    });
  }
}

function ensureStatusScheduleParametersBelongToRequest(
  request: ConnectionRequestDTO,
  config: CreateDeviceConnectionConfigInput,
): void {
  const schedules = config.statusManagement?.schedules ?? [];
  if (schedules.length === 0) return;

  const monitoringPoint = findMonitoringPoint(request, config.stationId);
  const monitoringPointParameters = getDeviceConfigParameterOptions(monitoringPoint);
  const allowedParameters = new Set([
    ...monitoringPointParameters,
    ...config.channels
      .map((channel) => channel.dataType)
      .filter((label) => isDerivedParameterLabel(label, monitoringPointParameters)),
  ]);
  const invalidParameters = [
    ...new Set(
      schedules.flatMap((schedule) =>
        schedule.selectedParameters.filter(
          (parameter) => parameter !== 'ทั้งหมด' && !allowedParameters.has(parameter),
        ),
      ),
    ),
  ];

  if (invalidParameters.length > 0) {
    throw new BadRequestError(
      'Status schedule parameters must match the selected measurement point',
      {
        stationId: config.stationId,
        invalidParameters,
        allowedParameters: [...allowedParameters],
      },
    );
  }
}

function isDerivedParameterLabel(label: string, parameterOptions: string[]): boolean {
  const normalizedLabel = normalizeParameterName(label);
  const labelWithoutUnit = normalizeParameterName(label.replace(/\s*\([^)]*\)\s*$/, ''));

  return parameterOptions.some((option) => {
    const normalizedOption = normalizeParameterName(option);
    if (normalizedOption === normalizedLabel) return true;
    if (/\([^)]*\)\s*$/.test(option)) return false;
    return normalizedOption === labelWithoutUnit;
  });
}

function ensureConfigStationMatchesRoute(routeStationId: string, payloadStationId: string): void {
  if (routeStationId === payloadStationId) return;
  throw new BadRequestError('Device config stationId must match selected measurement point', {
    stationId: payloadStationId,
    selectedStationId: routeStationId,
  });
}

function addDays(value: Date, days: number): Date {
  const next = new Date(value);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function currentManagedStatus(point: CurrentFactoryMeasurementPointDTO) {
  if (!point.status) return {};
  return {
    status: point.status,
    visibility: point.visibility,
    connectionStatus: point.connectionStatus,
    effectiveVisibility: point.effectiveVisibility,
    effectiveConnectionStatus: point.effectiveConnectionStatus,
  };
}
