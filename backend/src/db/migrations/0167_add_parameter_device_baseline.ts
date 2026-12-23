import type { Knex } from 'knex';

const table = 'device_connection_configs';
const column = 'add_parameter_base_json';

export async function up(knex: Knex): Promise<void> {
  if (await knex.schema.hasColumn(table, column)) return;
  await knex.schema.alterTable(table, (builder) => {
    // Only references to the live point, device and active channels before the first save.
    builder.specificType(column, 'NVARCHAR(MAX) NULL');
  });
}

export async function down(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn(table, column))) return;
  if (await knex(table).whereNotNull(column).whereNull('deleted_at').first('id')) {
    throw new Error('Cannot remove active ADD_PARAMETER device history');
  }
  await knex.schema.alterTable(table, (builder) => builder.dropColumn(column));
}
