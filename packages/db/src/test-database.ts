import postgres from 'postgres'
import { readSnapshot, readViews, snapshotToDdl } from './ddl.ts'
import { seedSql } from './seed.ts'

/**
 * (Re)creates `name` on the server of `adminUrl` (any database the user may connect to, with the
 * right to create databases): PostGIS, the tables of the Directus snapshot, the public views, and
 * the synthetic content unless `seed` is false. Returns the URL of the new database.
 *
 * Throwaway databases only: an existing database of that name is dropped first.
 */
export async function createTestDatabase(adminUrl: string, name: string, { seed = true } = {}): Promise<string> {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`invalid database name: ${name}`)
  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} })
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`)
    await admin.unsafe(`create database ${name}`)
  }
  finally {
    await admin.end()
  }

  const url = new URL(adminUrl)
  url.pathname = `/${name}`
  const sql = postgres(url.toString(), { max: 1, onnotice: () => {} })
  try {
    await sql.unsafe('create extension if not exists postgis')
    await sql.unsafe(snapshotToDdl(readSnapshot()))
    // Same as the cms entrypoint: the views in one transaction, right after the schema.
    await sql.begin((tx) => tx.unsafe(readViews()))
    if (seed) await sql.unsafe(seedSql())
  }
  finally {
    await sql.end()
  }
  return url.toString()
}
