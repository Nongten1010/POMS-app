import { env } from '../../config/env';
import { eligibleFactoryStatusSync } from '../eligible-factories/eligible-factory-status-sync';
import { db } from '../../config/database';
import { logger } from '../../config/logger';
import { UnauthorizedError } from '../../shared/errors/AppError';
import { signAccessToken } from '../../shared/utils/jwt';
import { verifyPassword, bufferToHashString } from '../../shared/utils/password';
import { getIdentityProvider } from './identity-provider';
import { authRepository } from './auth.repository';
import { recordAuthDecision, type AuthDiagnosticReason } from './auth-login-diagnostics';
import { flattenPermissionScopes, groupAuthPermissions } from './permissions';
import type { PermissionDataScope, PermissionMode, PermissionScopeDetails } from './permissions';
import type { AuthenticatedUser } from '../../shared/types/express';
import { inferRegionalAccessFromText, parseRegionalAccessJson } from './regional-access';
import type { UserRow } from './auth.repository';
import type { RegionalAccessDTO } from './regional-access';
import type {
  AuthUserDTO,
  LoginRequest,
  LoginResponse,
  MeResponse,
  OfficerProfileDTO,
  OperatorProfileDTO,
  OwnedFactoryDTO,
  UserSummary,
} from './auth.types';

