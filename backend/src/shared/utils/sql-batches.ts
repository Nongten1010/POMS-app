// A row can contribute up to three identifiers to a SQL Server statement.
const SQL_BATCH_SIZE = 500;

export function* sqlBatches<T>(items: readonly T[]): Generator<T[]> {
  for (let offset = 0; offset < items.length; offset += SQL_BATCH_SIZE) {
    yield items.slice(offset, offset + SQL_BATCH_SIZE);
  }
}

/** Run separate statements sequentially. Multiple IN clauses in one statement share its limit. */
export async function loadInBatches<T, R>(
  items: readonly T[],
  load: (batch: T[]) => PromiseLike<R[]>,
): Promise<R[]> {
  const rows: R[] = [];
  for (const batch of sqlBatches(items)) {
    for (const row of await load(batch)) rows.push(row);
  }
  return rows;
}
