import { describe, expect, it } from 'vitest'
import { readSnapshot, readViews, snapshotToDdl } from '../src/index.ts'

describe('snapshotToDdl', () => {
  it('creates one table per collection with a column per database field', () => {
    const ddl = snapshotToDdl({
      fields: [
        { collection: 'regions', field: 'id', schema: { data_type: 'integer', is_primary_key: true, has_auto_increment: true, is_nullable: false } },
        { collection: 'regions', field: 'emprise', schema: { data_type: 'POLYGON' } },
        { collection: 'regions', field: 'traductions', schema: null },
        { collection: 'sommets', field: 'statut', schema: { data_type: 'character varying', is_nullable: false } },
        { collection: 'sommets', field: 'forme', schema: { data_type: 'GEOMETRY' } },
        { collection: 'languages', field: 'code', schema: { data_type: 'character varying', is_primary_key: true, is_nullable: false } },
        { collection: 'directus_files', field: 'credit', schema: { data_type: 'character varying' } },
      ],
    })
    expect(ddl).toBe([
      'create table public."regions" (\n  "id" serial primary key,\n  "emprise" public.geometry(POLYGON, 4326)\n);',
      'create table public."sommets" (\n  "statut" character varying not null,\n  "forme" public.geometry(Geometry, 4326)\n);',
      'create table public."languages" (\n  "code" character varying primary key\n);',
    ].join('\n\n'))
  })

  it('reads the committed snapshot and views', () => {
    const ddl = snapshotToDdl(readSnapshot())
    expect(ddl).toContain('create table public."itineraires"')
    expect(ddl).toContain('"trace_simplifiee" public.geometry(LINESTRING, 4326)')
    expect(ddl).not.toContain('create table public."directus_')
    expect(readViews()).toContain('create view site.public_itineraires')
  })
})
