#!/usr/bin/env node
'use strict';

/**
 * Obiou Sommets entrypoint, wrapping the stock Directus boot
 * (node_modules/../docker-entrypoint.cjs in the base image):
 *
 *   1. check the settings that fail silently, and make sure the PostGIS
 *      extension exists (geometry fields need it);
 *   2. `directus bootstrap` — install/migrate the database, create the first admin;
 *   3. apply the versioned schema snapshot, when one is committed, with the public views of the
 *      site (`site` schema, db/views.sql) dropped before and created again after: a view would
 *      block a column change;
 *   4. move language codes to `fr` / `en`, then let visitors download the generated exports
 *      (public read of the `exports` folder only);
 *   5. staging only: give Claude's test account its static API token (CLAUDE_API_TOKEN);
 *   6. hand off to pm2-runtime, exactly like the stock image.
 *
 * Any failing step exits non-zero so Railway keeps the previous deployment.
 */

const { spawnSync, spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { existsSync, readFileSync, realpathSync } = require('node:fs');

const node = process.execPath;
const cwd = '/directus';
const api = realpathSync(require.resolve('/directus/node_modules/@directus/api/package.json'));
const apiRequire = createRequire(api);

function run(label, args) {
  console.log(`[obiou] ${label}`);
  const result = spawnSync(node, args, { stdio: 'inherit', cwd });
  if (result.status !== 0) {
    console.error(`[obiou] ${label} failed (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
}

function fail(message) {
  console.error(`[obiou] ${message}`);
  process.exit(1);
}

/** Names of the variables that are unset or blank, with which of the two. Never logs a value. */
function missingVars(names) {
  return names
    .filter((name) => !process.env[name]?.trim())
    .map((name) => `${name} (${name in process.env ? 'empty' : 'not set'})`);
}

/**
 * Refuse to boot with settings that fail silently:
 * - no SECRET: Directus invents one per boot and every session dies on redeploy;
 * - fresh database without ADMIN_EMAIL/ADMIN_PASSWORD: bootstrap creates a default
 *   admin with a generated password written to the logs.
 */
async function checkDatabaseAndConfig() {
  const missingSecret = missingVars(['SECRET']);
  if (missingSecret.length) fail(`missing ${missingSecret.join(', ')}; refusing to start.`);
  if (process.env.DB_CLIENT !== 'pg') return;

  const { Client } = apiRequire('pg');
  const client = new Client({ connectionString: process.env.DB_CONNECTION_STRING });
  await client.connect();
  try {
    await client.query('create extension if not exists postgis');
    const { rows } = await client.query("select extversion from pg_extension where extname = 'postgis'");
    console.log(`[obiou] PostGIS ${rows[0]?.extversion ?? 'missing'}`);

    // Two queries: Postgres resolves table names at parse time, even inside a CASE branch.
    const table = await client.query("select to_regclass('public.directus_users') is not null as present");
    let fresh = !table.rows[0].present;
    if (!fresh) {
      const users = await client.query('select count(*) as n from directus_users');
      fresh = Number(users.rows[0].n) === 0;
    }
    const missingAdmin = missingVars(['ADMIN_EMAIL', 'ADMIN_PASSWORD']);
    if (fresh && missingAdmin.length) {
      fail(`fresh database, first admin cannot be created: missing ${missingAdmin.join(', ')}; refusing to start.`);
    }
  } finally {
    await client.end();
  }

  if (!process.env.LICENSE_KEY && !process.env.LICENSE_TOKEN) {
    console.warn('[obiou] WARNING: no Directus license key. Core tier ignores custom permission rules;');
    console.warn('[obiou]          the AI agent role must not be enabled until a license is active.');
  }
}

const CLAUDE_EMAIL = 'claude-tests@sommets.obiou.eu';

/**
 * Claude's own account on staging, so it can test through the API without signing in
 * (asked by the owner on 2026-11-27). Administrator, no password: only the static token
 * in CLAUDE_API_TOKEN opens it. Removing the variable and redeploying revokes it.
 * Never created in production, even if the variable is set there by mistake.
 */
async function syncClaudeAccount() {
  if (process.env.DB_CLIENT !== 'pg') return;
  const token = process.env.CLAUDE_API_TOKEN?.trim() ?? '';
  const production = process.env.RAILWAY_ENVIRONMENT_NAME === 'production';
  if (token && production) fail('CLAUDE_API_TOKEN is for staging only; remove it from production.');
  if (token && token.length < 32) fail('CLAUDE_API_TOKEN is too short (32 characters minimum).');

  const { Client } = apiRequire('pg');
  const client = new Client({ connectionString: process.env.DB_CONNECTION_STRING });
  await client.connect();
  try {
    if (!token) {
      const { rowCount } = await client.query(
        "update directus_users set token = null, status = 'suspended' where email = $1 and token is not null",
        [CLAUDE_EMAIL],
      );
      if (rowCount) console.log('[obiou] Claude test account: token revoked');
      return;
    }
    const role = await client.query(
      `select a.role from directus_access a join directus_policies p on p.id = a.policy
        where p.admin_access and a.role is not null order by a.role limit 1`,
    );
    if (!role.rows[0]) fail('no administrator role found for the Claude test account.');
    await client.query(
      `insert into directus_users (id, first_name, last_name, email, role, status, token, provider)
       values (gen_random_uuid(), 'Claude', 'tests staging', $1, $2, 'active', $3, 'default')
       on conflict (email) do update set role = excluded.role, status = 'active', token = excluded.token`,
      [CLAUDE_EMAIL, role.rows[0].role, token],
    );
    console.log('[obiou] Claude test account: token set');
  } finally {
    await client.end();
  }
}

async function withDatabase(work) {
  const { Client } = apiRequire('pg');
  const client = new Client({ connectionString: process.env.DB_CONNECTION_STRING });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** The public views read by the site (docs/05). Dropped before `schema apply`, created after it. */
const VIEWS = '/directus/obiou/views.sql';

async function dropViews() {
  if (process.env.DB_CLIENT !== 'pg') return;
  await withDatabase((client) => client.query('drop schema if exists site cascade'));
}

async function createViews() {
  if (process.env.DB_CLIENT !== 'pg' || !existsSync(VIEWS)) return;
  const sql = readFileSync(VIEWS, 'utf8');
  await withDatabase(async (client) => {
    await client.query('begin');
    try {
      await client.query(sql);
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw new Error(`public views: ${err.message}`);
    }
    const { rows } = await client.query("select count(*)::int as n from information_schema.views where table_schema = 'site'");
    console.log(`[obiou] public views: ${rows[0].n} in schema site`);
  });
}

/**
 * The site links downloads to Directus assets (/assets/<id>?download): the public policy may read
 * the files of the `exports` folder, and only those (never the private GPX folder). Added once,
 * never overwritten: a rule changed by hand in the admin stays as it is.
 */
const EXPORTS_RULE = { folder: { name: { _eq: 'exports' } } };

/**
 * Language codes are `fr` and `en` (docs/05): the publication hook and the site read those. The
 * first languages were created by hand as `fr-FR` and `en-US` (Directus's defaults). Moves every
 * translation row to the short code and removes the long one, in one transaction; does nothing
 * once done. Decided by the owner on 2026-12-01.
 */
const LANGUAGE_CODES = { 'fr-FR': 'fr', 'en-US': 'en' };

async function normalizeLanguages() {
  if (process.env.DB_CLIENT !== 'pg') return;
  await withDatabase(async (client) => {
    const { rows: longs } = await client.query('select code, name, direction from languages where code = any($1)', [Object.keys(LANGUAGE_CODES)]);
    if (!longs.length) return;
    const { rows: tables } = await client.query(
      "select table_name from information_schema.columns where table_schema = 'public' and column_name = 'languages_code' and table_name like '%\\_translations'",
    );
    await client.query('begin');
    try {
      for (const { code, name, direction } of longs) {
        const short = LANGUAGE_CODES[code];
        await client.query(
          'insert into languages (code, name, direction) values ($1, $2, $3) on conflict (code) do nothing',
          [short, short === 'fr' ? 'Français' : name, direction],
        );
        for (const { table_name: table } of tables) {
          const { rowCount } = await client.query(`update "${table}" set languages_code = $1 where languages_code = $2`, [short, code]);
          if (rowCount) console.log(`[obiou] languages: ${table} ${rowCount} row(s) ${code} -> ${short}`);
        }
        await client.query('delete from languages where code = $1', [code]);
      }
      await client.query('commit');
    } catch (err) {
      await client.query('rollback');
      throw new Error(`languages: ${err.message}`);
    }
    console.log(`[obiou] languages: ${longs.map((l) => l.code).join(', ')} replaced by their short code`);
  });
}

async function allowPublicExports() {
  if (process.env.DB_CLIENT !== 'pg') return;
  await withDatabase(async (client) => {
    const access = await client.query('select policy from directus_access where role is null and "user" is null limit 1');
    const policy = access.rows[0]?.policy;
    if (!policy) {
      console.warn('[obiou] WARNING: no public policy found; downloads of exports stay closed');
      return;
    }
    const existing = await client.query(
      "select id from directus_permissions where policy = $1 and collection = 'directus_files' and action = 'read'",
      [policy],
    );
    if (existing.rowCount) {
      console.log('[obiou] public read of files already set, left as it is');
      return;
    }
    await client.query(
      "insert into directus_permissions (collection, action, permissions, fields, policy) values ('directus_files', 'read', $1, '*', $2)",
      [JSON.stringify(EXPORTS_RULE), policy],
    );
    console.log('[obiou] public read of the exports folder enabled');
  });
}

async function main() {
  await checkDatabaseAndConfig();
  run('bootstrap', ['cli.js', 'bootstrap']);

  const snapshot = '/directus/snapshots/schema.yaml';
  await dropViews();
  if (existsSync(snapshot)) {
    run('schema apply', ['cli.js', 'schema', 'apply', '--yes', snapshot]);
  } else {
    console.log('[obiou] no schema snapshot committed yet, skipping schema apply');
  }
  await createViews();
  await normalizeLanguages();
  await allowPublicExports();
  await syncClaudeAccount();

  const pm2Runtime = apiRequire.resolve('pm2/bin/pm2-runtime');
  const pm2 = spawn(node, [pm2Runtime, 'start', 'ecosystem.config.cjs'], { stdio: 'inherit', cwd });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']) {
    process.on(signal, () => pm2.kill(signal));
  }
  pm2.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
  pm2.on('error', (err) => {
    console.error('[obiou] failed to start pm2-runtime:', err);
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('[obiou] startup failed:', err.message);
  process.exit(1);
});
