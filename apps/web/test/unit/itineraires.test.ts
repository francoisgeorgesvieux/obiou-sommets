import { SEED, createTestDatabase } from '@obiou/db'
import postgres from 'postgres'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { exportUrl, isWaking, lireExport, lireItineraire, lirePublic } from '../../server/utils/itineraires'

/**
 * A stand-in for postgres.js: `begin` runs the callback with a tagged template that answers each
 * query by the view it reads. Records every statement, to check the role and the parameters.
 */
function fakeDb(answers: Record<string, unknown[]>) {
  const statements: { text: string, values: unknown[] }[] = []
  const tx = vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?')
    statements.push({ text, values })
    if (text.includes('set local role')) return []
    if (text.includes('join site.public_itineraires_sommets s on')) return answers.autres ?? []
    const view = /from site\.(public_\w+)/.exec(text)?.[1] ?? ''
    return answers[view] ?? []
  })
  const begin = vi.fn(async (_mode: string, read: (sql: typeof tx) => Promise<unknown>) => read(tx))
  return { db: { begin } as unknown as postgres.Sql, statements, begin }
}

const itineraire = {
  id: 7, slug: 'col-d-essai', nom: 'Col d’essai', description: 'Texte', points_vigilance: '["Pas exposé"]',
  equipement: 'pas du JSON', reglementation: null, categorie: 'sommet', type: 'traversee', cotation: 'T2',
  region_id: 2, pays: 'FR', fond_carte: 'ign', point_depart_id: 1, point_arrivee_id: 2,
  mois_praticables: [6, 'juillet', 8], reservation_requise: true, transport_commun: false,
  distance_m: 2000, denivele_pos_m: 300, denivele_neg_m: 100, altitude_min_m: 1000, altitude_max_m: 1300,
  duree_min: 90, effort_km: '5.0', profil: [{ d: 0, z: 1000 }, { d: 2000, z: 1200 }, { d: 'x', z: 1 }],
  trace: { type: 'LineString', coordinates: [[5, 45], [5.01, 45.01], ['x', 1]] }, verifie_le: new Date('2025-06-01T00:00:00Z'),
}

