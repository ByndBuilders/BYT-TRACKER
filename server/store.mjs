// bynd-tracker persistence.
//
// Two backends behind one interface:
//   Postgres  — used whenever DATABASE_URL is set (hosted, shared, survives restarts)
//   JSON file — used for local dev with no DATABASE_URL, same behaviour as before
//
// The app keeps its working set in memory (one small object per collection) and
// calls persist(db) after a mutation. On Postgres a persist writes only the
// collections that actually changed, inside one transaction, so a write is
// all-or-nothing and every client sees the same rows.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// [in-memory key, table name]
export const COLLECTIONS = [
  ['users', 'users'],
  ['teams', 'teams'],
  ['tasks', 'tasks'],
  ['projects', 'projects'],
  ['reports', 'reports'],
  ['tickets', 'tickets'],
  ['notifications', 'notifications'],
  ['activityFeed', 'activity_feed'],
];

export const SCHEMA_SQL = `
create table if not exists users (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists teams (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists tasks (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists projects (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists reports (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists tickets (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists notifications (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists activity_feed (
  id text primary key, ord integer not null default 0, data jsonb not null,
  updated_at timestamptz not null default now());
create table if not exists tokens (
  token text primary key, user_id text not null,
  created_at timestamptz not null default now());
create table if not exists meta (
  key text primary key, value jsonb not null);
insert into meta (key, value) values ('schema_version', '{"version":1}'::jsonb)
  on conflict (key) do nothing;
`;

const hashJson = (v) => crypto.createHash('sha1').update(JSON.stringify(v)).digest('hex');

// ─── Postgres ────────────────────────────────────────────────────────────────
class PgStore {
  constructor(pool) {
    this.kind = 'postgres';
    this.pool = pool;
    this.written = {};
    this.writtenTokens = null;
    this.chain = Promise.resolve();
  }

  async init() {
    await this.pool.query(SCHEMA_SQL);
  }

  async load() {
    const out = {};
    for (const [key, table] of COLLECTIONS) {
      const { rows } = await this.pool.query(`select data from ${table} order by ord asc, id asc`);
      out[key] = rows.map((r) => r.data);
      this.written[key] = hashJson(out[key]);
    }
    const { rows: tokenRows } = await this.pool.query('select token, user_id from tokens');
    out.tokens = Object.fromEntries(tokenRows.map((r) => [r.token, r.user_id]));
    this.writtenTokens = hashJson(out.tokens);
    return out;
  }

  persist(db) {
    const run = async () => {
      const client = await this.pool.connect();
      try {
        await client.query('begin');
        for (const [key, table] of COLLECTIONS) {
          const rows = Array.isArray(db[key]) ? db[key] : [];
          const h = hashJson(rows);
          if (this.written[key] === h) continue;
          const payload = rows
            .filter((r) => r && typeof r.id === 'string')
            .map((r, i) => ({ id: r.id, ord: i, data: r }));
          if (payload.length) {
            await client.query(
              `insert into ${table} (id, ord, data)
               select x.id, x.ord, x.data
                 from jsonb_to_recordset($1::jsonb) as x(id text, ord integer, data jsonb)
               on conflict (id) do update set ord = excluded.ord, data = excluded.data, updated_at = now()`,
              [JSON.stringify(payload)],
            );
          }
          await client.query(`delete from ${table} where not (id = any($1::text[]))`, [
            payload.map((r) => r.id),
          ]);
          this.written[key] = h;
        }

        const tokens = db.tokens || {};
        const th = hashJson(tokens);
        if (this.writtenTokens !== th) {
          const entries = Object.entries(tokens).map(([token, userId]) => ({ token, user_id: userId }));
          if (entries.length) {
            await client.query(
              `insert into tokens (token, user_id)
               select x.token, x.user_id
                 from jsonb_to_recordset($1::jsonb) as x(token text, user_id text)
               on conflict (token) do update set user_id = excluded.user_id`,
              [JSON.stringify(entries)],
            );
          }
          await client.query('delete from tokens where not (token = any($1::text[]))', [
            entries.map((e) => e.token),
          ]);
          this.writtenTokens = th;
        }
        await client.query('commit');
      } catch (err) {
        try { await client.query('rollback'); } catch {}
        throw err;
      } finally {
        client.release();
      }
    };

    // Serialise writes: one transaction at a time, in call order. A failed
    // write surfaces to its caller without poisoning the queue.
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => {});
    return next;
  }

  async health() {
    const { rows } = await this.pool.query('select 1 as ok');
    return rows[0]?.ok === 1;
  }

  async close() {
    await this.pool.end();
  }
}

// ─── JSON file (local dev only) ──────────────────────────────────────────────
class JsonStore {
  constructor(file) {
    this.kind = 'json-file';
    this.file = file;
    this.timer = null;
    this.pending = null;
    this.resolvePending = null;
  }

  async init() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
  }

  async load() {
    try {
      if (fs.existsSync(this.file)) return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (err) {
      console.error('[store] load failed, starting fresh:', err.message);
    }
    return {};
  }

  persist(db) {
    if (!this.pending) {
      this.pending = new Promise((resolve) => { this.resolvePending = resolve; });
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const done = this.pending;
      this.pending = null;
      try {
        fs.writeFileSync(this.file, JSON.stringify(db));
      } catch (err) {
        console.error('[store] persist failed:', err.message);
      }
      this.resolvePending?.();
      this.resolvePending = null;
      void done;
    }, 100);
    return this.pending;
  }

  async health() {
    return true;
  }

  async close() {}
}

// ─── Factory ─────────────────────────────────────────────────────────────────
export function createPgStore(pool) {
  return new PgStore(pool);
}

export function createJsonStore(file) {
  return new JsonStore(file);
}

export async function openStore({ jsonPath } = {}) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    const file = process.env.DB_PATH || jsonPath || path.join(process.cwd(), 'server', 'db.json');
    console.warn(`[store] DATABASE_URL not set — using JSON file at ${file} (local dev only)`);
    return createJsonStore(file);
  }
  const { default: pg } = await import('pg');
  const needsSsl = !/sslmode=/.test(url) && !/@(localhost|127\.0\.0\.1)/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  pool.on('error', (err) => console.error('[store] idle pg client error:', err.message));
  return createPgStore(pool);
}
