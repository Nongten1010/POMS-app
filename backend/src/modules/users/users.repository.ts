import type { Knex } from 'knex';
import { db } from '../../config/database';
import { loadInBatches } from '../../shared/utils/sql-batches';
import { ConflictError, NotFoundError } from '../../shared/errors/AppError';
import { parseRegionalAccessJson, serializeRegionalAccess } from '../auth/regional-access';
import type { PermissionMode } from '../auth/permissions';
import type {
  CreateLocalAccountInput,
  CreateManagedUserInput,
  ListManagedUsersQuery,
  ManagedUserDetailDTO,
  ManagedUserTableDTO,
  OfficerProfileInput,
  PermissionGrantDTO,
  PermissionOverrideInput,
  RoleSummaryDTO,
  UpdateManagedUserInput,
  UserPermissionOverrideDTO,
} from './users.types';

interface CreateLocalAccountRepositoryInput extends CreateLocalAccountInput {
  passwordHash: string;
}

interface UpdateManagedUserRepositoryInput extends Omit<UpdateManagedUserInput, 'password'> {
  passwordHash?: string;
}

interface ManagedUserJoinedRow {
  id: number | string;
  external_id: string;
  identity_provider: string;
  user_type: 'officer' | 'admin';
  username: string | null;
  email: string | null;
  phone: string | null;
  prename_th: string | null;
  first_name: string;
  last_name: string;
  is_active: boolean;
  permission_mode: PermissionMode;
  pos_no: string | null;
  pertype_id: string | null;
  pertype: string | null;
  position_type_id: string | null;
  position_type_th: string | null;
  line_id: string | null;
  line_name_th: string | null;
  level_id: string | null;
  level_name_th: string | null;
  mposition_id: string | null;
  mposition: string | null;
  organize_id: string | null;
  department_id: string | null;
  ministry_id: string | null;
  province_id: string | null;
  province_name_th: string | null;
  estate_code: string | null;
  per_status: string | null;
  per_status_name: string | null;
  relocation_type: string | null;
  relocation_name: string | null;
  regional_access_json: string | null;
  role_code: string | null;
  role_name_th: string | null;
  role_name_en: string | null;
  department_name_th: string | null;
  division_name_th: string | null;
  organize_name_th: string | null;
}

interface RoleRow {
  id: number;
  code: string;
  name_th: string;
  name_en: string;
}

interface PermissionRow {
  id: number;
  code: string;
  resource: string;
  action: string;
  description: string | null;
}

interface PermissionGrantRow {
  code: string;
  resource: string;
  action: string;
  description: string | null;
  scope:
    | 'ALL'
    | 'IN_REGION'
    | 'IN_PROVINCE'
    | 'IN_ESTATE'
    | 'OWN_FACTORY'
    | 'FACTORY_TYPE_88'
    | null;
  region_name: string | null;
  province_id: string | null;
  province_name_th: string | null;
  estate_code: string | null;
}

interface ProvinceRow {
  id: string;
  name_th: string;
  region: string | null;
}

interface IndustrialEstateRow {
  code: string;
  name_th: string | null;
}

interface UserPermissionOverrideRow extends PermissionGrantRow {
  effect: 'allow' | 'deny';
}

