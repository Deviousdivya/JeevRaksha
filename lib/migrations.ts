/**
 * Versioned, forward-only schema migrations, applied in order inside one advisory-locked transaction on first use
 * (see db.ts). Versions 1-3 are the original baseline and live in db.ts; everything after is listed here.
 *
 * Rules for adding one: append a new entry with the next version number, make it idempotent (IF NOT EXISTS), never
 * edit an entry that has shipped. Big-table index builds belong in a manual `CREATE INDEX CONCURRENTLY` instead.
 */
export interface Migration {
  v: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    v: 4,
    name: "indexes_geo_columns_retention",
    sql: `
      -- Queryable copies of hot JSON fields, so lookups use indexes instead of scanning every row.
      ALTER TABLE orgs  ADD COLUMN IF NOT EXISTS kind text GENERATED ALWAYS AS (data->>'kind') STORED;
      ALTER TABLE orgs  ADD COLUMN IF NOT EXISTS lat double precision GENERATED ALWAYS AS ((data->>'lat')::double precision) STORED;
      ALTER TABLE orgs  ADD COLUMN IF NOT EXISTS lng double precision GENERATED ALWAYS AS ((data->>'lng')::double precision) STORED;
      ALTER TABLE cases ADD COLUMN IF NOT EXISTS lat double precision GENERATED ALWAYS AS ((data->>'lat')::double precision) STORED;
      ALTER TABLE cases ADD COLUMN IF NOT EXISTS lng double precision GENERATED ALWAYS AS ((data->>'lng')::double precision) STORED;

      CREATE INDEX IF NOT EXISTS orgs_kind_idx          ON orgs(kind);
      CREATE INDEX IF NOT EXISTS orgs_volunteer_geo_idx ON orgs(lat, lng) WHERE kind = 'volunteer';
      CREATE INDEX IF NOT EXISTS cases_open_idx         ON cases(created_at DESC) WHERE status <> 'closed';
      CREATE INDEX IF NOT EXISTS cases_geo_open_idx     ON cases(lat, lng) WHERE status <> 'closed';
      CREATE INDEX IF NOT EXISTS cases_org_open_idx     ON cases(org_id) WHERE status <> 'closed';
      CREATE INDEX IF NOT EXISTS cases_vet_open_idx     ON cases(vet_id) WHERE status <> 'closed' AND vet_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS cases_volunteer_idx    ON cases((data->'volunteer'->>'orgId')) WHERE data->'volunteer' IS NOT NULL;
      CREATE INDEX IF NOT EXISTS notifications_at_idx   ON notifications(at);
      CREATE INDEX IF NOT EXISTS notifications_case_idx ON notifications(case_id) WHERE case_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS rate_limits_reset_idx  ON rate_limits(reset_at);
      CREATE INDEX IF NOT EXISTS password_resets_exp_idx ON password_resets(expires_at);
    `,
  },
  {
    v: 5,
    name: "email_outbox",
    sql: `
      CREATE TABLE IF NOT EXISTS email_outbox (
        id bigserial PRIMARY KEY,
        to_addr text NOT NULL,
        subject text NOT NULL,
        body_text text NOT NULL,
        body_html text,
        attempts int NOT NULL DEFAULT 0,
        next_at bigint NOT NULL,
        sent_at bigint,
        failed boolean NOT NULL DEFAULT false,
        last_error text,
        created_at bigint NOT NULL
      );
      CREATE INDEX IF NOT EXISTS email_outbox_due_idx ON email_outbox(next_at) WHERE sent_at IS NULL AND NOT failed;
    `,
  },
];

export const SCHEMA_VERSION = Math.max(3, ...MIGRATIONS.map((m) => m.v));
