import type postgres from 'postgres'
import {
  altitudeAt,
  type Cotation,
  type Etape,
  type Export,
  type FormatExport,
  type ItineraireFiche,
  type ItineraireResume,
  type Langue,
  type Lien,
  type LonLat,
  type PointDepart,
  type Poi,
  type ProfilPoint,
  type Sortie,
  type TypeItineraire,
  type TypePoi,
} from '@obiou/domain'

/**
 * Waits before each new try to reach the database. The database sleeps when idle (Railway
 * serverless) and wakes on the first connection, which is refused or times out until it is up:
 * measured on staging on 2026-12-15, a page read right after the wake-up failed in 500.
 */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000]
const WAKING = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'CONNECT_TIMEOUT', 'CONNECTION_CLOSED', 'CONNECTION_ENDED', '57P03'])

/** A database still waking up (connection refused or timed out, « the database system is starting up »). */
export function isWaking(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' && WAKING.has(code)
}

/**
 * Reads the public site model (views of apps/cms/db/views.sql), never the tables: every query runs
 * in a read-only transaction under the `site_lecture` role, which may read the views and nothing
 * else. The role is set per transaction rather than per connection: if it were missing (a cms not
 * yet redeployed), only these pages fail, not the healthcheck. A database still waking up is tried
 * again, about 15 s in all; any other error is not.
 */
export async function lirePublic<T>(
  db: postgres.Sql,
  read: (tx: postgres.TransactionSql) => Promise<T>,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await (db.begin('read only', async (tx) => {
        await tx`set local role site_lecture`
        return read(tx)
      }) as Promise<T>)
    }
    catch (error) {
      const delay = RETRY_DELAYS_MS[attempt]
      if (delay === undefined || !isWaking(error)) throw error
      await wait(delay)
    }
  }
}

/** Where the site serves an export: a stable address, whatever stores the file. */
export const exportUrl = (slug: string, format: FormatExport) => `/itineraires/${slug}/trace.${format}`

interface ItineraireRow {
  id: number
  slug: string
  nom: string
  description: string | null
  points_vigilance: unknown
  equipement: unknown
  reglementation: string | null
  categorie: ItineraireFiche['categorie']
  type: ItineraireFiche['type']
  cotation: ItineraireFiche['cotation']
  region_id: number | null
  pays: string | null
  fond_carte: string
  point_depart_id: number | null
  point_arrivee_id: number | null
  mois_praticables: unknown
  reservation_requise: boolean
  transport_commun: boolean
  distance_m: number | null
  denivele_pos_m: number | null
  denivele_neg_m: number | null
  altitude_min_m: number | null
  altitude_max_m: number | null
  duree_min: number | null
  effort_km: string | null
  profil: unknown
  trace: { coordinates?: unknown } | null
  verifie_le: Date | null
}

interface RegionRow { id: number; slug: string; nom: string | null; niveau: string; parent_slug: string | null; parent_nom: string | null }
interface SommetRow { sommet_id: number; slug: string; nom: string; nom_local: string | null; altitude_m: number | null; lon: number | null; lat: number | null }
interface PointRow { id: number; nom: string | null; altitude_m: number | null; commune: string | null; acces_routier: string | null; parking: string | null; transport_commun: string | null; lon: number | null; lat: number | null }
interface EtapeRow { ordre: number; titre: string; texte: string | null; distance_debut_m: number | null; distance_fin_m: number | null }
interface PoiRow { nom: string; type: TypePoi; description: string | null; altitude_m: number | null; distance_m: number | null; lien: string | null; lon: number; lat: number }
interface SortieRow { date: Date; heure_depart: string | null; duree_marche_min: number | null; conditions: string | null; recit: string | null }
interface ExportRow { format: FormatExport; taille_octets: number | null }
interface AutreRow { slug: string; nom: string; type: TypeItineraire; cotation: Cotation; distance_m: number | null; denivele_pos_m: number | null; duree_min: number | null }

/** A JSON list of strings or numbers from Directus, whatever was stored (null, a string, junk). */
function liste<T extends string | number>(value: unknown, type: 'string' | 'number'): T[] {
  const parsed = typeof value === 'string' ? safeJson(value) : value
  return Array.isArray(parsed) ? parsed.filter((item): item is T => typeof item === type) : []
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  }
  catch {
    return null
  }
}