export const usersRepository = {
  async list(
    query: ListManagedUsersQuery,
  ): Promise<{ rows: ManagedUserTableDTO[]; total: number }> {
    const baseQuery = buildManagedUsersBaseQuery(query);
    const totalRow = await baseQuery
      .clone()
      .clearSelect()
      .clearOrder()
      .countDistinct<{ total: number | string }>('users.id as total')
      .first();
    const total = Number(totalRow?.total ?? 0);

    const idsQuery = baseQuery
      .clone()
      .clearSelect()
      .distinct('users.id')
      .orderBy('users.id', 'desc');

    if (query.page !== undefined && query.perPage !== undefined) {
      idsQuery.limit(query.perPage).offset((query.page - 1) * query.perPage);
    }

    const ids = await idsQuery;
    const userIds = ids.map((row: { id: number | string }) => Number(row.id));
    if (userIds.length === 0) return { rows: [], total };

    const rows = await loadInBatches(userIds, (batch) =>
      managedUsersWithJoins()
        .whereIn('users.id', batch)
        .orderBy('users.id', 'desc')
        .orderBy('roles.code', 'asc'),
    );

    return { rows: toTableDTOs(rows), total };
  },

  async findById(userId: number, trx?: Knex.Transaction): Promise<ManagedUserDetailDTO | null> {
    const rows = await managedUsersWithJoins(trx)
      .where('users.id', userId)
      .whereIn('users.user_type', ['officer', 'admin'])
      .whereNull('users.deleted_at')
      .orderBy('roles.code', 'asc');
    if (rows.length === 0) return null;
    return toDetailDTO(rows);
  },

  async findByExternalId(
    identityProvider: string,
    externalId: string,
    excludeUserId?: number,
  ): Promise<{ id: number } | undefined> {
    // Local usernames are reusable only after deletion; suspended accounts still own them.
    // External identities remain reserved even when their accounts are deleted.
    const query = db('users')
      .where({ identity_provider: identityProvider, external_id: externalId })
      .select('id')
      .first();
    if (identityProvider === 'local') query.whereNull('deleted_at');
    if (excludeUserId !== undefined) query.whereNot('id', excludeUserId);
    return query;
  },

  async findRolesByCodes(roleCodes: string[], trx?: Knex.Transaction): Promise<RoleRow[]> {
    return (trx ?? db)<RoleRow>('roles')
      .whereIn('code', roleCodes)
      .whereNull('deleted_at')
      .select('id', 'code', 'name_th', 'name_en');
  },

  async findPermissionsByCodes(
    permissionCodes: string[],
    trx?: Knex.Transaction,
  ): Promise<PermissionRow[]> {
    if (permissionCodes.length === 0) return [];
    return (trx ?? db)<PermissionRow>('permissions')
      .whereIn('code', permissionCodes)
      .select('id', 'code', 'resource', 'action', 'description');
  },

  async findProvinceByIdOrName(
    value: string,
    trx?: Knex.Transaction,
  ): Promise<ProvinceRow | undefined> {
    return (trx ?? db)<ProvinceRow>('provinces')
      .where('id', value)
      .orWhere('name_th', value)
      .select('id', 'name_th', 'region')
      .first();
  },

  async findIndustrialEstateByCodeOrName(
    value: string,
    trx?: Knex.Transaction,
  ): Promise<IndustrialEstateRow | undefined> {
    return (trx ?? db)<IndustrialEstateRow>('industrial_estates')
      .where('code', value)
      .orWhere('name_th', value)
      .select('code', 'name_th')
      .first();
  },

  async getRolePermissions(userId: number): Promise<PermissionGrantDTO[]> {
    const rows: PermissionGrantRow[] = await db('user_roles')
      .join('role_permissions', 'user_roles.role_id', 'role_permissions.role_id')
      .join('permissions', 'role_permissions.permission_id', 'permissions.id')
      .where('user_roles.user_id', userId)
      .select(
        'permissions.code as code',
        'permissions.resource as resource',
        'permissions.action as action',
        'permissions.description as description',
        'role_permissions.scope as scope',
        db.raw('CAST(NULL AS NVARCHAR(128)) as region_name'),
        db.raw('CAST(NULL AS VARCHAR(8)) as province_id'),
        db.raw('CAST(NULL AS NVARCHAR(64)) as province_name_th'),
        db.raw('CAST(NULL AS VARCHAR(16)) as estate_code'),
      );

    return rows.map(toPermissionGrantDTO);
  },

  async getRolePermissionsByRoleCodes(
    roleCodes: string[],
    trx?: Knex.Transaction,
  ): Promise<PermissionGrantDTO[]> {
    if (roleCodes.length === 0) return [];
    const executor = trx ?? db;
    const rows: PermissionGrantRow[] = await executor('roles')
      .join('role_permissions', 'roles.id', 'role_permissions.role_id')
      .join('permissions', 'role_permissions.permission_id', 'permissions.id')
      .whereIn('roles.code', roleCodes)
      .whereNull('roles.deleted_at')
      .select(
        'permissions.code as code',
        'permissions.resource as resource',
        'permissions.action as action',
        'permissions.description as description',
        'role_permissions.scope as scope',
        executor.raw('CAST(NULL AS NVARCHAR(128)) as region_name'),
        executor.raw('CAST(NULL AS VARCHAR(8)) as province_id'),
        executor.raw('CAST(NULL AS NVARCHAR(64)) as province_name_th'),
        executor.raw('CAST(NULL AS VARCHAR(16)) as estate_code'),
      );
    return rows.map(toPermissionGrantDTO);
  },

  async getUserPermissionOverrides(userId: number): Promise<UserPermissionOverrideDTO[]> {
    const rows: UserPermissionOverrideRow[] = await db('user_permissions')
      .join('permissions', 'user_permissions.permission_id', 'permissions.id')
      .leftJoin('provinces', 'provinces.id', 'user_permissions.province_id')
      .where('user_permissions.user_id', userId)
      .select(
        'permissions.code as code',
        'permissions.resource as resource',
        'permissions.action as action',
        'permissions.description as description',
        'user_permissions.scope as scope',
        'user_permissions.region_name as region_name',
        'user_permissions.province_id as province_id',
        'provinces.name_th as province_name_th',
        'user_permissions.estate_code as estate_code',
        'user_permissions.effect as effect',
      );

    return rows.map((row) => ({
      ...toPermissionGrantDTO(row),
      effect: row.effect,
    }));
  },

  async create(input: CreateManagedUserInput, actorUserId: number): Promise<ManagedUserDetailDTO> {
    const transaction = db.transaction(async (trx) => {
      const roleRows = await this.findRolesByCodes(input.roleCodes, trx);
      const externalId = input.externalId ?? input.username;
      const [{ id }] = await trx('users')
        .insert({
          external_id: externalId,
          identity_provider: 'local',
          user_type: input.userType,
          username: input.username,
          email: input.email ?? null,
          phone: input.phone ?? null,
          prename_th: input.prenameTh ?? null,
          first_name: input.firstName,
          last_name: input.lastName,
          is_active: input.isActive,
          created_by: actorUserId,
          updated_by: actorUserId,
        })
        .returning('id');
      const userId = Number(id);

      await upsertOfficerProfile(trx, userId, input.profile ?? {});
      await replaceUserRoles(trx, userId, roleRows, actorUserId);

      const created = await this.findById(userId, trx);
      if (!created) throw new Error('Created user could not be loaded');
      return created;
    });
    return transaction.catch(rethrowIdentityConflict);
  },

  async createLocalAccount(
    input: CreateLocalAccountRepositoryInput,
    actorUserId: number,
  ): Promise<ManagedUserDetailDTO> {
    const transaction = db.transaction(async (trx) => {
      const roleRows = await this.findRolesByCodes(input.roleCodes, trx);
      const [{ id }] = await trx('users')
        .insert({
          external_id: input.username,
          identity_provider: 'local',
          user_type: input.userType,
          username: input.username,
          email: null,
          phone: null,
          prename_th: null,
          first_name: input.fullName,
          last_name: '',
          password_hash: Buffer.from(input.passwordHash, 'utf8'),
          is_active: input.isActive,
          created_by: actorUserId,
          updated_by: actorUserId,
        })
        .returning('id');
      const userId = Number(id);

      await upsertOfficerProfile(trx, userId, input.profile ?? {});
      await replaceUserRoles(trx, userId, roleRows, actorUserId);

      if (input.permissionOverrides !== undefined || input.permissionMode === 'role_default') {
        await replaceUserPermissionOverridesInTransaction(
          trx,
          userId,
          input.permissionOverrides ?? [],
          actorUserId,
          input.permissionMode ?? 'custom',
        );
      }

      const created = await this.findById(userId, trx);
      if (!created) throw new Error('Created local account could not be loaded');
      return created;
    });
    return transaction.catch(rethrowIdentityConflict);
  },

  async update(
    userId: number,
    input: UpdateManagedUserRepositoryInput,
    actorUserId: number,
  ): Promise<ManagedUserDetailDTO> {
    const transaction = db.transaction(async (trx) => {
      const userPatch: Record<string, unknown> = {
        updated_at: trx.raw('SYSDATETIME()'),
        updated_by: actorUserId,
      };

      if (input.externalId !== undefined) userPatch.external_id = input.externalId;
      if (input.userType !== undefined) userPatch.user_type = input.userType;
      if (input.username !== undefined) userPatch.username = input.username;
      if (input.email !== undefined) userPatch.email = input.email;
      if (input.phone !== undefined) userPatch.phone = input.phone;
      if (input.passwordHash !== undefined) {
        userPatch.password_hash = Buffer.from(input.passwordHash, 'utf8');
      }
      if (input.prenameTh !== undefined) userPatch.prename_th = input.prenameTh;
      if (input.firstName !== undefined) userPatch.first_name = input.firstName;
      if (input.lastName !== undefined) userPatch.last_name = input.lastName;
      if (input.isActive !== undefined) userPatch.is_active = input.isActive;

      await trx('users').where({ id: userId }).whereNull('deleted_at').update(userPatch);

      if (input.profile !== undefined) {
        await upsertOfficerProfile(trx, userId, input.profile);
      }

      if (input.roleCodes !== undefined) {
        const roleRows = await this.findRolesByCodes(input.roleCodes, trx);
        await replaceUserRoles(trx, userId, roleRows, actorUserId);
      }

      if (input.permissionOverrides !== undefined || input.permissionMode === 'role_default') {
        await replaceUserPermissionOverridesInTransaction(
          trx,
          userId,
          input.permissionOverrides ?? [],
          actorUserId,
          input.permissionMode ?? 'custom',
        );
      }

      const updated = await this.findById(userId, trx);
      if (!updated) throw new Error('Updated user could not be loaded');
      return updated;
    });
    return transaction.catch(rethrowIdentityConflict);
  },

  async softDelete(userId: number, actorUserId: number): Promise<void> {
    await db('users')
      .where({ id: userId })
      .whereNull('deleted_at')
      .update({
        is_active: false,
        deleted_at: db.raw('SYSDATETIME()'),
        updated_at: db.raw('SYSDATETIME()'),
        updated_by: actorUserId,
      });
  },

  async replaceUserPermissionOverrides(
    userId: number,
    permissions: PermissionOverrideInput[],
    actorUserId: number,
    permissionMode: PermissionMode = 'custom',
  ): Promise<void> {
    await db.transaction(async (trx) => {
      await replaceUserPermissionOverridesInTransaction(
        trx,
        userId,
        permissions,
        actorUserId,
        permissionMode,
      );
    });
  },
};

