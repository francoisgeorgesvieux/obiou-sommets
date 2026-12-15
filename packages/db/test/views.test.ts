// Contract test of the public views (docs/05): they compile against the committed Directus
// snapshot, return only published content, and never a private column or value.
//
// Needs a Postgres with PostGIS: TEST_DATABASE_URL, a database the user may connect to with the
// right to create databases (CI runs a postgis service). Without it the suite is skipped, except
// where REQUIRE_DATABASE_TESTS=1 (CI), so a missing service can never pass for a green run.
//
//   docker run -d --name obiou-test-pg -e POSTGRES_PASSWORD=test -p 5440:5432 postgis/postgis:17-3.5-alpine
//   TEST_DATABASE_URL=postgres://postgres:test@localhost:5440/postgres pnpm --filter @obiou/db test
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PRIVATE_MARKERS, SEED, createTestDatabase } from '../src/index.ts'

const adminUrl = process.env.TEST_DATABASE_URL
if (!adminUrl && process.env.REQUIRE_DATABASE_TESTS === '1') {
  throw new Error('TEST_DATABASE_URL is required here (REQUIRE_DATABASE_TESTS=1)')
}

/** Every column of every view. A new column is a deliberate change: add it here after review. */
const CONTRACT: Record<string, string[]> = {
  public_etapes: ['id', 'itineraire_id', 'langue', 'ordre', 'titre', 'texte', 'distance_debut_m', 'distance_fin_m'],
  public_exports: ['itineraire_id', 'format', 'fichier', 'taille_octets', 'sha256', 'genere_le'],
  public_itineraires: [
    'id', 'langue', 'slug', 'nom', 'description', 'points_vigilance', 'equipement', 'reglementation', 'categorie',
    'type', 'cotation', 'region_id', 'pays', 'fond_carte', 'point_depart_id', 'point_arrivee_id', 'mois_praticables',
    'reservation_requise', 'distance_m', 'denivele_pos_m', 'denivele_neg_m', 'altitude_min_m', 'altitude_max_m',
    'duree_min', 'effort_km', 'profil', 'trace', 'derniere_sortie', 'verifie_le', 'transport_commun', 'date_publication',
  ],
  public_itineraires_poi: ['itineraire_id', 'id', 'langue', 'type', 'nom', 'altitude_m', 'lien', 'description', 'position', 'distance_m'],
  public_itineraires_sommets: ['itineraire_id', 'ordre', 'sommet_id', 'slug', 'nom', 'nom_local', 'altitude_m', 'pays', 'region_id', 'position'],
  public_points_depart: ['id', 'langue', 'nom', 'altitude_m', 'commune', 'acces_routier', 'parking', 'transport_commun', 'position'],
  public_regions: ['id', 'langue', 'slug', 'niveau', 'parent_id', 'sort', 'nom', 'description'],
  public_sorties: ['id', 'itineraire_id', 'langue', 'date', 'heure_depart', 'duree_marche_min', 'conditions', 'recit'],
}

/** Never in a view (docs/05, « Jamais dans une vue »). */
const FORBIDDEN = [
  'gpx_source', 'gpx_brut', 'anomalies', 'calcule_le', 'masquer_extremites', 'zone_masquee_m',
  'source_altitude_forcee', 'source_altitude_utilisee', 'user_created', 'user_updated', 'email', 'publique', 'statut',
]

