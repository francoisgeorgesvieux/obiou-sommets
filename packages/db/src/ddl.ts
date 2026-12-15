import { readFileSync } from 'node:fs'
import { parse } from 'yaml'

/** The part of a Directus schema snapshot (apps/cms/snapshots/schema.yaml) this module reads. */
export interface SnapshotField {
  collection: string
  field: string
  schema: {
    data_type: string
    is_nullable?: boolean
    is_primary_key?: boolean
    has_auto_increment?: boolean
  } | null
}

export interface Snapshot {
  fields: SnapshotField[]
}

/** The committed snapshot, from the repository root. */
export const SNAPSHOT_PATH = new URL('../../../apps/cms/snapshots/schema.yaml', import.meta.url)

/** The public views, run by the cms entrypoint after `schema apply` (apps/cms/db/views.sql). */
export const VIEWS_PATH = new URL('../../../apps/cms/db/views.sql', import.meta.url)

export function readSnapshot(path: URL = SNAPSHOT_PATH): Snapshot {
  return parse(readFileSync(path, 'utf8')) as Snapshot
}

export function readViews(path: URL = VIEWS_PATH): string {
  return readFileSync(path, 'utf8')
}

/** Directus writes geometry columns with their geometry type as data type (`POINT`, `LINESTRING`…). */
const GEOMETRIES = new Set(['POINT', 'LINESTRING', 'POLYGON', 'MULTIPOINT', 'MULTILINESTRING', 'MULTIPOLYGON', 'GEOMETRY'])

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`

function columnType(schema: NonNullable<SnapshotField['schema']>): string {
  if (GEOMETRIES.has(schema.data_type)) {
    const type = schema.data_type === 'GEOMETRY' ? 'Geometry' : schema.data_type
    return `public.geometry(${type}, 4326)`
  }
  if (schema.has_auto_increment) return 'serial'
  return schema.data_type
}

/**
 * The tables of the snapshot's own collections, as Directus creates them in Postgres: one column
 * per field that has a database column. No foreign keys, defaults or indexes: enough for the views
 * to compile and to be queried, which is what the contract test checks. Directus system tables
 * (`directus_*`) are left out: the views never read them.
 */
export function snapshotToDdl(snapshot: Snapshot): string {
  const tables = new Map<string, string[]>()
  for (const field of snapshot.fields) {
    if (!field.schema || field.collection.startsWith('directus_')) continue
    const columns = tables.get(field.collection) ?? []
    const constraints = [
      field.schema.is_primary_key ? 'primary key' : '',
      field.schema.is_nullable === false && !field.schema.is_primary_key ? 'not null' : '',
    ].filter(Boolean)
    columns.push([quote(field.field), columnType(field.schema), ...constraints].join(' '))
    tables.set(field.collection, columns)
  }
  return [...tables]
    .map(([table, columns]) => `create table public.${quote(table)} (\n  ${columns.join(',\n  ')}\n);`)
    .join('\n\n')
}