describe('lireItineraire, mapping the views', () => {
  it('reads as the site role, in a read-only transaction', async () => {
    const { db, statements, begin } = fakeDb({})
    expect(await lireItineraire(db, 'inconnu', 'fr')).toBeNull()
    expect(begin).toHaveBeenCalledWith('read only', expect.any(Function))
    expect(statements[0]!.text).toBe('set local role site_lecture')
    expect(statements[1]!.values).toEqual(['inconnu', 'fr'])
    expect(statements).toHaveLength(2)
  })

  it('shapes a full route page', async () => {
    const { db } = fakeDb({
      public_itineraires: [itineraire],
      public_regions: [{ id: 2, slug: 'devoluy', nom: 'Dévoluy', niveau: 'massif', parent_slug: 'alpes', parent_nom: 'Alpes' }],
      public_itineraires_sommets: [{ sommet_id: 3, slug: 's', nom: 'Sommet', nom_local: null, altitude_m: 1300, lon: 5.01, lat: 45.01 }],
      public_points_depart: [
        { id: 1, nom: 'Départ', altitude_m: 1000, commune: null, acces_routier: null, parking: 'Oui', transport_commun: null, lon: 5, lat: 45 },
        { id: 2, nom: 'Arrivée', altitude_m: 900, commune: null, acces_routier: null, parking: null, transport_commun: null, lon: null, lat: null },
      ],
      public_etapes: [
        { ordre: 1, titre: 'Montée', texte: null, distance_debut_m: 0, distance_fin_m: 1000 },
        { ordre: 2, titre: 'Fin', texte: 'x', distance_debut_m: 1000, distance_fin_m: null },
      ],
      public_itineraires_poi: [{ nom: 'Source', type: 'source', description: null, altitude_m: 1100, distance_m: 500, lien: null, lon: 5.005, lat: 45.005 }],
      public_sorties: [{ date: new Date('2025-08-17T00:00:00Z'), heure_depart: '06:10:00', duree_marche_min: 80, conditions: null, recit: null }],
      public_exports: [{ format: 'gpx', taille_octets: 1000 }],
      autres: [{ slug: 'autre', nom: 'Autre', type: 'boucle', cotation: 'T3', distance_m: 1, denivele_pos_m: 2, duree_min: 3 }],
    })
    const fiche = await lireItineraire(db, 'col-d-essai', 'fr')
    expect(fiche).toMatchObject({
      slug: 'col-d-essai',
      pointsVigilance: ['Pas exposé'],
      equipement: [],
      moisPraticables: [6, 8],
      fondCarte: 'ign',
      stats: { distanceM: 2000, effortKm: 5 },
      profil: [{ d: 0, z: 1000 }, { d: 2000, z: 1200 }],
      trace: [[5, 45], [5.01, 45.01]],
      verifieLe: '2025-06-01',
      zone: { slug: 'alpes', nom: 'Alpes' },
      massif: { slug: 'devoluy', nom: 'Dévoluy' },
      sommets: [{ slug: 's', nom: 'Sommet', nomLocal: null, altitudeM: 1300, position: [5.01, 45.01] }],
      depart: { nom: 'Départ', parking: 'Oui', position: [5, 45] },
      arrivee: { nom: 'Arrivée', position: null },
      etapes: [
        { ordre: 1, debutM: 0, finM: 1000, altitudeDebutM: 1000, altitudeFinM: 1100 },
        { ordre: 2, debutM: 1000, finM: null, altitudeDebutM: 1100, altitudeFinM: null },
      ],
      poi: [{ nom: 'Source', distanceM: 500, position: [5.005, 45.005] }],
      sortie: { date: '2025-08-17', heureDepart: '06:10:00', dureeMarcheMin: 80 },
      exports: [{ format: 'gpx', tailleOctets: 1000, url: '/itineraires/col-d-essai/trace.gpx' }],
      autres: [{ slug: 'autre', nom: 'Autre', type: 'boucle', cotation: 'T3', distanceM: 1, denivelePosM: 2, dureeMin: 3 }],
    })
  })

  it('copes with a bare route: no summit, region, profile, outing or exports', async () => {
    const { db, statements } = fakeDb({
      public_itineraires: [{
        ...itineraire, fond_carte: 'outdoor', region_id: null, point_arrivee_id: 1, effort_km: null, profil: null,
        trace: null, verifie_le: null, points_vigilance: null, mois_praticables: 'pas une liste',
      }],
      public_regions: [],
    })
    const fiche = await lireItineraire(db, 'col-d-essai', 'en')
    expect(fiche).toMatchObject({
      langue: 'en', fondCarte: 'outdoor', zone: null, massif: null, sommets: [], depart: null, arrivee: null,
      profil: [], trace: [], verifieLe: null, sortie: null, exports: [], autres: [], pointsVigilance: [], moisPraticables: [],
      stats: { effortKm: null },
    })
    // No summit: no query for the other routes to it.
    expect(statements.some((s) => s.text.includes('i.id <>'))).toBe(false)
  })

  it('takes a zone as the zone, with no massif', async () => {
    const { db } = fakeDb({
      public_itineraires: [itineraire],
      public_regions: [{ id: 3, slug: 'coree', nom: 'Corée', niveau: 'zone', parent_slug: null, parent_nom: null }],
    })
    expect(await lireItineraire(db, 'x', 'fr')).toMatchObject({ zone: { slug: 'coree', nom: 'Corée' }, massif: null })
  })

  it('finds the file of an export, or nothing', async () => {
    const found = fakeDb({ public_exports: [{ fichier: 'uuid-1' }] })
    expect(await lireExport(found.db, 'col', 'kml')).toBe('uuid-1')
    expect(found.statements[1]!.values).toEqual(['kml', 'col'])
    expect(await lireExport(fakeDb({}).db, 'col', 'kml')).toBeNull()
  })

  it('builds the site address of an export', () => {
    expect(exportUrl('col', 'geojson')).toBe('/itineraires/col/trace.geojson')
  })
})

