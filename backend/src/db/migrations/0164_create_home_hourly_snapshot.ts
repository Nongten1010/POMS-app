import type { Knex } from 'knex';

export const config = { transaction: true };

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('home_hourly_snapshots', (table) => {
    table.bigInteger('connected_point_id').notNullable().primary();
    table.string('station_id', 255).notNullable();
    table.string('point_generation', 33).notNullable();
    table.string('cutoff', 19).notNullable();
    table.specificType('rows_json', 'NVARCHAR(MAX) NOT NULL');
    table.specificType('refreshed_at', 'DATETIME2 NOT NULL');
  });

  await knex.schema.createTable('home_hourly_snapshot_state', (table) => {
    table.integer('id').notNullable().primary();
    table.bigInteger('scan_after_id').notNullable().defaultTo(0);
    table.boolean('sweep_had_errors').notNullable().defaultTo(false);
    table.string('lease_token', 36).nullable();
    table.specificType('lease_expires_at', 'DATETIME2 NULL');
    table.specificType('ready_at', 'DATETIME2 NULL');
  });

  await knex('home_hourly_snapshot_state').insert({ id: 1 });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('home_hourly_snapshot_state');
  await knex.schema.dropTableIfExists('home_hourly_snapshots');
}