export const authService = {
  async login(payload: LoginRequest): Promise<LoginResponse> {
    if (payload.accountType === 'poms' || payload.provider === 'local') {
      return this.loginLocal(payload);
    }

    const localResponse = await this.tryLoginLocalFirst(payload);
    if (localResponse) return localResponse;

    const provider = getIdentityProvider();

    // 1. Authenticate กับ identity provider (mock หรือ external)
    if (payload.userType === 'officer') {
      if (!payload.departmentID) throw new UnauthorizedError('Invalid credentials');
      const profile = await provider.authenticateOfficer(
        payload.username,
        payload.password,
        payload.departmentID,
      );
      if (!profile) throw new UnauthorizedError('Invalid credentials');
      return await this.completeLoginAsOfficer(profile);
    }

    if (payload.userType === 'operator') {
      const profile = await provider.authenticateOperator(payload.username, payload.password);
      if (!profile) throw new UnauthorizedError('Invalid credentials');
      if (profile.juristics.length === 0) {
        if (env.ELIGIBLE_OPERATOR_ACCESS_ENABLED && profile.identity_provider === 'i_industry') {
          const user = await authRepository.findUserByProviderAndExternalId(
            'i_industry',
            profile.external_id,
          );
          if (user && user.is_active && !user.deleted_at) {
            await eligibleFactoryStatusSync.refreshForUser(user.id);
            if (await authRepository.hasEligibleFactoryAccess(user.id))
              return this.completeLoginAsOperator(profile);
          }
        }
        return await this.completeLoginAsCitizenFromOperatorProfile(profile);
      }
      return await this.completeLoginAsOperator(profile);
    }

    // citizen
    const citizenProfile = await provider.authenticateCitizen(payload.username, payload.password);
    if (citizenProfile) return await this.completeLoginAsCitizen(citizenProfile);

    const sharedProfile = await provider.authenticateOperator(payload.username, payload.password);
    if (!sharedProfile) throw new UnauthorizedError('Invalid credentials');
    return await this.completeLoginAsCitizenFromOperatorProfile(sharedProfile);
  },

  /**
   * Local login (สำหรับ admin หรือ mock — ใช้ password ใน DB)
   * ตอนนี้ใน mock เราใช้ identity provider เป็นทาง verify หลัก, fallback ไม่จำเป็น
   * Function นี้เก็บไว้สำหรับกรณีจะ verify password ใน DB ตรง ๆ (เช่น admin)
   */
  async verifyLocalPassword(userId: number, plaintext: string): Promise<boolean> {
    const user = await db('users').where({ id: userId }).first('password_hash');
    if (!user || !user.password_hash) return false;
    const hashString = bufferToHashString(user.password_hash);
    if (!hashString) return false;
    return verifyPassword(plaintext, hashString);
  },

  async tryLoginLocalFirst(payload: LoginRequest): Promise<LoginResponse | null> {
    const user = await authRepository.findUserByProviderAndExternalId('local', payload.username, {
      includeDeleted: true,
    });
    if (!user) {
      recordAuthDecision('local', 'local_identity_not_found', { userType: payload.userType });
      return null;
    }

    return completeLocalLoginWithDiagnostics(payload, user);
  },

  async loginLocal(payload: LoginRequest): Promise<LoginResponse> {
    const user = await authRepository.findUserByProviderAndExternalId('local', payload.username, {
      includeDeleted: true,
    });
    if (!user) {
      recordAuthDecision('local', 'local_identity_not_found', { userType: payload.userType });
      throw new UnauthorizedError('Invalid credentials');
    }
    return completeLocalLoginWithDiagnostics(payload, user);
  },

  async completeLoginAsOfficer(
    profile: Awaited<ReturnType<ReturnType<typeof getIdentityProvider>['authenticateOfficer']>>,
  ): Promise<LoginResponse> {
    if (!profile) throw new UnauthorizedError('Invalid credentials');
    const isApiOfficer =
      profile.identity_provider !== undefined && profile.identity_provider !== 'mock';
    const user = isApiOfficer
      ? await authRepository.upsertExternalOfficerUser(profile, getOfficerRoleCode(profile))
      : await authRepository.findUserByProviderAndExternalId('mock', profile.external_id);
    ensureLoginUserAvailable(user, 'officer');
    await authRepository.updateLastLogin(user.id);
    if (!isApiOfficer) {
      await authRepository.syncExternalOfficerProfile(user.id, profile);
    }

    const officerProfile = await authRepository.getOfficerProfile(user.id);
    const profileDto = officerProfile ? toOfficerDTO(officerProfile) : null;
    const {
      roles,
      scopes,
      permissionMode = 'role_default',
    } = await authRepository.getRolesAndPermissions(user.id);

    return buildLoginResponse({
      user: toUserSummary(user),
      profile: profileDto,
      roles,
      scopes,
      permissionMode,
    });
  },

  async completeLoginAsOperator(
    profile: Awaited<ReturnType<ReturnType<typeof getIdentityProvider>['authenticateOperator']>>,
  ): Promise<LoginResponse> {
    if (!profile) throw new UnauthorizedError('Invalid credentials');
    const isApiOperator =
      profile.identity_provider !== undefined && profile.identity_provider !== 'mock';
    const user = isApiOperator
      ? await authRepository.upsertExternalOperatorUser(profile, 'factory_operator')
      : await authRepository.findUserByProviderAndExternalId('mock', profile.external_id);
    ensureLoginUserAvailable(user, 'operator');
    await authRepository.updateLastLogin(user.id);
    if (!isApiOperator) {
      await authRepository.syncExternalOperatorProfile(user.id, profile);
    }

    const operatorProfile = await buildOperatorProfile(user.id);
    const {
      roles,
      scopes,
      permissionMode = 'role_default',
    } = await authRepository.getRolePermissions(user.id, 'factory_operator');

    return buildLoginResponse({
      user: toUserSummary(user),
      profile: operatorProfile,
      roles,
      scopes,
      permissionMode,
    });
  },

  async completeLoginAsCitizen(
    profile: Awaited<ReturnType<ReturnType<typeof getIdentityProvider>['authenticateCitizen']>>,
  ): Promise<LoginResponse> {
    if (!profile) throw new UnauthorizedError('Invalid credentials');
    const user = await authRepository.findUserByProviderAndExternalId('mock', profile.external_id);
    ensureLoginUserAvailable(user, 'citizen');
    await authRepository.updateLastLogin(user.id);
    const {
      roles,
      scopes,
      permissionMode = 'role_default',
    } = await authRepository.getRolesAndPermissions(user.id);
    return buildLoginResponse({
      user: toUserSummary(user),
      profile: null,
      roles,
      scopes,
      permissionMode,
    });
  },

  async completeLoginAsCitizenFromOperatorProfile(
    profile: Awaited<ReturnType<ReturnType<typeof getIdentityProvider>['authenticateOperator']>>,
  ): Promise<LoginResponse> {
    if (!profile) throw new UnauthorizedError('Invalid credentials');
    const isApiIdentity =
      profile.identity_provider !== undefined && profile.identity_provider !== 'mock';
    const user = isApiIdentity
      ? await authRepository.upsertExternalCitizenUser(profile)
      : await authRepository.findUserByProviderAndExternalId('mock', profile.external_id);
    ensureLoginUserAvailable(user, 'citizen');
    await authRepository.updateLastLogin(user.id);
    const {
      roles,
      scopes,
      permissionMode = 'role_default',
    } = await authRepository.getRolePermissions(user.id, 'public_user');

    return buildLoginResponse({
      user: { ...toUserSummary(user), userType: 'citizen' },
      profile: null,
      roles,
      scopes,
      permissionMode,
    });
  },

  async me(
    userId: number,
    session?: {
      userType: UserSummary['userType'];
      roles: string[];
      scopes: Record<string, string | null>;
      scopeDetails?: Record<string, PermissionScopeDetails>;
    },
  ): Promise<MeResponse> {
    const user = await authRepository.findUserById(userId);
    ensureLoginUserAvailable(user, 'citizen');
    return buildMeResponse(await resolveCurrentAuthorization(user, session));
  },

  async getAuthorizationContext(
    userId: number,
    session?: { userType: UserSummary['userType'] },
  ): Promise<AuthenticatedUser> {
    const user = await authRepository.findUserById(userId);
    ensureLoginUserAvailable(user, 'citizen');
    if (user.user_type === 'operator' && session?.userType !== 'citizen')
      await eligibleFactoryStatusSync.refreshForUser(user.id);
    const current = await resolveCurrentAuthorization(user, session, false);
    ensureSingleSystemRole(current.roles);
    const effectiveScopes = enrichRoleScopeDetails(
      current.scopes,
      current.profile,
      current.roles,
      current.permissionMode,
    );
    return {
      id: Number(user.id),
      userType: current.user.userType,
      roles: current.roles,
      scopes: flattenPermissionScopes(effectiveScopes),
      scopeDetails: normalizePermissionScopeDetails(effectiveScopes),
      regionalAccess: getRegionalAccessFromProfile(
        current.profile,
        current.roles,
        current.permissionMode,
      ),
    };
  },
};