describe.skipIf(!adminUrl)('public views', () => {
  let sql: postgres.Sql
  /** Connected as the site connects: with the read-only role. */
  let site: postgres.Sql

  beforeAll(async () => {
    const url = await createTestDatabase(adminUrl!, `obiou_contract_${process.pid}`)
    sql = postgres(url, { max: 1, onnotice: () => {} })
    site = postgres(url, { max: 1, connection: { role: 'site_lecture' } })
  }, 60_000)

  afterAll(async () => {
    await site?.end()
    await sql?.end()
    const admin = postgres(adminUrl!, { max: 1, onnotice: () => {} })
    await admin.unsafe(`drop database if exists obiou_contract_${process.pid} with (force)`)
    await admin.end()
  })

  it('exposes exactly the columns of the contract', async () => {
    const rows = await sql<{ view: string; columns: string[] }[]>`
      select table_name as view, array_agg(column_name::text order by ordinal_position) as columns
      from information_schema.columns where table_schema = 'site' group by table_name`
    expect(Object.fromEntries(rows.map((row) => [row.view, row.columns]))).toEqual(CONTRACT)
    for (const columns of Object.values(CONTRACT)) {
      expect(columns.filter((column) => FORBIDDEN.includes(column))).toEqual([])
    }
  })

  it('never returns a private value, whatever the column', async () => {
    for (const view of Object.keys(CONTRACT)) {
      const dump = JSON.stringify(await site.unsafe(`select * from site.${view}`))
      for (const marker of Object.values(PRIVATE_MARKERS)) expect(dump, view).not.toContain(marker)
      expect(dump, view).not.toContain('Sortie privée')
      expect(dump, view).not.toContain('Jamais publié')
    }
  })

  it('lets the site role read the views and nothing else', async () => {
    await expect(site`select count(*) from site.public_itineraires`).resolves.toBeTruthy()
    await expect(site`select * from public.itineraires`).rejects.toThrow(/permission denied/)
    await expect(site`select * from public.sorties`).rejects.toThrow(/permission denied/)
    await expect(site`insert into site.public_exports (itineraire_id, format) values (1, 'fit')`).rejects.toThrow(/permission denied|cannot insert/)
    await expect(site`delete from site.public_exports`).rejects.toThrow(/permission denied|cannot delete/)
    await expect(site`create table site.essai (id int)`).rejects.toThrow(/permission denied/)
  })

  it('lists published routes only, once per published language', async () => {
    const rows = await site<{ slug: string; langue: string }[]>`
      select slug, langue from site.public_itineraires order by id, langue`
    expect(rows.map((row) => `${row.langue}:${row.slug}`)).toEqual([
      `en:${SEED.boucle.slugEn}`, `fr:${SEED.boucle.slug}`,
      'en:test-coastal-path', `fr:${SEED.cotier.slug}`,
      'en:test-ridge-variant', `fr:${SEED.variante.slug}`,
    ])
    const exports = await site`select * from site.public_exports where itineraire_id = 3`
    expect(exports).toEqual([])
  })

  it('resolves region, country and base map from the first published summit, or the route itself', async () => {
    const rows = await site<{ slug: string; region_id: number; pays: string; fond_carte: string }[]>`
      select slug, region_id, pays, fond_carte from site.public_itineraires where langue = 'fr' order by id`
    expect(rows).toEqual([
      { slug: SEED.boucle.slug, region_id: 2, pays: 'FR', fond_carte: 'ign' },
      { slug: SEED.cotier.slug, region_id: 4, pays: 'KR', fond_carte: 'outdoor' },
      { slug: SEED.variante.slug, region_id: 2, pays: 'FR', fond_carte: 'ign' },
    ])
  })

  it('shows the corrected duration and the last public check', async () => {
    const [boucle] = await site<{ duree_min: number; verifie_le: Date; derniere_sortie: Date; transport_commun: boolean }[]>`
      select duree_min, verifie_le, derniere_sortie, transport_commun from site.public_itineraires
      where slug = ${SEED.boucle.slug}`
    expect(boucle!.duree_min).toBe(450)
    // The public outing (17 Aug.) is newer than the manual check (1 June); the private one is ignored.
    expect(boucle!.verifie_le.toISOString().slice(0, 10)).toBe('2025-08-17')
    expect(boucle!.derniere_sortie.toISOString().slice(0, 10)).toBe('2025-08-17')
    expect(boucle!.transport_commun).toBe(true)
    const [cotier] = await site<{ duree_min: number; verifie_le: Date | null }[]>`
      select duree_min, verifie_le from site.public_itineraires where slug = ${SEED.cotier.slug}`
    expect(cotier).toEqual({ duree_min: 150, verifie_le: null })
  })

  it('places stages one after the other along the route, the last one of a loop at its end', async () => {
    const rows = await site<{ ordre: number; distance_debut_m: number; distance_fin_m: number }[]>`
      select ordre, distance_debut_m, distance_fin_m from site.public_etapes
      where itineraire_id = 1 and langue = 'fr' order by ordre`
    const [{ distance_m }] = await site<{ distance_m: number }[]>`
      select distance_m from site.public_itineraires where id = 1 and langue = 'fr'` as unknown as [{ distance_m: number }]
    expect(rows.map((row) => row.ordre)).toEqual([1, 2, 3])
    expect(rows[0]!.distance_debut_m).toBe(0)
    expect(rows[1]!.distance_debut_m).toBe(rows[0]!.distance_fin_m)
    expect(rows[0]!.distance_fin_m).toBeGreaterThan(0.15 * distance_m)
    expect(rows[1]!.distance_fin_m).toBeGreaterThan(rows[0]!.distance_fin_m)
    expect(rows[2]!.distance_fin_m).toBe(distance_m)
  })

  it('gives points of interest their distance along the route, and lists published summits only', async () => {
    const poi = await site<{ nom: string; distance_m: number; description: string }[]>`
      select nom, distance_m, description from site.public_itineraires_poi
      where itineraire_id = 1 and langue = 'en' order by distance_m`
    expect(poi.map((p) => [p.nom, p.description])).toEqual([
      ["Cabane d'essai", 'Unguarded, 6 places'],
      ["Source d'essai", 'Treat before drinking'],
    ])
    const sommets = await site<{ itineraire_id: number; ordre: number; slug: string }[]>`
      select itineraire_id, ordre, slug from site.public_itineraires_sommets order by itineraire_id, ordre`
    expect(sommets).toEqual([
      { itineraire_id: 1, ordre: 1, slug: SEED.sommet.slug },
      { itineraire_id: 4, ordre: 1, slug: SEED.sommet.slug },
    ])
  })

  it('makes a starting point public through a published route, and falls back to French for names', async () => {
    const points = await site<{ id: number }[]>`select distinct id from site.public_points_depart order by id`
    expect(points.map((p) => p.id)).toEqual([1, 2])
    const [devoluy] = await site<{ nom: string }[]>`select nom from site.public_regions where slug = 'devoluy' and langue = 'en'`
    expect(devoluy!.nom).toBe('Dévoluy')
  })

  it('can be dropped and created again, as at every cms boot', async () => {
    const { readViews } = await import('../src/index.ts')
    await sql.unsafe('drop schema site cascade')
    await sql.begin((tx) => tx.unsafe(readViews()))
    await expect(site`select count(*) from site.public_itineraires`).resolves.toBeTruthy()
  })
})
