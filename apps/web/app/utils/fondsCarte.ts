import type { StyleSpecification } from 'maplibre-gl'

/** The IGN plan (Géoplateforme), in France. */
export const STYLE_IGN = 'https://data.geopf.fr/annexes/ressources/vectorTiles/styles/PLAN.IGN/standard.json'

/**
 * Outside France, OpenTopoMap until MapTiler arrives with feature 5 (D9: MapTiler, OpenTopoMap as
 * fallback). Raster tiles, no glyphs: nothing in our layers needs a font.
 */
export const STYLE_OUTDOOR: StyleSpecification = {
  version: 8,
  sources: {
    opentopomap: {
      type: 'raster',
      tiles: ['a', 'b', 'c'].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
      tileSize: 256,
      maxzoom: 17,
      attribution: '© OpenStreetMap contributors, SRTM · © OpenTopoMap (CC-BY-SA)',
    },
  },
  layers: [{ id: 'opentopomap', type: 'raster', source: 'opentopomap' }],
}

export type Fond = 'ign' | 'outdoor'

export function styleDuFond(fond: Fond): string | StyleSpecification {
  return fond === 'ign' ? STYLE_IGN : STYLE_OUTDOOR
}

/** Attribution shown on the map, next to the style's own. */
export function attributionDuFond(fond: Fond): string | undefined {
  return fond === 'ign' ? '© IGN – Géoplateforme' : undefined
}