function rethrowIdentityConflict(error: unknown): never {
  if (error && typeof error === 'object') {
    const candidate = error as {
      number?: unknown;
      message?: unknown;
      originalError?: {
        number?: unknown;
        message?: unknown;
        info?: { number?: unknown; message?: unknown };
      };
    };
    const number =
      candidate.number ?? candidate.originalError?.number ?? candidate.originalError?.info?.number;
    const message =
      candidate.originalError?.info?.message ??
      candidate.originalError?.message ??
      candidate.message;
    if (
      (number === 2601 || number === 2627) &&
      typeof message === 'string' &&
      /(?:index|constraint) 'uq_users_provider'/i.test(message)
    ) {
      // The transaction has already rolled back; never expose the SQL or key value.
      throw new ConflictError('External ID already exists');
    }
  }
  throw error;
}

function buildManagedUsersBaseQuery(query: ListManagedUsersQuery): Knex.QueryBuilder {
  const builder = db('users')
    .whereIn('users.user_type', ['officer', 'admin'])
    .whereNull('users.deleted_at');

  if (query.search) {
    const term = `%${query.search}%`;
    builder.andWhere((qb) => {
      qb.where('users.username', 'like', term)
        .orWhere('users.external_id', 'like', term)
        .orWhere('users.first_name', 'like', term)
        .orWhere('users.last_name', 'like', term)
        .orWhereRaw("CONCAT(users.first_name, ' ', users.last_name) LIKE ?", [term]);
    });
  }

  const roleCode = query.roleCode;
  if (roleCode) {
    builder.whereExists(function roleFilter() {
      this.select(db.raw('1'))
        .from('user_roles')
        .join('roles', 'roles.id', 'user_roles.role_id')
        .whereRaw('user_roles.user_id = users.id')
        .where('roles.code', roleCode)
        .whereNull('roles.deleted_at');
    });
  }
  if (query.status === 'active') builder.andWhere('users.is_active', true);
  if (query.status === 'suspended') builder.andWhere('users.is_active', false);

  return builder;
}

