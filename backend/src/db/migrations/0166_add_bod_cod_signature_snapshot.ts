import type { Knex } from 'knex';

export const config = { transaction: true };

export async function up(knex: Knex): Promise<void> {
  // Keep title and name separate. Two 128-character names plus a space can exceed actor_name.
  // NULL denotes a legacy step. Do not backfill it with a later personnel profile.
  await knex.raw('ALTER TABLE bod_cod_approval_steps ADD signature_name NVARCHAR(257) NULL');
  await knex.raw('ALTER TABLE bod_cod_approval_steps ADD signature_prename NVARCHAR(64) NULL');
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw('ALTER TABLE bod_cod_approval_steps DROP COLUMN signature_prename');
  await knex.raw('ALTER TABLE bod_cod_approval_steps DROP COLUMN signature_name');
}
