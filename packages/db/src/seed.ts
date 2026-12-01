/**
 * Synthetic content for tests and local development: no real trace, place of departure or person
 * (the repository is public). Coordinates are generated, names say « d'essai ».
 *
 * What it covers, for the contract test and the end-to-end tests of the route page:
 * - a published loop with a summit, stages, points of interest, a public and a private outing,
 *   exports, a second summit still in draft, and every private field filled in;
 * - a second published route on the same summit (« autres itinéraires »);
 * - a published coastal path without summit, in Korea (region on the route, outdoor map);
 * - a route in draft, which must not appear anywhere.
 */

export type Coord = [lon: number, lat: number, ele: number]

const EARTH_RADIUS_M = 6_371_008.8
const rad = (deg: number) => (deg * Math.PI) / 180

export function haversineMeters(a: Coord, b: Coord): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/**
 * A closed loop of `n` points around `center`, climbing from `low` to `high` halfway and back down.
 * The ellipse is squashed so the loop looks like a valley route rather than a circle.
 */
export function syntheticLoop(center: [number, number], radiusM: number, n: number, low: number, high: number): Coord[] {
  const degLat = radiusM / 111_320
  const degLon = degLat / Math.cos(rad(center[1]))
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * 2 * Math.PI
    const ele = low + (high - low) * Math.sin(t / 2)
    return [
      round6(center[0] + degLon * 0.45 * Math.sin(t)),
      round6(center[1] - degLat * Math.cos(t)),
      Math.round(ele * 10) / 10,
    ]
  })
}