function managedUsersWithJoins(
  trx?: Knex.Transaction,
): Knex.QueryBuilder<ManagedUserJoinedRow, ManagedUserJoinedRow[]> {
  return (trx ?? db)('users')
    .leftJoin('officer_profiles', 'officer_profiles.user_id', 'users.id')
    .leftJoin('user_roles', 'user_roles.user_id', 'users.id')
    .leftJoin('roles', 'roles.id', 'user_roles.role_id')
    .leftJoin({ department_org: 'organizations' }, function joinDepartment() {
      this.on('officer_profiles.department_id', '=', 'department_org.external_id').andOnVal(
        'department_org.level',
        '=',
        'department',
      );
    })
    .leftJoin({ organize_org: 'organizations' }, function joinOrganize() {
      this.on('officer_profiles.organize_id', '=', 'organize_org.external_id').andOnVal(
        'organize_org.level',
        '=',
        'organize',
      );
    })
    .leftJoin('provinces', 'provinces.id', 'officer_profiles.province_id')
    .whereNull('users.deleted_at')
    .select(
      'users.id',
      'users.external_id',
      'users.identity_provider',
      'users.user_type',
      'users.username',
      'users.email',
      'users.phone',
      'users.prename_th',
      'users.first_name',
      'users.last_name',
      'users.is_active',
      'users.permission_mode',
      'officer_profiles.pos_no',
      'officer_profiles.pertype_id',
      'officer_profiles.pertype',
      'officer_profiles.position_type_id',
      'officer_profiles.position_type_th',
      'officer_profiles.line_id',
      'officer_profiles.line_name_th',
      'officer_profiles.level_id',
      'officer_profiles.level_name_th',
      'officer_profiles.mposition_id',
      'officer_profiles.mposition',
      'officer_profiles.organize_id',
      'officer_profiles.division_name_th',
      'officer_profiles.department_id',
      'officer_profiles.ministry_id',
      'officer_profiles.province_id',
      'provinces.name_th as province_name_th',
      'officer_profiles.per_status',
      'officer_profiles.per_status_name',
      'officer_profiles.relocation_type',
      'officer_profiles.relocation_name',
      'officer_profiles.regional_access_json',
      'roles.code as role_code',
      'roles.name_th as role_name_th',
      'roles.name_en as role_name_en',
      db.raw(
        'COALESCE(officer_profiles.department_name_th, department_org.name_th) as department_name_th',
      ),
      db.raw(
        'COALESCE(officer_profiles.organize_name_th, organize_org.name_th) as organize_name_th',
      ),
    );
}

