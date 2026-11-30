#!/usr/bin/env node
'use strict';

/**
 * Obiou Sommets entrypoint, wrapping the stock Directus boot
 * (node_modules/../docker-entrypoint.cjs in the base image):
 *
 *   1. check the settings that fail silently, and make sure the PostGIS
 *      extension exists (geometry fields need it);
 *   2. `directus bootstrap` — install/migrate the database, create the first admin;
 *   3. apply the versioned schema snapshot, when one is committed;
 *   4. staging only: give Claude's test account its static API token (CLAUDE_API_TOKEN);
 *   5. hand off to pm2-runtime, exactly like the stock image.
 *
 * Any failing step exits non-zero so Railway keeps the previous deployment.
 */

const { spawnSync, spawn } = require('node:child_process');
const { createRequire } = require('node:module');
const { existsSync, realpathSync } = require('node:fs');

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

async function main() {
  await checkDatabaseAndConfig();
  run('bootstrap', ['cli.js', 'bootstrap']);

  const snapshot = '/directus/snapshots/schema.yaml';
  if (existsSync(snapshot)) {
    run('schema apply', ['cli.js', 'schema', 'apply', '--yes', snapshot]);
  } else {
    console.log('[obiou] no schema snapshot committed yet, skipping schema apply');
  }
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
