/**
 * What the public read model returns (docs/05 « Ce qui est public », views in apps/cms/db/views.sql),
 * shaped for the pages and, later, the public MCP. Distances and altitudes in metres, durations in
 * minutes, dates as ISO strings (`2025-08-17`), coordinates as `[longitude, latitude]` (WGS 84).
 */

export const LANGUES = ['fr', 'en'] as const
export type Langue = (typeof LANGUES)[number]

export const COTATIONS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6'] as const
export type Cotation = (typeof COTATIONS)[number]

export const CATEGORIES = ['sommet', 'cotier', 'balade', 'itinerance'] as const
export type Categorie = (typeof CATEGORIES)[number]

export const TYPES_ITINERAIRE = ['aller_retour', 'boucle', 'traversee'] as const
export type TypeItineraire = (typeof TYPES_ITINERAIRE)[number]

export const TYPES_POI = ['refuge', 'cabane', 'source', 'point_de_vue', 'passage_cle', 'danger', 'autre'] as const
export type TypePoi = (typeof TYPES_POI)[number]

export const FORMATS_EXPORT = ['gpx', 'kml', 'geojson', 'fit'] as const
export type FormatExport = (typeof FORMATS_EXPORT)[number]

/** The base map, resolved by the view: IGN in France, an outdoor map elsewhere (D9). */
export type FondCarte = 'ign' | 'outdoor'

export type LonLat = [lon: number, lat: number]

/** One sample of the elevation profile: distance walked and altitude, in metres. */
export interface ProfilPoint {
  d: number
  z: number
}

export interface Lien {
  slug: string
  nom: string
}

export interface SommetResume extends Lien {
  nomLocal: string | null
  altitudeM: number | null
  position: LonLat | null
}

export interface PointDepart {
  nom: string | null
  altitudeM: number | null
  commune: string | null
  accesRoutier: string | null
  parking: string | null
  transportCommun: string | null
  position: LonLat | null
}

export interface Etape {
  ordre: number
  titre: string
  texte: string | null
  debutM: number | null
  finM: number | null
  altitudeDebutM: number | null
  altitudeFinM: number | null
}

export interface Poi {
  nom: string
  type: TypePoi
  description: string | null
  altitudeM: number | null
  distanceM: number | null
  lien: string | null
  position: LonLat
}

export interface Sortie {
  date: string
  heureDepart: string | null
  dureeMarcheMin: number | null
  conditions: string | null
  recit: string | null
}

export interface Export {
  format: FormatExport
  tailleOctets: number | null
  /** Where the site serves it: `/itineraires/<slug>/trace.<format>`. */
  url: string
}

export interface Statistiques {
  distanceM: number | null
  denivelePosM: number | null
  deniveleNegM: number | null
  altitudeMinM: number | null
  altitudeMaxM: number | null
  /** Owner's correction if any, otherwise DIN 33466. */
  dureeMin: number | null
  effortKm: number | null
}

export interface ItineraireResume extends Lien {
  type: TypeItineraire
  cotation: Cotation
  distanceM: number | null
  denivelePosM: number | null
  dureeMin: number | null
}

export interface ItineraireFiche {
  slug: string
  langue: Langue
  nom: string
  description: string | null
  pointsVigilance: string[]
  equipement: string[]
  reglementation: string | null
  categorie: Categorie | null
  type: TypeItineraire | null
  cotation: Cotation | null
  pays: string | null
  fondCarte: FondCarte
  moisPraticables: number[]
  reservationRequise: boolean
  transportCommun: boolean
  stats: Statistiques
  profil: ProfilPoint[]
  trace: LonLat[]
  /** Most recent of the last public outing and the manual check. */
  verifieLe: string | null
  /** Zone › massif, from the route or its first summit. */
  zone: Lien | null
  massif: Lien | null
  sommets: SommetResume[]
  depart: PointDepart | null
  arrivee: PointDepart | null
  etapes: Etape[]
  poi: Poi[]
  /** The most recent public outing. */
  sortie: Sortie | null
  exports: Export[]
  /** The other published routes to the first summit. */
  autres: ItineraireResume[]
}