function toTableDTOs(rows: ManagedUserJoinedRow[]): ManagedUserTableDTO[] {
  const byUser = new Map<number, ManagedUserJoinedRow[]>();
  for (const row of rows) {
    const id = Number(row.id);
    byUser.set(id, [...(byUser.get(id) ?? []), row]);
  }
  return Array.from(byUser.values()).map(toTableDTO);
}

function toTableDTO(rows: ManagedUserJoinedRow[]): ManagedUserTableDTO {
  const first = rows[0];
  if (!first) throw new Error('Managed user rows must not be empty');
  const roles = collectRoles(rows);
  const isActive = Boolean(first.is_active);
  return {
    id: Number(first.id),
    accountType: first.identity_provider === 'local' ? 'poms' : 'api',
    identityProvider: first.identity_provider,
    username: first.username ?? first.external_id,
    fullName: `${first.first_name} ${first.last_name}`.trim(),
    department:
      first.department_name_th ?? first.division_name_th ?? first.organize_name_th ?? null,
    lineNameTh: first.line_name_th ?? first.position_type_th ?? first.mposition ?? null,
    levelNameTh: first.level_name_th,
    roles: roles[0]?.code ?? first.user_type,
    roleCodes: roles.map((role) => role.code),
    permissionMode: first.permission_mode ?? 'role_default',
    isActive,
  };
}