export function getOfficerRoleCode(profile: {
  department_id: string;
  department_name_th?: string;
}): string {
  const departmentName = normalizeOrganizationName(profile.department_name_th);
  if (departmentName.includes('การนิคมอุตสาหกรรมแห่งประเทศไทย')) {
    return 'industrial_estate';
  }
  if (departmentName.includes('กรมโรงงานอุตสาหกรรม')) {
    return 'diw_central';
  }
  if (profile.department_id === '01000' || profile.department_id === '100') {
    return 'industrial_estate';
  }
  if (profile.department_id === '3010000' || profile.department_id === '2') return 'diw_central';
  return 'provincial_office';
}

function normalizeOrganizationName(value: string | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

function ensureLocalLoginTypeAllowed(
  storedUserType: 'citizen' | 'operator' | 'officer' | 'admin',
  requestedUserType: LoginRequest['userType'],
): void {
  const allowed =
    storedUserType === requestedUserType ||
    (requestedUserType === 'officer' && storedUserType === 'admin');
  if (!allowed) throw new UnauthorizedError('Invalid credentials');
}

function ensureLoginUserAvailable(
  user:
    | {
        id: number;
        is_active: boolean;
        deleted_at?: string | Date | null;
      }
    | undefined,
  userType: LoginRequest['userType'],
): asserts user is { id: number; is_active: boolean } {
  if (!user) {
    logger.warn(`[auth] ${userType} login rejected: external identity is not provisioned`, {
      userType,
    });
    throw new UnauthorizedError('Invalid credentials');
  }

  if (user.deleted_at) {
    logger.warn(`[auth] ${userType} login rejected: deleted account`, {
      userType,
      userId: user.id,
    });
    throw new UnauthorizedError('Invalid credentials');
  }

  if (!Boolean(user.is_active)) {
    logger.warn(`[auth] ${userType} login rejected: inactive account`, {
      userType,
      userId: user.id,
    });
    throw new UnauthorizedError('Invalid credentials');
  }
}

async function completeLocalLoginWithDiagnostics(
  payload: LoginRequest,
  user: UserRow,
): Promise<LoginResponse> {
  try {
    const response = await completeLocalLogin(payload, user);
    recordAuthDecision('local', 'local_authenticated', { userType: payload.userType });
    return response;
  } catch (error) {
    let reason: AuthDiagnosticReason = 'local_failed';
    if (error instanceof UnauthorizedError) {
      reason = user.deleted_at
        ? 'local_deleted'
        : !Boolean(user.is_active)
          ? 'local_inactive'
          : !user.password_hash
            ? 'local_password_missing'
            : 'local_credentials_rejected';
    }
    recordAuthDecision('local', reason, { userType: payload.userType });
    throw error;
  }
}

async function completeLocalLogin(payload: LoginRequest, user: UserRow): Promise<LoginResponse> {
  const hashString = bufferToHashString(user.password_hash);
  if (!hashString) throw new UnauthorizedError('Invalid credentials');

  const matches = await verifyPassword(payload.password, hashString);
  if (!matches) throw new UnauthorizedError('Invalid credentials');
  ensureLocalLoginTypeAllowed(user.user_type, payload.userType);
  ensureLoginUserAvailable(user, payload.userType);
  await authRepository.updateLastLogin(user.id);

  const profile = await buildProfileForUser(user);
  const {
    roles,
    scopes,
    permissionMode = 'role_default',
  } = await authRepository.getRolesAndPermissions(user.id);

  return buildLoginResponse({
    user: toUserSummary(user),
    profile,
    roles,
    scopes,
    permissionMode,
  });
}

async function resolveCurrentAuthorization(
  user: UserRow,
  session?: { userType: UserSummary['userType'] },
  includeOperatorProfile = true,
) {
  // Shared external identities may select the citizen persona. The signed hint only
  // selects that existing persona; permissions still come from current DB state.
  const isSharedExternalIdentity =
    user.identity_provider !== 'local' &&
    (user.user_type === 'operator' || user.user_type === 'citizen');
  const isCitizenPersona = isSharedExternalIdentity && session?.userType === 'citizen';
  const isOperatorPersona =
    isSharedExternalIdentity && user.user_type === 'operator' && session?.userType === 'operator';
  const effectiveUserType = isCitizenPersona ? 'citizen' : user.user_type;
  const permissionSet = isCitizenPersona
    ? await authRepository.getRolePermissions(user.id, 'public_user')
    : isOperatorPersona
      ? await authRepository.getRolePermissions(user.id, 'factory_operator')
      : await authRepository.getRolesAndPermissions(user.id);
  const profile =
    effectiveUserType === 'operator' && !includeOperatorProfile
      ? null
      : await buildProfileForUser(user, effectiveUserType);

  return {
    user: { ...toUserSummary(user), userType: effectiveUserType },
    profile,
    roles: permissionSet.roles,
    scopes: permissionSet.scopes,
    permissionMode: permissionSet.permissionMode ?? 'role_default',
  };
}

function toUserSummary(row: {
  id: number | string;
  external_id: string;
  identity_provider: string;
  user_type: 'citizen' | 'operator' | 'officer' | 'admin';
  username: string | null;
  prename_th: string | null;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
}): UserSummary {
  const isActive = Boolean(row.is_active);

  return {
    id: Number(row.id), // BIGINT จาก MSSQL driver มาเป็น string — cast เป็น number (precision-safe จนถึง 2^53)
    userType: row.user_type,
    externalId: row.external_id,
    identityProvider: row.identity_provider,
    username: row.username,
    prenameTh: row.prename_th,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    isActive,
    statusLabel: isActive ? 'ใช้งาน' : 'ระงับใช้งาน',
  };
}

function toOfficerDTO(
  row: NonNullable<Awaited<ReturnType<typeof authRepository.getOfficerProfile>>>,
): OfficerProfileDTO {
  return {
    posNo: row.pos_no,
    pertype: row.pertype,
    positionTypeTh: row.position_type_th,
    lineNameTh: row.line_name_th,
    levelNameTh: row.level_name_th,
    mposition: row.mposition ?? null,
    organizeId: row.organize_id,
    organizeNameTh: row.organize_name_th ?? null,
    divisionNameTh: row.division_name_th ?? null,
    departmentId: row.department_id,
    departmentNameTh: row.department_name_th,
    ministryId: row.ministry_id,
    provinceId: row.province_id,
    provinceName: row.province_name_th ?? null,
    estateCode: row.estate_code ?? null,
    perStatusName: row.per_status_name,
    regionalAccess:
      parseRegionalAccessJson(row.regional_access_json) ??
      inferRegionalAccessFromText(row.department_name_th, row.line_name_th),
  };
}

async function buildProfileForUser(
  user: Pick<UserRow, 'id' | 'user_type'>,
  effectiveUserType: UserSummary['userType'] = user.user_type,
): Promise<OfficerProfileDTO | OperatorProfileDTO | null> {
  if (effectiveUserType === 'officer' || effectiveUserType === 'admin') {
    const officerProfile = await authRepository.getOfficerProfile(user.id);
    return officerProfile ? toOfficerDTO(officerProfile) : null;
  }

  if (effectiveUserType === 'operator') {
    return buildOperatorProfile(user.id);
  }

  return null;
}

async function buildOperatorProfile(userId: number): Promise<OperatorProfileDTO> {
  await eligibleFactoryStatusSync.refreshForUser(userId);
  const opProfile = await authRepository.getOperatorProfile(userId);
  const factories = await authRepository.getOperatorFactories(userId);
  const juristicsMap = new Map<string, OperatorProfileDTO['juristics'][number]>();

  const additionalFactories: OwnedFactoryDTO[] = [];
  for (const factory of factories) {
    if (factory.juristic_id === null) {
      additionalFactories.push({ fid: factory.fid, provinceId: factory.province_id });
      continue;
    }
    const factoryDTO = {
      fid: factory.fid,
      code: factory.code,
      name: factory.name,
      provinceId: factory.province_id,
      systemId: factory.system_id,
      verifyStatus: factory.verify_status,
      authorizeStart: factory.authorize_start,
      authorizeEnd: factory.authorize_end,
    };
    const existing = juristicsMap.get(factory.juristic_id);

    if (existing) {
      juristicsMap.set(factory.juristic_id, {
        ...existing,
        factories: [...existing.factories, factoryDTO],
      });
      continue;
    }

    juristicsMap.set(factory.juristic_id, {
      juristicId: factory.juristic_id,
      nameTh: factory.juristic_name_th,
      nameEn: factory.juristic_name_en,
      factories: [factoryDTO],
    });
  }

  return {
    ...(additionalFactories.length ? { additionalFactories } : {}),
    userCode: opProfile?.user_code ?? null,
    regisDate: opProfile?.regis_date ?? null,
    juristics: Array.from(juristicsMap.values()),
  };
}

function buildLoginResponse(args: {
  user: UserSummary;
  profile: OfficerProfileDTO | OperatorProfileDTO | null;
  roles: string[];
  scopes: Record<string, string | null | PermissionScopeDetails>;
  permissionMode?: PermissionMode;
}): LoginResponse {
  ensureSingleSystemRole(args.roles);
  const permissionMode = args.permissionMode ?? 'role_default';
  const regionalAccess = getRegionalAccessFromProfile(args.profile, args.roles, permissionMode);
  const effectiveScopes = enrichRoleScopeDetails(
    args.scopes,
    args.profile,
    args.roles,
    permissionMode,
  );
  const accessToken = signAccessToken({
    sub: String(args.user.id),
    userType: args.user.userType,
    roles: args.roles,
    scopes: flattenPermissionScopes(effectiveScopes),
    scopeDetails: normalizePermissionScopeDetails(effectiveScopes),
    regionalAccess,
  });
  return {
    accessToken,
    user: toAuthUserDTO(args.user, args.profile, args.roles, permissionMode),
    permissions: groupAuthPermissions(effectiveScopes),
  };
}

function buildMeResponse(args: {
  user: UserSummary;
  profile: OfficerProfileDTO | OperatorProfileDTO | null;
  roles: string[];
  scopes: Record<string, string | null | PermissionScopeDetails>;
  permissionMode?: PermissionMode;
}): MeResponse {
  ensureSingleSystemRole(args.roles);
  const permissionMode = args.permissionMode ?? 'role_default';
  const effectiveScopes = enrichRoleScopeDetails(
    args.scopes,
    args.profile,
    args.roles,
    permissionMode,
  );
  return {
    user: toAuthUserDTO(args.user, args.profile, args.roles, permissionMode),
    permissions: groupAuthPermissions(effectiveScopes),
  };
}

function ensureSingleSystemRole(roles: readonly string[]): void {
  if (roles.length !== 1 || !roles[0]?.trim()) {
    throw new UnauthorizedError('Account must have exactly one system role');
  }
}

function toAuthUserDTO(
  user: UserSummary,
  profile: OfficerProfileDTO | OperatorProfileDTO | null,
  roles: string[],
  permissionMode: PermissionMode,
): AuthUserDTO {
  const officerProfile = isOfficerProfile(profile) ? profile : null;
  const operatorProfile = isOperatorProfile(profile) ? profile : null;
  const effectiveRegionalAccess = getRegionalAccessFromProfile(
    officerProfile,
    roles,
    permissionMode,
  );
  const fullName = [joinNamePrefix(user.prenameTh, user.firstName), user.lastName]
    .filter(Boolean)
    .join(' ');
  const ownedFactories = new Map<string, OwnedFactoryDTO>();
  if (operatorProfile) {
    const factories = [
      ...operatorProfile.juristics.flatMap((juristic) => juristic.factories),
      ...(operatorProfile.additionalFactories ?? []),
    ];
    for (const { fid, provinceId } of factories) {
      ownedFactories.set(fid, { fid, provinceId });
    }
  }

  return {
    accountType: user.identityProvider === 'local' ? 'poms' : 'api',
    userType: user.userType,
    permissionMode,
    username: user.externalId,
    fullName,
    name: {
      prenameTh: user.prenameTh,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName,
    },
    prenameTh: user.prenameTh,
    firstName: user.firstName,
    lastName: user.lastName,
    department: normalizeOptionalText(officerProfile?.departmentNameTh),
    lineNameTh: normalizeOptionalText(officerProfile?.lineNameTh),
    levelNameTh: normalizeOptionalText(officerProfile?.levelNameTh),
    mposition: normalizeOptionalText(officerProfile?.mposition),
    organize: normalizeOptionalText(officerProfile?.organizeNameTh),
    division: normalizeOptionalText(officerProfile?.divisionNameTh),
    provinceId: normalizeOptionalText(officerProfile?.provinceId),
    estateCode: normalizeOptionalText(officerProfile?.estateCode),
    roles: roles[0] ?? user.userType,
    roleCodes: [...roles],
    isActive: user.isActive,
    officerProfile: officerProfile
      ? {
          lineNameTh: normalizeOptionalText(officerProfile.lineNameTh),
          levelNameTh: normalizeOptionalText(officerProfile.levelNameTh),
          mposition: normalizeOptionalText(officerProfile.mposition),
          organize: {
            id: normalizeOptionalText(officerProfile.organizeId),
            name: normalizeOptionalText(officerProfile.organizeNameTh),
          },
          division: normalizeOptionalText(officerProfile.divisionNameTh),
          department: {
            id: normalizeOptionalText(officerProfile.departmentId),
            name: normalizeOptionalText(officerProfile.departmentNameTh),
          },
        }
      : null,
    ...(effectiveRegionalAccess ? { regionalAccess: effectiveRegionalAccess } : {}),
    ...(operatorProfile
      ? {
          ownedFactoryIds: [...ownedFactories.keys()],
          ownedFactories: [...ownedFactories.values()],
        }
      : {}),
  };
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  const normalized = value?.trim();
  return normalized ? normalized : null;
}

function getRegionalAccessFromProfile(
  profile: OfficerProfileDTO | OperatorProfileDTO | null,
  roles: readonly string[],
  permissionMode: PermissionMode = 'role_default',
): RegionalAccessDTO | null {
  if (permissionMode === 'custom') return null;
  if (!isOfficerProfile(profile)) return null;
  if (roles.includes('monitoring_kpm') || roles.includes('kpm_director')) {
    return { regions: ['ภาคกลาง'] };
  }
  return profile.regionalAccess ?? null;
}

function normalizePermissionScopeDetails(
  scopes: Record<string, string | null | PermissionScopeDetails>,
): Record<string, PermissionScopeDetails> {
  return Object.fromEntries(
    Object.entries(scopes).map(([code, details]) => [
      code,
      typeof details === 'object' && details !== null
        ? details
        : { scope: details as PermissionScopeDetails['scope'] },
    ]),
  );
}

function enrichRoleScopeDetails(
  scopes: Record<string, string | null | PermissionScopeDetails>,
  profile: OfficerProfileDTO | OperatorProfileDTO | null,
  roles: readonly string[],
  permissionMode: PermissionMode = 'role_default',
): Record<string, string | null | PermissionScopeDetails> {
  if (permissionMode === 'custom') return scopes;
  if (!isOfficerProfile(profile)) return scopes;

  const effectiveRegionalAccess = getRegionalAccessFromProfile(profile, roles);
  const region =
    effectiveRegionalAccess?.regions.length === 1 ? effectiveRegionalAccess.regions[0] : null;
  const province = normalizeOptionalText(profile.provinceName);
  const estateCode = normalizeOptionalText(profile.estateCode);

  return Object.fromEntries(
    Object.entries(scopes).map(([code, value]) => {
      const details =
        typeof value === 'object' && value !== null
          ? value
          : { scope: value as PermissionDataScope };

      if (details.scope === 'IN_REGION' && (details.region ?? null) === null && region) {
        return [code, { ...details, region, province: details.province ?? null }];
      }
      if (details.scope === 'IN_PROVINCE') {
        const requestedProvince = normalizeOptionalText(details.province);
        const effectiveProvince = requestedProvince ?? province;
        return [
          code,
          { ...details, region: details.region ?? null, province: effectiveProvince ?? null },
        ];
      }
      if (details.scope === 'IN_ESTATE') {
        const requestedEstate = normalizeOptionalText(details.estateCode ?? details.estate);
        const effectiveEstate = requestedEstate ?? estateCode;
        return [
          code,
          {
            ...details,
            region: details.region ?? null,
            province: details.province ?? null,
            estateCode: effectiveEstate ?? null,
            estate: effectiveEstate ?? null,
          },
        ];
      }
      return [code, details];
    }),
  );
}

function joinNamePrefix(prenameTh: string | null, firstName: string): string {
  return `${prenameTh ?? ''}${firstName}`;
}

function isOfficerProfile(
  profile: OfficerProfileDTO | OperatorProfileDTO | null,
): profile is OfficerProfileDTO {
  return profile !== null && 'departmentId' in profile;
}

function isOperatorProfile(
  profile: OfficerProfileDTO | OperatorProfileDTO | null,
): profile is OperatorProfileDTO {
  return profile !== null && 'juristics' in profile;
}