// Against the real views, on the synthetic content: needs Postgres (see packages/db/test/views.test.ts).
const adminUrl = process.env.TEST_DATABASE_URL
describe.skipIf(!adminUrl)('lireItineraire on the real views', () => {
  let db: postgres.Sql
  const name = `obiou_web_${process.pid}`

  beforeAll(async () => {
    db = postgres(await createTestDatabase(adminUrl!, name), { max: 2, onnotice: () => {} })
  }, 60_000)

  afterAll(async () => {
    await db?.end()
    const admin = postgres(adminUrl!, { max: 1, onnotice: () => {} })
    await admin.unsafe(`drop database if exists ${name} with (force)`)
    await admin.end()
  })

  it('reads the synthetic loop in full', async () => {
    const fiche = (await lireItineraire(db, SEED.boucle.slug, 'fr'))!
    expect(fiche.nom).toBe(SEED.boucle.nom)
    expect(fiche.zone).toEqual({ slug: 'alpes', nom: 'Alpes' })
    expect(fiche.massif).toEqual({ slug: 'devoluy', nom: 'Dévoluy' })
    expect(fiche.sommets.map((s) => s.slug)).toEqual([SEED.sommet.slug])
    expect(fiche.etapes).toHaveLength(3)
    expect(fiche.etapes[2]!.finM).toBe(fiche.stats.distanceM)
    expect(fiche.poi).toHaveLength(2)
    expect(fiche.sortie?.date).toBe('2025-08-17')
    expect(fiche.sortie?.heureDepart).toBe('06:10:00')
    expect(fiche.exports.map((x) => x.format)).toEqual(['gpx', 'kml', 'geojson'])
    expect(fiche.autres.map((a) => a.slug)).toEqual([SEED.variante.slug])
    expect(fiche.trace.length).toBeGreaterThan(10)
    expect(fiche.equipement).toContain('Coupe-vent')
  })

  it('reads the English version by its own slug, and nothing for a draft', async () => {
    expect((await lireItineraire(db, SEED.boucle.slugEn, 'en'))?.langue).toBe('en')
    expect(await lireItineraire(db, SEED.boucle.slug, 'en')).toBeNull()
    expect(await lireItineraire(db, SEED.brouillon.slug, 'fr')).toBeNull()
  })

  it('finds exports of published routes only', async () => {
    expect(await lireExport(db, SEED.boucle.slug, 'gpx')).toMatch(/^0{8}-/)
    expect(await lireExport(db, SEED.boucle.slugEn, 'kml')).toMatch(/^0{8}-/)
    expect(await lireExport(db, SEED.brouillon.slug, 'gpx')).toBeNull()
  })

  it('cannot read a table, only the views', async () => {
    await expect(lirePublic(db, (tx) => tx`select * from public.itineraires`)).rejects.toThrow(/permission denied/)
  })
})

describe('lirePublic, a database waking up', () => {
  const waking = (code: string) => Object.assign(new Error(code), { code })

  it('tries again while the database refuses or times out, then reads', async () => {
    const failures = [waking('ECONNREFUSED'), waking('ETIMEDOUT')]
    const begin = vi.fn(async (_mode: string, read: (tx: unknown) => Promise<unknown>) => {
      const failure = failures.shift()
      if (failure) throw failure
      return read(vi.fn(async () => []))
    })
    const wait = vi.fn(async () => {})
    const result = await lirePublic({ begin } as unknown as postgres.Sql, async () => 'lu', wait)
    expect(result).toBe('lu')
    expect(wait.mock.calls).toEqual([[1000], [2000]])
  })

  it('gives up after the last delay', async () => {
    const begin = vi.fn(async () => {
      throw waking('ECONNREFUSED')
    })
    const wait = vi.fn(async () => {})
    await expect(lirePublic({ begin } as unknown as postgres.Sql, async () => 'lu', wait)).rejects.toThrow('ECONNREFUSED')
    expect(begin).toHaveBeenCalledTimes(5)
    expect(wait).toHaveBeenCalledTimes(4)
  })

  it('does not try again on another error', async () => {
    const begin = vi.fn(async () => {
      throw Object.assign(new Error('permission denied'), { code: '42501' })
    })
    const wait = vi.fn(async () => {})
    await expect(lirePublic({ begin } as unknown as postgres.Sql, async () => 'lu', wait)).rejects.toThrow('permission denied')
    expect(wait).not.toHaveBeenCalled()
  })

  it('knows a waking database by its error code only', async () => {
    expect(isWaking(waking('57P03'))).toBe(true)
    expect(isWaking(new Error('x'))).toBe(false)
    expect(isWaking(null)).toBe(false)
  })

  it('waits for real between tries by default', async () => {
    vi.useFakeTimers()
    const failures = [waking('ECONNREFUSED')]
    const begin = vi.fn(async (_mode: string, read: (tx: unknown) => Promise<unknown>) => {
      const failure = failures.shift()
      if (failure) throw failure
      return read(vi.fn(async () => []))
    })
    const pending = lirePublic({ begin } as unknown as postgres.Sql, async () => 'lu')
    await vi.advanceTimersByTimeAsync(1000)
    await expect(pending).resolves.toBe('lu')
    vi.useRealTimers()
  })
})