function toDetailDTO(rows: ManagedUserJoinedRow[]): ManagedUserDetailDTO {
  const first = rows[0];
  if (!first) throw new Error('Managed user rows must not be empty');
  return {
    ...toTableDTO(rows),
    userType: first.user_type,
    externalId: first.external_id,
    identityProvider: first.identity_provider,
    prenameTh: first.prename_th,
    firstName: first.first_name,
    lastName: first.last_name,
    email: first.email,
    phone: first.phone,
    profile: {
      posNo: first.pos_no,
      pertypeId: first.pertype_id,
      pertype: first.pertype,
      positionTypeId: first.position_type_id,
      positionTypeTh: first.position_type_th,
      lineId: first.line_id,
      lineNameTh: first.line_name_th,
      levelId: first.level_id,
      levelNameTh: first.level_name_th,
      mpositionId: first.mposition_id,
      mposition: first.mposition,
      organizeId: first.organize_id,
      divisionNameTh: first.division_name_th,
      departmentId: first.department_id,
      departmentNameTh: first.department_name_th,
      ministryId: first.ministry_id,
      provinceId: first.province_id,
      provinceName: first.province_name_th,
      estateCode: first.estate_code,
      perStatus: first.per_status,
      perStatusName: first.per_status_name,
      relocationType: first.relocation_type,
      relocationName: first.relocation_name,
      regionalAccess: parseRegionalAccessJson(first.regional_access_json),
    },
  };
}

function collectRoles(rows: ManagedUserJoinedRow[]): RoleSummaryDTO[] {
  const roles = new Map<string, RoleSummaryDTO>();
  for (const row of rows) {
    if (!row.role_code || !row.role_name_th || !row.role_name_en) continue;
    roles.set(row.role_code, {
      code: row.role_code,
      nameTh: row.role_name_th,
      nameEn: row.role_name_en,
    });
  }
  return Array.from(roles.values());
}

function toPermissionGrantDTO(row: PermissionGrantRow): PermissionGrantDTO {
  return {
    code: row.code,
    resource: row.resource,
    action: row.action,
    description: row.description,
    scope: row.scope,
    region: row.region_name,
    provinceId: row.province_id,
    provinceName: row.province_name_th,
    estateCode: row.estate_code,
    estate: row.estate_code,
  };
}

async function upsertOfficerProfile(
  trx: Knex.Transaction,
  userId: number,
  profile: OfficerProfileInput,
): Promise<void> {
  const profilePatch = toOfficerProfileRow(profile);
  const existing = await trx('officer_profiles').where({ user_id: userId }).first('user_id');
  if (existing) {
    await trx('officer_profiles')
      .where({ user_id: userId })
      .update({
        ...profilePatch,
        synced_at: trx.raw('SYSDATETIME()'),
      });
    return;
  }

  await trx('officer_profiles').insert({
    user_id: userId,
    ...profilePatch,
    synced_at: trx.raw('SYSDATETIME()'),
  });
}

async function replaceUserRoles(
  trx: Knex.Transaction,
  userId: number,
  roleRows: RoleRow[],
  actorUserId: number,
): Promise<void> {
  await trx('user_roles').where({ user_id: userId }).del();
  if (roleRows.length === 0) return;
  await trx('user_roles').insert(
    roleRows.map((role) => ({
      user_id: userId,
      role_id: role.id,
      assigned_by: actorUserId,
    })),
  );
}