function profil(value: unknown): ProfilPoint[] {
  return (Array.isArray(value) ? value : [])
    .filter((p): p is ProfilPoint => typeof p?.d === 'number' && typeof p?.z === 'number')
}

function trace(value: ItineraireRow['trace']): LonLat[] {
  const coordinates = value?.coordinates
  return Array.isArray(coordinates)
    ? coordinates.filter((c): c is LonLat => Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number')
      .map((c) => [c[0], c[1]])
    : []
}

const isoDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null)
const lonLat = (row: { lon: number | null; lat: number | null }): LonLat | null =>
  row.lon === null || row.lat === null ? null : [row.lon, row.lat]

function point(row: PointRow | undefined): PointDepart | null {
  if (!row) return null
  return {
    nom: row.nom,
    altitudeM: row.altitude_m,
    commune: row.commune,
    accesRoutier: row.acces_routier,
    parking: row.parking,
    transportCommun: row.transport_commun,
    position: lonLat(row),
  }
}

/** The full page of a published route in one language, or null (unknown, draft, not translated). */
export async function lireItineraire(db: postgres.Sql, slug: string, langue: Langue): Promise<ItineraireFiche | null> {
  return lirePublic(db, async (tx) => {
    const [it] = await tx<ItineraireRow[]>`
      select id, slug, nom, description, points_vigilance, equipement, reglementation, categorie, type, cotation,
        region_id, pays, fond_carte, point_depart_id, point_arrivee_id, mois_praticables, reservation_requise,
        transport_commun, distance_m, denivele_pos_m, denivele_neg_m, altitude_min_m, altitude_max_m, duree_min,
        effort_km, profil, public.st_asgeojson(trace, 6)::json as trace, verifie_le
      from site.public_itineraires
      where slug = ${slug} and langue = ${langue}`
    if (!it) return null

    const regions = await tx<RegionRow[]>`
      select r.id, r.slug, r.nom, r.niveau, z.slug as parent_slug, z.nom as parent_nom
      from site.public_regions r
      left join site.public_regions z on z.id = r.parent_id and z.langue = r.langue
      where r.id = ${it.region_id} and r.langue = ${langue}`
    const sommets = await tx<SommetRow[]>`
      select sommet_id, slug, nom, nom_local, altitude_m, public.st_x(position) as lon, public.st_y(position) as lat
      from site.public_itineraires_sommets
      where itineraire_id = ${it.id}
      order by ordre`
    const points = await tx<PointRow[]>`
      select id, nom, altitude_m, commune, acces_routier, parking, transport_commun,
        public.st_x(position) as lon, public.st_y(position) as lat
      from site.public_points_depart
      where id in (${it.point_depart_id}, ${it.point_arrivee_id}) and langue = ${langue}`
    const etapes = await tx<EtapeRow[]>`
      select ordre, titre, texte, distance_debut_m, distance_fin_m
      from site.public_etapes
      where itineraire_id = ${it.id} and langue = ${langue}
      order by ordre`
    const poi = await tx<PoiRow[]>`
      select nom, type, description, altitude_m, distance_m, lien, public.st_x(position) as lon, public.st_y(position) as lat
      from site.public_itineraires_poi
      where itineraire_id = ${it.id} and langue = ${langue}
      order by distance_m nulls last, nom`
    const [sortie] = await tx<SortieRow[]>`
      select date, heure_depart::text as heure_depart, duree_marche_min, conditions, recit
      from site.public_sorties
      where itineraire_id = ${it.id} and langue = ${langue}
      order by date desc, id desc
      limit 1`
    const exports = await tx<ExportRow[]>`
      select format, taille_octets from site.public_exports
      where itineraire_id = ${it.id}
      order by array_position(array['gpx', 'kml', 'geojson', 'fit']::varchar[], format)`
    const premier = sommets[0]
    const autres = premier
      ? await tx<AutreRow[]>`
          select i.slug, i.nom, i.type, i.cotation, i.distance_m, i.denivele_pos_m, i.duree_min
          from site.public_itineraires i
          join site.public_itineraires_sommets s on s.itineraire_id = i.id
          where s.sommet_id = ${premier.sommet_id} and i.langue = ${langue} and i.id <> ${it.id}
          order by i.nom`
      : []

    const profilPoints = profil(it.profil)
    const altitude = (d: number | null) => {
      const z = d === null ? null : altitudeAt(profilPoints, d)
      return z === null ? null : Math.round(z)
    }
    const region = regions[0]
    const lien = (slugValue: string | null, nom: string | null): Lien | null =>
      slugValue && nom ? { slug: slugValue, nom } : null

    return {
      slug: it.slug,
      langue,
      nom: it.nom,
      description: it.description,
      pointsVigilance: liste<string>(it.points_vigilance, 'string'),
      equipement: liste<string>(it.equipement, 'string'),
      reglementation: it.reglementation,
      categorie: it.categorie,
      type: it.type,
      cotation: it.cotation,
      pays: it.pays,
      fondCarte: it.fond_carte === 'ign' ? 'ign' : 'outdoor',
      moisPraticables: liste<number>(it.mois_praticables, 'number'),
      reservationRequise: it.reservation_requise,
      transportCommun: it.transport_commun,
      stats: {
        distanceM: it.distance_m,
        denivelePosM: it.denivele_pos_m,
        deniveleNegM: it.denivele_neg_m,
        altitudeMinM: it.altitude_min_m,
        altitudeMaxM: it.altitude_max_m,
        dureeMin: it.duree_min,
        effortKm: it.effort_km === null ? null : Number(it.effort_km),
      },
      profil: profilPoints,
      trace: trace(it.trace),
      verifieLe: isoDate(it.verifie_le),
      zone: region?.niveau === 'zone' ? lien(region.slug, region.nom) : lien(region?.parent_slug ?? null, region?.parent_nom ?? null),
      massif: region?.niveau === 'massif' ? lien(region.slug, region.nom) : null,
      sommets: sommets.map((s) => ({ slug: s.slug, nom: s.nom, nomLocal: s.nom_local, altitudeM: s.altitude_m, position: lonLat(s) })),
      depart: point(points.find((p) => p.id === it.point_depart_id)),
      arrivee: it.point_arrivee_id === it.point_depart_id ? null : point(points.find((p) => p.id === it.point_arrivee_id)),
      etapes: etapes.map((e): Etape => ({
        ordre: e.ordre,
        titre: e.titre,
        texte: e.texte,
        debutM: e.distance_debut_m,
        finM: e.distance_fin_m,
        altitudeDebutM: altitude(e.distance_debut_m),
        altitudeFinM: altitude(e.distance_fin_m),
      })),
      poi: poi.map((p): Poi => ({
        nom: p.nom,
        type: p.type,
        description: p.description,
        altitudeM: p.altitude_m,
        distanceM: p.distance_m,
        lien: p.lien,
        position: [p.lon, p.lat],
      })),
      sortie: sortie
        ? ({
            date: isoDate(sortie.date) as string,
            heureDepart: sortie.heure_depart,
            dureeMarcheMin: sortie.duree_marche_min,
            conditions: sortie.conditions,
            recit: sortie.recit,
          } satisfies Sortie)
        : null,
      exports: exports.map((x): Export => ({ format: x.format, tailleOctets: x.taille_octets, url: exportUrl(it.slug, x.format) })),
      autres: autres.map((a): ItineraireResume => ({
        slug: a.slug,
        nom: a.nom,
        type: a.type,
        cotation: a.cotation,
        distanceM: a.distance_m,
        denivelePosM: a.denivele_pos_m,
        dureeMin: a.duree_min,
      })),
    }
  })
}

/** The Directus file behind a route's export, by the route's slug in any language. */
export async function lireExport(db: postgres.Sql, slug: string, format: FormatExport): Promise<string | null> {
  return lirePublic(db, async (tx) => {
    const [row] = await tx<{ fichier: string }[]>`
      select x.fichier from site.public_exports x
      where x.format = ${format}
        and x.itineraire_id in (select id from site.public_itineraires where slug = ${slug})
      limit 1`
    return row?.fichier ?? null
  })
}
