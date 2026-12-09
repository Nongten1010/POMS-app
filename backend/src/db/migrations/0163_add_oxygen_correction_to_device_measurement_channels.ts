import type { Knex } from 'knex';

const TABLE = 'device_measurement_channels';
const COLUMN = 'oxygen_correction_7_percent';

export const config = { transaction: true };

export async function up(knex: Knex): Promise<void> {
  if (await knex.schema.hasColumn(TABLE, COLUMN)) return;

  await knex.schema.alterTable(TABLE, (table) => {
    table.boolean(COLUMN).notNullable().defaultTo(false);
  });
}

export async function down(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn(TABLE, COLUMN))) return;

  const enabledChannel = await knex(TABLE).where(COLUMN, true).first('id');
  if (enabledChannel) {
    throw new Error('Cannot remove oxygen correction while any channel has it enabled.');
  }

  await knex.schema.alterTable(TABLE, (table) => {
    table.dropColumn(COLUMN);
  });
}