async function replaceUserPermissionOverridesInTransaction(
  trx: Knex.Transaction,
  userId: number,
  permissions: PermissionOverrideInput[],
  actorUserId: number,
  permissionMode: PermissionMode = 'custom',
): Promise<void> {
  const savedPermissions = permissionMode === 'role_default' ? [] : permissions;
  const permissionRows = await usersRepository.findPermissionsByCodes(
    savedPermissions.map((permission) => permission.code),
    trx,
  );
  const permissionByCode = new Map(
    permissionRows.map((permission) => [permission.code, permission]),
  );
  const newRows = savedPermissions.map((permission) => {
    const permissionRow = permissionByCode.get(permission.code);
    if (!permissionRow) throw new Error(`Permission not loaded: ${permission.code}`);
    return {
      user_id: userId,
      permission_id: permissionRow.id,
      effect: permission.effect,
      scope: permission.effect === 'allow' ? (permission.scope ?? null) : null,
      region_name:
        permission.effect === 'allow' ? normalizePermissionLocation(permission.region) : null,
      province_id:
        permission.effect === 'allow' ? normalizePermissionLocation(permission.province) : null,
      estate_code:
        permission.effect === 'allow'
          ? normalizePermissionLocation(permission.estateCode ?? permission.estate)
          : null,
      granted_by: actorUserId,
    };
  });
  // SQL Server's UPDLOCK serializes saves for the same account, so the recorded
  // "before" state belongs to this change even when another administrator saves.
  const beforeUser = await trx('users')
    .where({ id: userId })
    .whereNull('deleted_at')
    .forUpdate()
    .first('permission_mode');
  if (!beforeUser) throw new NotFoundError('User not found');
  const beforePermissions: PermissionAuditRow[] = await trx('user_permissions')
    .join('permissions', 'permissions.id', 'user_permissions.permission_id')
    .where('user_permissions.user_id', userId)
    .select(
      'permissions.code',
      'user_permissions.effect',
      'user_permissions.scope',
      'user_permissions.region_name',
      'user_permissions.province_id',
      'user_permissions.estate_code',
    );

  await trx('users')
    .where({ id: userId })
    .whereNull('deleted_at')
    .update({
      permission_mode: permissionMode,
      updated_at: trx.raw('SYSDATETIME()'),
      updated_by: actorUserId,
    });
  await trx('user_permissions').where({ user_id: userId }).del();

  if (newRows.length > 0) await trx('user_permissions').insert(newRows);
  await trx('audit_logs').insert({
    actor_user_id: actorUserId,
    action:
      permissionMode === 'role_default' ? 'user.permissions.reset' : 'user.permissions.replace',
    target_type: 'users',
    target_id: userId,
    metadata: JSON.stringify({
      before: {
        permissionMode: beforeUser.permission_mode ?? 'role_default',
        permissions: beforePermissions.map(toPermissionAuditDetails),
      },
      after: {
        permissionMode,
        permissions: newRows.map((row, index) =>
          toPermissionAuditDetails({
            ...row,
            code: savedPermissions[index].code,
          }),
        ),
      },
    }),
  });
}

type PermissionAuditRow = Pick<
  UserPermissionOverrideRow,
  'code' | 'effect' | 'scope' | 'region_name' | 'province_id' | 'estate_code'
>;

function toPermissionAuditDetails(row: PermissionAuditRow) {
  return {
    code: row.code,
    effect: row.effect,
    scope: row.scope,
    region: normalizePermissionLocation(row.region_name),
    provinceId: normalizePermissionLocation(row.province_id),
    estateCode: normalizePermissionLocation(row.estate_code),
  };
}

function toOfficerProfileRow(profile: OfficerProfileInput): Record<string, string | null> {
  type OfficerProfileStringKey = Exclude<
    keyof OfficerProfileInput,
    'regionalAccess' | 'provinceName'
  >;
  const mappings: Array<[OfficerProfileStringKey, string]> = [
    ['posNo', 'pos_no'],
    ['pertypeId', 'pertype_id'],
    ['pertype', 'pertype'],
    ['positionTypeId', 'position_type_id'],
    ['positionTypeTh', 'position_type_th'],
    ['lineId', 'line_id'],
    ['lineNameTh', 'line_name_th'],
    ['levelId', 'level_id'],
    ['levelNameTh', 'level_name_th'],
    ['mpositionId', 'mposition_id'],
    ['mposition', 'mposition'],
    ['organizeId', 'organize_id'],
    ['divisionNameTh', 'division_name_th'],
    ['departmentId', 'department_id'],
    ['departmentNameTh', 'department_name_th'],
    ['ministryId', 'ministry_id'],
    ['provinceId', 'province_id'],
    ['estateCode', 'estate_code'],
    ['perStatus', 'per_status'],
    ['perStatusName', 'per_status_name'],
    ['relocationType', 'relocation_type'],
    ['relocationName', 'relocation_name'],
  ];
  const row = Object.fromEntries(
    mappings
      .filter(([property]) => profile[property] !== undefined)
      .map(([property, column]) => [column, profile[property] ?? null]),
  );
  if (profile.regionalAccess !== undefined) {
    row.regional_access_json = serializeRegionalAccess(profile.regionalAccess);
  }
  return row;
}

function normalizePermissionLocation(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed && trimmed.toLowerCase() !== 'all' ? trimmed : null;
}
