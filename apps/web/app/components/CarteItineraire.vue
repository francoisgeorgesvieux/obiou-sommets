<script setup lang="ts">
import type { LonLat, TypePoi } from '@obiou/domain'
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
// See CarteIgn.vue: the worker has to be bundled by Vite and its URL handed to MapLibre.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { attributionDuFond, styleDuFond, type Fond } from '~/utils/fondsCarte'

setWorkerUrl(workerUrl)

export interface Repere {
  nom: string
  position: LonLat
  /** `depart`, `sommet`, or the type of a point of interest. */
  genre: 'depart' | 'sommet' | TypePoi
  detail?: string
}

const props = defineProps<{
  fond: Fond
  trace: LonLat[]
  reperes: Repere[]
  /** Where the profile is hovered, with its label (« 2 240 m · km 5,1 »); null when it is not. */
  survol: { position: LonLat, label: string } | null
  label: string
}>()

const container = useTemplateRef<HTMLDivElement>('conteneur')
const indisponible = ref(false)
let map: MapLibreMap | null = null
let curseur: Marker | null = null
let curseurLabel: HTMLElement | null = null
let observateur: ResizeObserver | null = null

const SYMBOLES: Record<Repere['genre'], string> = {
  depart: 'P',
  sommet: '▲',
  refuge: '⌂',
  cabane: '⌂',
  source: '💧',
  point_de_vue: '👁',
  passage_cle: '!',
  danger: '⚠',
  autre: '•',
}

function repereElement(repere: Repere): HTMLElement {
  const element = document.createElement('div')
  element.className = `repere repere-${repere.genre}`
  element.textContent = SYMBOLES[repere.genre]
  element.title = repere.detail ? `${repere.nom} · ${repere.detail}` : repere.nom
  element.setAttribute('role', 'img')
  element.setAttribute('aria-label', element.title)
  return element
}

function bounds(points: LonLat[]): LngLatBounds | null {
  const first = points[0]
  if (!first) return null
  return points.reduce((b, p) => b.extend(p), new LngLatBounds(first, first))
}

onMounted(() => {
  if (!container.value) return
  const cadre = bounds([...props.trace, ...props.reperes.map((r) => r.position)])
  try {
    map = new MapLibreMap({
      container: container.value,
      style: styleDuFond(props.fond),
      ...(cadre ? { bounds: cadre, fitBoundsOptions: { padding: 40 } } : { center: [5.88, 44.72], zoom: 10 }),
      attributionControl: false,
    })
  }
  catch {
    // WebGL refused: the page stays readable without the map (CarteIgn.vue says the same).
    map = null
    indisponible.value = true
    return
  }
  // The map's stylesheet and the page layout may settle after the map is created (client-only
  // chunk): MapLibre only follows window resizes, so it would keep a canvas of the wrong size.
  const cadreInitial = cadre
  observateur = new ResizeObserver(() => {
    if (!map) return
    map.resize()
    if (cadreInitial) map.fitBounds(cadreInitial, { padding: 40, animate: false })
  })
  observateur.observe(container.value)
  map.addControl(new NavigationControl({ visualizePitch: false }), 'top-right')
  const attribution = attributionDuFond(props.fond)
  map.addControl(new AttributionControl({ compact: true, ...(attribution ? { customAttribution: attribution } : {}) }))

  map.on('load', () => {
    if (!map || props.trace.length < 2) return
    map.addSource('trace', {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: props.trace } },
    })
    map.addLayer({ id: 'trace-bord', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#fffdf9', 'line-width': 7 } })
    map.addLayer({ id: 'trace', type: 'line', source: 'trace', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#c62f22', 'line-width': 4 } })
  })

  for (const repere of props.reperes) {
    new Marker({ element: repereElement(repere) }).setLngLat(repere.position).addTo(map)
  }

  const element = document.createElement('div')
  element.className = 'curseur'
  element.dataset.testid = 'curseur-carte'
  curseurLabel = document.createElement('span')
  curseurLabel.className = 'curseur-label'
  element.append(curseurLabel)
  curseur = new Marker({ element })
})

watch(() => props.survol, (survol) => {
  if (!map || !curseur || !curseurLabel) return
  if (!survol) {
    curseur.remove()
    return
  }
  curseurLabel.textContent = survol.label
  curseur.setLngLat(survol.position).addTo(map)
})

onBeforeUnmount(() => {
  observateur?.disconnect()
  observateur = null
  map?.remove()
  map = null
})
</script>

<template>
  <div
    ref="conteneur"
    class="carte"
    role="region"
    :aria-label="label"
  >
    <p
      v-if="indisponible"
      class="indisponible"
    >
      La carte a besoin de WebGL, que ce navigateur n'autorise pas. Le reste de la fiche fonctionne.
    </p>
  </div>
</template>

<style scoped>
.carte {
  position: absolute;
  inset: 0;
}

.indisponible {
  position: absolute;
  inset: auto 16px 16px;
  margin: 0;
  text-align: center;
  font-size: 14px;
  color: var(--pierre);
}

.carte :deep(.repere) {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 2px solid var(--surface);
  border-radius: 999px;
  background: var(--ardoise);
  color: var(--surface);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  box-shadow: 0 1px 3px rgb(31 42 46 / 35%);
}

.carte :deep(.repere-depart) {
  border-radius: 6px;
  background: #2b6a8f;
}

.carte :deep(.repere-sommet) {
  background: var(--alpage);
}

.carte :deep(.repere-source) {
  background: #2b6a8f;
}

.carte :deep(.repere-danger) {
  background: var(--alerte);
}

.carte :deep(.curseur) {
  width: 16px;
  height: 16px;
  border: 3px solid var(--surface);
  border-radius: 999px;
  background: var(--orange);
  box-shadow: 0 0 0 4px rgb(193 74 29 / 25%);
}

.carte :deep(.curseur-label) {
  position: absolute;
  left: 22px;
  top: -6px;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--ardoise);
  color: var(--surface);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
