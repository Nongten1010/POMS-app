import type { Knex } from 'knex';

export const config = { transaction: true };

async function setProvinceNullability(knex: Knex, nullability: 'NULL' | 'NOT NULL'): Promise<void> {
  await knex.schema.raw(`
    ALTER TABLE factories DROP CONSTRAINT fk_factory_province;
    DROP INDEX ix_factory_province ON factories;

    ALTER TABLE factories ALTER COLUMN province_id VARCHAR(8) ${nullability};

    ALTER TABLE factories WITH CHECK ADD CONSTRAINT fk_factory_province
      FOREIGN KEY (province_id) REFERENCES provinces(id);
    CREATE INDEX ix_factory_province ON factories(province_id) WHERE deleted_at IS NULL;

    EXEC sys.sp_refreshview N'factory_access_identities';
  `);
}

export async function up(knex: Knex): Promise<void> {
  await setProvinceNullability(knex, 'NULL');
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.raw(`
    IF EXISTS (SELECT 1 FROM factories WITH (TABLOCKX, HOLDLOCK) WHERE province_id IS NULL)
      THROW 50161, 'Cannot require a factory province while factories without a verified province exist.', 1;
  `);
  await setProvinceNullability(knex, 'NOT NULL');
}