/** A gently winding line heading east, nearly flat: a coastal path. */
export function syntheticCoast(start: [number, number], lengthM: number, n: number): Coord[] {
  const degLon = lengthM / (111_320 * Math.cos(rad(start[1])))
  return Array.from({ length: n + 1 }, (_, i) => {
    const f = i / n
    return [
      round6(start[0] + degLon * f),
      round6(start[1] + 0.004 * Math.sin(f * 6 * Math.PI)),
      Math.round((12 + 18 * Math.sin(f * 4 * Math.PI) ** 2) * 10) / 10,
    ]
  })
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

export interface TraceStats {
  distance_m: number
  denivele_pos_m: number
  denivele_neg_m: number
  altitude_min_m: number
  altitude_max_m: number
  profil: { d: number; z: number }[]
}

/** Plain statistics of a synthetic trace (no threshold: the altitudes are smooth by construction). */
export function traceStats(coords: readonly Coord[]): TraceStats {
  let d = 0
  let up = 0
  let down = 0
  const profil: { d: number; z: number }[] = []
  coords.forEach((point, i) => {
    const previous = coords[i - 1]
    if (previous) {
      d += haversineMeters(previous, point)
      const dz = point[2] - previous[2]
      if (dz > 0) up += dz
      else down -= dz
    }
    profil.push({ d: Math.round(d), z: point[2] })
  })
  const altitudes = coords.map((point) => point[2])
  return {
    distance_m: Math.round(d),
    denivele_pos_m: Math.round(up),
    denivele_neg_m: Math.round(down),
    altitude_min_m: Math.round(Math.min(...altitudes)),
    altitude_max_m: Math.round(Math.max(...altitudes)),
    profil,
  }
}

/** A SQL literal: strings quoted, objects as JSON, null for null and undefined. */
export function lit(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  return `'${text.replaceAll("'", "''")}'`
}

const point = (c: readonly number[]) => `public.st_setsrid(public.st_makepoint(${c[0]}, ${c[1]}), 4326)`
const line = (coords: readonly Coord[]) =>
  `public.st_geomfromtext('LINESTRING(${coords.map((c) => `${c[0]} ${c[1]}`).join(', ')})', 4326)`

function insert(table: string, rows: Record<string, unknown>[], raw: readonly string[] = []): string {
  const columns = Object.keys(rows[0] as Record<string, unknown>)
  const values = rows.map((row) =>
    `(${columns.map((column) => (raw.includes(column) ? String(row[column]) : lit(row[column]))).join(', ')})`)
  return `insert into public.${table} (${columns.map((c) => `"${c}"`).join(', ')}) values\n  ${values.join(',\n  ')};`
}

/** Translations: one row per language, `statut` published unless said otherwise. */
function translations(table: string, key: string, rows: [id: number, fr: Record<string, unknown>, en: Record<string, unknown>][]): string {
  return insert(table, rows.flatMap(([id, fr, en]) => [
    { [key]: id, languages_code: 'fr', statut: 'publie', ...fr },
    { [key]: id, languages_code: 'en', statut: 'publie', ...en },
  ]))
}

/** Where the synthetic routes are, and their slugs: what the end-to-end tests look for. */
export const SEED = {
  boucle: { slug: 'boucle-d-essai', slugEn: 'test-loop', nom: "Boucle d'essai par le vallon" },
  variante: { slug: 'variante-d-essai', nom: "Variante d'essai par la crête" },
  cotier: { slug: 'sentier-cotier-d-essai', nom: "Sentier côtier d'essai" },
  brouillon: { slug: 'itineraire-brouillon' },
  sommet: { slug: 'sommet-d-essai', nom: "Sommet d'essai" },
} as const

/** Private values written in the seed, that no view may ever return. */
export const PRIVATE_MARKERS = {
  gpxSource: '00000000-0000-4000-8000-00000000a001',
  gpxBrut: '00000000-0000-4000-8000-00000000a002',
  privateOutingDate: '2025-09-30',
} as const

export function seedSql(): string {
  const boucle = syntheticLoop([5.88, 44.71], 2_200, 120, 1_270, 2_210)
  const variante = boucle.slice(0, 61)
  const cotier = syntheticCoast([126.27, 33.41], 9_000, 90)
  const stats = traceStats(boucle)
  const statsVariante = traceStats(variante)
  const statsCotier = traceStats(cotier)
  const at = (coords: Coord[], fraction: number) => coords[Math.round((coords.length - 1) * fraction)] as Coord

  return [
    insert('languages', [
      { code: 'fr', name: 'Français', obligatoire: true },
      { code: 'en', name: 'English', obligatoire: true },
    ]),
    insert('regions', [
      { id: 1, slug: 'alpes', niveau: 'zone', parent: null, sort: 1 },
      { id: 2, slug: 'devoluy', niveau: 'massif', parent: 1, sort: 2 },
      { id: 3, slug: 'coree-du-sud', niveau: 'zone', parent: null, sort: 3 },
      { id: 4, slug: 'jeju', niveau: 'massif', parent: 3, sort: 4 },
    ]),
    // The Dévoluy massif has no English row: its name falls back to French.
    insert('regions_translations', [
      { regions_id: 1, languages_code: 'fr', nom: 'Alpes' },
      { regions_id: 1, languages_code: 'en', nom: 'Alps' },
      { regions_id: 2, languages_code: 'fr', nom: 'Dévoluy' },
      { regions_id: 3, languages_code: 'fr', nom: 'Corée du Sud' },
      { regions_id: 3, languages_code: 'en', nom: 'South Korea' },
      { regions_id: 4, languages_code: 'fr', nom: 'Jeju' },
      { regions_id: 4, languages_code: 'en', nom: 'Jeju' },
    ]),
    insert('sommets', [
      { id: 1, statut: 'publie', nom: SEED.sommet.nom, slug: SEED.sommet.slug, position: point(at(boucle, 0.5)), altitude_m: 2_210, pays: 'FR', region: 2, fond_carte: 'auto' },
      { id: 2, statut: 'brouillon', nom: 'Sommet brouillon', slug: 'sommet-brouillon', position: point(at(boucle, 0.6)), altitude_m: 2_100, pays: 'FR', region: 2, fond_carte: 'auto' },
    ], ['position']),
    insert('points_depart', [
      { id: 1, position: point(at(boucle, 0)), altitude_m: 1_270, commune: "Commune d'essai" },
      { id: 2, position: point(at(cotier, 0)), altitude_m: 12, commune: "Village d'essai" },
      { id: 3, position: point([5.9, 44.8]), altitude_m: 900, commune: 'Jamais publié' },
    ], ['position']),
    translations('points_depart_translations', 'points_depart_id', [
      [1, { nom: "Parking d'essai", parking: 'Environ 40 places, gratuit.', acces_routier: 'Route goudronnée jusqu’au hameau.', transport_commun: 'Bus jusqu’au village, puis 3 km à pied.' },
        { nom: 'Test car park', parking: 'About 40 spaces, free.', acces_routier: 'Paved road up to the hamlet.' }],
      [2, { nom: "Port d'essai" }, { nom: 'Test harbour' }],
      [3, { nom: 'Point jamais publié' }, { nom: 'Never published' }],
    ]),
    insert('poi', [
      { id: 1, type: 'cabane', nom: "Cabane d'essai", position: point(at(boucle, 0.2)), altitude_m: Math.round(at(boucle, 0.2)[2]) },
      { id: 2, type: 'source', nom: "Source d'essai", position: point(at(boucle, 0.25)), altitude_m: Math.round(at(boucle, 0.25)[2]) },
    ], ['position']),
    translations('poi_translations', 'poi_id', [
      [1, { description: 'Non gardée, 6 places' }, { description: 'Unguarded, 6 places' }],
      [2, { description: 'À traiter' }, { description: 'Treat before drinking' }],
    ]),
    insert('itineraires', [
      {
        id: 1, statut: 'publie', date_publication: '2025-09-01T08:00:00Z', categorie: 'sommet', region: null, pays: null, fond_carte: 'auto',
        type: 'boucle', cotation: 'T3', point_depart: 1, point_arrivee: null,
        gpx_source: PRIVATE_MARKERS.gpxSource, masquer_extremites: true, zone_masquee_m: 500, source_altitude_forcee: 'gps',
        duree_estimee_min: 450, duree_calculee_min: 425, verifie_le: '2025-06-01', reservation_requise: false,
        mois_praticables: [6, 7, 8, 9], ...stats, effort_km: Math.round((stats.distance_m / 1000 + stats.denivele_pos_m / 100) * 10) / 10,
        trace: line(boucle), trace_simplifiee: line(boucle.filter((_, i) => i % 3 === 0 || i === boucle.length - 1)),
        source_altitude_utilisee: 'barometre', anomalies: [{ type: 'saut', km: 1.2 }], calcule_le: '2025-09-01T07:59:00Z',
      },
      {
        id: 2, statut: 'publie', date_publication: '2025-10-01T08:00:00Z', categorie: 'cotier', region: 4, pays: 'KR', fond_carte: 'auto',
        type: 'traversee', cotation: 'T1', point_depart: 2, point_arrivee: 2,
        gpx_source: null, masquer_extremites: false, zone_masquee_m: null, source_altitude_forcee: null,
        duree_estimee_min: null, duree_calculee_min: 150, verifie_le: null, reservation_requise: false,
        mois_praticables: null, ...statsCotier, effort_km: Math.round((statsCotier.distance_m / 1000 + statsCotier.denivele_pos_m / 100) * 10) / 10,
        trace: line(cotier), trace_simplifiee: line(cotier), source_altitude_utilisee: 'copernicus', anomalies: null, calcule_le: null,
      },
      {
        id: 3, statut: 'brouillon', date_publication: null, categorie: 'balade', region: 2, pays: 'FR', fond_carte: 'auto',
        type: 'aller_retour', cotation: 'T1', point_depart: 3, point_arrivee: null,
        gpx_source: null, masquer_extremites: false, zone_masquee_m: null, source_altitude_forcee: null,
        duree_estimee_min: null, duree_calculee_min: null, verifie_le: null, reservation_requise: false,
        mois_praticables: null, distance_m: null, denivele_pos_m: null, denivele_neg_m: null, altitude_min_m: null, altitude_max_m: null, profil: null,
        effort_km: null, trace: 'null', trace_simplifiee: 'null', source_altitude_utilisee: null, anomalies: null, calcule_le: null,
      },
      {
        id: 4, statut: 'publie', date_publication: '2025-09-02T08:00:00Z', categorie: 'sommet', region: null, pays: null, fond_carte: 'auto',
        type: 'aller_retour', cotation: 'T4', point_depart: 1, point_arrivee: null,
        gpx_source: null, masquer_extremites: false, zone_masquee_m: null, source_altitude_forcee: null,
        duree_estimee_min: null, duree_calculee_min: 300, verifie_le: null, reservation_requise: false,
        mois_praticables: null, ...statsVariante, effort_km: 15.2,
        trace: line(variante), trace_simplifiee: line(variante), source_altitude_utilisee: 'barometre', anomalies: null, calcule_le: null,
      },
    ].map((row) => ({ ...row, mois_praticables: row.mois_praticables ? JSON.stringify(row.mois_praticables) : null, profil: row.profil ? JSON.stringify(row.profil) : null, anomalies: row.anomalies ? JSON.stringify(row.anomalies) : null })), ['trace', 'trace_simplifiee']),
    translations('itineraires_translations', 'itineraires_id', [
      [1, {
        nom: SEED.boucle.nom, slug: SEED.boucle.slug,
        description: 'Une **boucle d’essai** pour vérifier la fiche : départ du parking, montée par le vallon, retour par le bois.',
        points_vigilance: ['Pas rocheux exposé vers le km 6.', 'Orages fréquents l’après-midi en été.'],
        equipement: ['Chaussures à tige haute', '2 L d’eau', 'Coupe-vent'],
        reglementation: 'Chiens tenus en laisse.',
      }, {
        nom: 'Test loop through the valley', slug: SEED.boucle.slugEn,
        description: 'A **test loop** to check the route page.',
        points_vigilance: ['Exposed rocky step near km 6.'], equipement: ['Boots'], reglementation: null,
      }],
      [2, { nom: SEED.cotier.nom, slug: SEED.cotier.slug, description: 'Un sentier côtier presque plat, sans sommet.', points_vigilance: null, equipement: null, reglementation: null },
        { nom: 'Test coastal path', slug: 'test-coastal-path', description: 'A nearly flat coastal path.', points_vigilance: null, equipement: null, reglementation: null }],
      [3, { nom: 'Itinéraire brouillon', slug: SEED.brouillon.slug, description: 'Pas encore publié.' },
        { nom: 'Draft route', slug: 'draft-route', description: 'Not published yet.' }],
      [4, { nom: SEED.variante.nom, slug: SEED.variante.slug, description: 'La même montée, retour par le même chemin.' },
        { nom: 'Test ridge variant', slug: 'test-ridge-variant', description: 'Same climb, same way back.' }],
    ].map(([id, fr, en]) => [id as number, json(fr as Record<string, unknown>), json(en as Record<string, unknown>)])),
    insert('itineraires_sommets', [
      { itineraires_id: 1, sommets_id: 1, sort: 1 },
      { itineraires_id: 1, sommets_id: 2, sort: 2 },
      { itineraires_id: 4, sommets_id: 1, sort: 1 },
    ]),
    insert('itineraires_poi', [
      { itineraires_id: 1, poi_id: 1 },
      { itineraires_id: 1, poi_id: 2 },
    ]),
    insert('etapes', [
      { id: 1, itineraire: 1, sort: 1, position_fin: point(at(boucle, 0.2)) },
      { id: 2, itineraire: 1, sort: 2, position_fin: point(at(boucle, 0.5)) },
      { id: 3, itineraire: 1, sort: 3, position_fin: point(at(boucle, 1)) },
    ], ['position_fin']),
    translations('etapes_translations', 'etapes_id', [
      [1, { titre: "Parking → cabane d'essai", texte: 'Large piste puis sentier en forêt.' }, { titre: 'Car park → test hut', texte: 'Wide track, then a forest path.' }],
      [2, { titre: 'Cabane → sommet', texte: 'Montée soutenue dans les éboulis.' }, { titre: 'Hut → summit', texte: 'Steady climb on scree.' }],
      [3, { titre: 'Sommet → parking', texte: null }, { titre: 'Summit → car park', texte: null }],
    ]),
    insert('sorties', [
      { id: 1, itineraire: 1, date: '2025-08-17', heure_depart: '06:10', duree_marche_min: 410, publique: true, gpx_brut: null },
      { id: 2, itineraire: 1, date: PRIVATE_MARKERS.privateOutingDate, heure_depart: '07:30', duree_marche_min: 380, publique: false, gpx_brut: PRIVATE_MARKERS.gpxBrut },
    ]),
    translations('sorties_translations', 'sorties_id', [
      [1, { conditions: 'Ciel dégagé', recit: 'Départ à la frontale, le vallon encore dans l’ombre.' }, { conditions: 'Clear sky', recit: 'Headlamp start.' }],
      [2, { conditions: 'Brouillard', recit: 'Sortie privée.' }, { conditions: 'Fog', recit: 'Private outing.' }],
    ]),
    insert('exports', [
      { itineraire: 1, format: 'gpx', fichier: '00000000-0000-4000-8000-00000000e001', taille_octets: 84_000, sha256: 'a'.repeat(64), genere_le: '2025-09-01T08:00:00Z' },
      { itineraire: 1, format: 'kml', fichier: '00000000-0000-4000-8000-00000000e002', taille_octets: 96_000, sha256: 'b'.repeat(64), genere_le: '2025-09-01T08:00:00Z' },
      { itineraire: 1, format: 'geojson', fichier: '00000000-0000-4000-8000-00000000e003', taille_octets: 71_000, sha256: 'c'.repeat(64), genere_le: '2025-09-01T08:00:00Z' },
      { itineraire: 3, format: 'gpx', fichier: '00000000-0000-4000-8000-00000000e004', taille_octets: 1_000, sha256: 'd'.repeat(64), genere_le: '2025-09-01T08:00:00Z' },
    ]),
  ].join('\n\n')
}

/** JSON list fields of a translation (points de vigilance, équipement) as JSON text. */
function json(row: Record<string, unknown>): Record<string, unknown> {
  const out = { ...row }
  for (const key of ['points_vigilance', 'equipement']) {
    if (Array.isArray(out[key])) out[key] = JSON.stringify(out[key])
  }
  return out
}
