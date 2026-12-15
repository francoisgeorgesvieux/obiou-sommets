import type { Categorie, Cotation, FormatExport, Langue, TypeItineraire, TypePoi } from './types'

/** Narrow no-break space: the French thousands separator, and between a number and its unit. */
export const NNBSP = '\u202F'

const LOCALES: Record<Langue, string> = { fr: 'fr-FR', en: 'en-GB' }

/** Whole number with the thousands separator of the language: « 1 520 », « 1,520 ». */
export function formatEntier(value: number, langue: Langue = 'fr'): string {
  return new Intl.NumberFormat(LOCALES[langue], { maximumFractionDigits: 0 }).format(Math.round(value))
    .replace(/[\u00A0\u202F]/g, NNBSP)
}

/** Metres as kilometres with one decimal: « 13,8 ». */
export function formatKm(metres: number, langue: Langue = 'fr'): string {
  return new Intl.NumberFormat(LOCALES[langue], { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    .format(metres / 1000).replace(/[\u00A0\u202F]/g, NNBSP)
}

/** Minutes as « 7 h 30 », « 7 h », « 45 min ». */
export function formatDuree(minutes: number): string {
  const total = Math.round(minutes)
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m}${NNBSP}min`
  return m === 0 ? `${h}${NNBSP}h` : `${h}${NNBSP}h${NNBSP}${String(m).padStart(2, '0')}`
}

/** A time of day from the database (`06:10:00`) as « 6 h 10 ». */
export function formatHeure(time: string): string {
  const [h = '0', m = '0'] = time.split(':')
  return `${Number(h)}${NNBSP}h${NNBSP}${m.padStart(2, '0')}`
}

/** An ISO date as « 17 août 2025 ». Read as a calendar day, whatever the time zone. */
export function formatDate(iso: string, langue: Langue = 'fr'): string {
  return new Intl.DateTimeFormat(LOCALES[langue], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso.slice(0, 10)}T00:00:00Z`))
}

/** File size as « 84 Ko » (French units: octets). */
export function formatTaille(octets: number): string {
  if (octets < 1000) return `${octets}${NNBSP}o`
  if (octets < 1_000_000) return `${Math.round(octets / 1000)}${NNBSP}Ko`
  return `${(Math.round(octets / 100_000) / 10).toString().replace('.', ',')}${NNBSP}Mo`
}

/** SAC hiking scale (D2), labels of docs/05. */
export const LIBELLES_COTATION: Record<Cotation, string> = {
  T1: 'Randonnée',
  T2: 'Randonnée en montagne',
  T3: 'Randonnée en montagne exigeante',
  T4: 'Randonnée alpine',
  T5: 'Randonnée alpine exigeante',
  T6: 'Randonnée alpine difficile',
}

export const LIBELLES_CATEGORIE: Record<Categorie, string> = {
  sommet: 'Sommet',
  cotier: 'Sentier côtier',
  balade: 'Balade',
  itinerance: 'Itinérance (étape)',
}

export const LIBELLES_TYPE: Record<TypeItineraire, string> = {
  aller_retour: 'Aller-retour',
  boucle: 'Boucle',
  traversee: 'Traversée',
}

export const LIBELLES_POI: Record<TypePoi, string> = {
  refuge: 'Refuge',
  cabane: 'Cabane',
  source: 'Source',
  point_de_vue: 'Point de vue',
  passage_cle: 'Passage clé',
  danger: 'Danger',
  autre: 'Point d’intérêt',
}

export const LIBELLES_FORMAT: Record<FormatExport, string> = {
  gpx: 'GPX',
  kml: 'KML',
  geojson: 'GeoJSON',
  fit: 'FIT',
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

/**
 * Months as ranges: [6, 7, 8, 9] → « juin à septembre », [12, 1, 2] → « décembre à février »,
 * [5, 6, 9, 10] → « mai à juin, septembre à octobre ». Every month → « toute l’année ».
 */
export function formatMois(mois: readonly number[]): string {
  const set = new Set(mois.filter((m) => Number.isInteger(m) && m >= 1 && m <= 12))
  if (set.size === 0) return ''
  if (set.size === 12) return 'toute l’année'
  // Start a range on a month whose previous month is absent: handles December → January.
  const starts = [...set].filter((m) => !set.has(m === 1 ? 12 : m - 1)).sort((a, b) => a - b)
  return starts.map((start) => {
    let end = start
    while (set.has(end === 12 ? 1 : end + 1)) end = end === 12 ? 1 : end + 1
    const name = (m: number) => MOIS[m - 1] as string
    return end === start ? name(start) : `${name(start)} à ${name(end)}`
  }).join(', ')
}
