import type { Knex } from 'knex';

export const config = { transaction: true };

export async function up(knex: Knex): Promise<void> {
  // A legacy DECIMAL(12,3) cannot tell us how many zeros the operator entered.
  await knex.raw(
    'ALTER TABLE bod_cod_deviation_measurements ADD device_value_mg_l_text VARCHAR(32) NULL',
  );
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE bod_cod_deviation_measurements DROP COLUMN device_value_mg_l_text');
}
