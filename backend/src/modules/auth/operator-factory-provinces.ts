import type { Knex } from 'knex';
import { factoryProfileReadTable } from '../factory-profiles/factory-profile-mode';

interface EligibleFactoryProvinceRow {
  factory_registration_no_new: string;
  source_factory_id: string | null;
  province_name: string | null;
}

const FACTORY_ID_BATCH_SIZE = 500;

export async function resolveEligibleFactoryProvinceIds(
  executor: Knex,
  fids: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(fids)];
  const provinceNamesByFid = new Map<string, string>();

  for (let offset = 0; offset < ids.length; offset += FACTORY_ID_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + FACTORY_ID_BATCH_SIZE);
    const rows = await executor<EligibleFactoryProvinceRow>(
      factoryProfileReadTable('eligible_factories'),
    )
      .whereNull('deleted_at')
      .where((query) => {
        query.whereIn('factory_registration_no_new', batch).orWhereIn('source_factory_id', batch);
      })
      .select('factory_registration_no_new', 'source_factory_id', 'province_name');

    const byRegistration = indexUniqueRows(rows, (row) => row.factory_registration_no_new?.trim());
    const bySourceId = indexUniqueRows(rows, (row) => row.source_factory_id?.trim());
    for (const fid of batch) {
      // An exact registration takes precedence even if its province is unavailable.
      const match = byRegistration.has(fid) ? byRegistration.get(fid) : bySourceId.get(fid);
      const name = normalizeProvinceName(match?.province_name);
      if (name) provinceNamesByFid.set(fid, name);
    }
  }

  const result = new Map<string, string>();
  if (provinceNamesByFid.size === 0) return result;

  const provinces = await executor<{ id: string; name_th: string }>('provinces').select(
    'id',
    'name_th',
  );
  const byName = indexUniqueRows(provinces, (row) => normalizeProvinceName(row.name_th));
  for (const [fid, name] of provinceNamesByFid) {
    const province = byName.get(name);
    if (province) result.set(fid, province.id);
  }
  return result;
}

function indexUniqueRows<T>(
  rows: T[],
  keyOf: (row: T) => string | undefined,
): Map<string, T | null> {
  const index = new Map<string, T | null>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key) index.set(key, index.has(key) ? null : row);
  }
  return index;
}

function normalizeProvinceName(value: string | null | undefined): string | undefined {
  return value
    ?.normalize('NFC')
    .trim()
    .replace(/^(?:จังหวัด|จ\.)\s*/u, '');
}
