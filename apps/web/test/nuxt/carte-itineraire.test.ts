import { mountSuspended } from '@nuxt/test-utils/runtime'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import CarteItineraire from '~/components/CarteItineraire.vue'
import { STYLE_IGN, STYLE_OUTDOOR } from '~/utils/fondsCarte'

// happy-dom has no WebGL: MapLibre is replaced by a recorder (see carte-ign.test.ts).
const maplibre = vi.hoisted(() => {
  const maps: Map[] = []
  const markers: Marker[] = []
  const refuseWebgl = { value: false }
  class Map {
    controls: unknown[] = []
    sources: Record<string, unknown> = {}
    layers: { id: string }[] = []
    handlers: Record<string, () => void> = {}
    remove = vi.fn()
    resize = vi.fn()
    fitBounds = vi.fn()
    constructor(public options: Record<string, unknown>) {
      if (refuseWebgl.value) throw new Error('WebGL creation failed')
      maps.push(this)
    }

    addControl(control: unknown) {
      this.controls.push(control)
    }

    on(event: string, handler: () => void) {
      this.handlers[event] = handler
    }

    addSource(id: string, source: unknown) {
      this.sources[id] = source
    }

    addLayer(layer: { id: string }) {
      this.layers.push(layer)
    }
  }
  class Marker {
    lngLat: unknown = null
    map: unknown = null
    element: HTMLElement
    constructor(options: { element: HTMLElement }) {
      this.element = options.element
      markers.push(this)
    }

    setLngLat(lngLat: unknown) {
      this.lngLat = lngLat
      return this
    }

    addTo(map: unknown) {
      this.map = map
      return this
    }

    remove() {
      this.map = null
      return this
    }
  }
  class LngLatBounds {
    points: unknown[]
    constructor(a: unknown, b: unknown) {
      this.points = [a, b]
    }

    extend(p: unknown) {
      this.points.push(p)
      return this
    }
  }
  class NavigationControl {
    constructor(public options: unknown) {}
  }
  class AttributionControl {
    constructor(public options: { compact?: boolean, customAttribution?: string }) {}
  }
  return { maps, markers, refuseWebgl, Map, Marker, LngLatBounds, NavigationControl, AttributionControl, setWorkerUrl: vi.fn() }
})

vi.mock('maplibre-gl', () => maplibre)
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/_nuxt/maplibre-gl-worker.js' }))

const observers: { callback: () => void, disconnect: () => void }[] = []
class FakeResizeObserver {
  disconnect = vi.fn()
  constructor(public callback: () => void) {
    observers.push(this)
  }

  observe() {}
}
vi.stubGlobal('ResizeObserver', FakeResizeObserver)

const props = {
  fond: 'ign' as const,
  trace: [[5.88, 44.7], [5.89, 44.75]] as [number, number][],
  reperes: [
    { nom: 'Parking', position: [5.88, 44.7] as [number, number], genre: 'depart' as const },
    { nom: 'Obiou', position: [5.89, 44.75] as [number, number], genre: 'sommet' as const, detail: '2 789 m' },
  ],
  survol: null,
  label: 'Carte de l’itinéraire',
}

describe('CarteItineraire', () => {
  beforeEach(() => {
    maplibre.maps.length = 0
    maplibre.markers.length = 0
    maplibre.refuseWebgl.value = false
    observers.length = 0
  })

  it('opens the IGN plan on the route, credited, with its trace and markers', async () => {
    const wrapper = await mountSuspended(CarteItineraire, { props })
    const map = maplibre.maps[0]!
    expect(map.options).toMatchObject({ style: STYLE_IGN, fitBoundsOptions: { padding: 40 }, attributionControl: false })
    expect((map.options.bounds as { points: unknown[] }).points).toHaveLength(6)
    expect(wrapper.find('[role="region"]').attributes('aria-label')).toBe('Carte de l’itinéraire')
    const attribution = map.controls.find((c) => c instanceof maplibre.AttributionControl)
    expect(attribution?.options).toEqual({ compact: true, customAttribution: '© IGN – Géoplateforme' })

    map.handlers.load!()
    expect(map.sources.trace).toMatchObject({ data: { geometry: { type: 'LineString', coordinates: props.trace } } })
    expect(map.layers.map((l) => l.id)).toEqual(['trace-bord', 'trace'])

    const placed = maplibre.markers.filter((m) => m.map)
    expect(placed.map((m) => [m.element.className, m.element.textContent, m.element.title])).toEqual([
      ['repere repere-depart', 'P', 'Parking'],
      ['repere repere-sommet', '▲', 'Obiou · 2 789 m'],
    ])
  })

  it('uses OpenTopoMap outside France, without the IGN credit', async () => {
    await mountSuspended(CarteItineraire, { props: { ...props, fond: 'outdoor' } })
    const map = maplibre.maps[0]!
    expect(map.options.style).toBe(STYLE_OUTDOOR)
    const attribution = map.controls.find((c) => c instanceof maplibre.AttributionControl)
    expect(attribution?.options).toEqual({ compact: true })
  })

  it('centres on the Dévoluy without anything to show, and draws no trace', async () => {
    await mountSuspended(CarteItineraire, { props: { ...props, trace: [], reperes: [] } })
    const map = maplibre.maps[0]!
    expect(map.options).toMatchObject({ center: [5.88, 44.72], zoom: 10 })
    map.handlers.load!()
    expect(map.layers).toEqual([])
    observers[0]!.callback()
    expect(map.resize).toHaveBeenCalled()
    expect(map.fitBounds).not.toHaveBeenCalled()
  })

  it('follows the size of its box, back on the route', async () => {
    await mountSuspended(CarteItineraire, { props })
    const map = maplibre.maps[0]!
    observers[0]!.callback()
    expect(map.resize).toHaveBeenCalledOnce()
    expect(map.fitBounds).toHaveBeenCalledWith(map.options.bounds, { padding: 40, animate: false })
  })

  it('moves a marker where the profile is hovered, and hides it after', async () => {
    const wrapper = await mountSuspended(CarteItineraire, { props })
    const curseur = maplibre.markers.find((m) => m.element.dataset.testid === 'curseur-carte')!
    expect(curseur.map).toBeNull()
    await wrapper.setProps({ survol: { position: [5.885, 44.72], label: '2 240 m · km 5,1' } })
    await nextTick()
    expect(curseur.lngLat).toEqual([5.885, 44.72])
    expect(curseur.map).toBe(maplibre.maps[0])
    expect(curseur.element.textContent).toBe('2 240 m · km 5,1')
    await wrapper.setProps({ survol: null })
    await nextTick()
    expect(curseur.map).toBeNull()
  })

  it('says so without breaking the page when the browser refuses WebGL, and ignores hovering', async () => {
    maplibre.refuseWebgl.value = true
    const wrapper = await mountSuspended(CarteItineraire, { props })
    expect(wrapper.text()).toContain('La carte a besoin de WebGL')
    await wrapper.setProps({ survol: { position: [5.885, 44.72], label: 'x' } })
    expect(maplibre.markers).toHaveLength(0)
  })

  it('releases the map and its observer when it leaves the page', async () => {
    const wrapper = await mountSuspended(CarteItineraire, { props })
    const map = maplibre.maps[0]!
    const observer = observers[0]!
    wrapper.unmount()
    expect(map.remove).toHaveBeenCalledOnce()
    expect(observer.disconnect).toHaveBeenCalledOnce()
    // A late resize after leaving does nothing.
    observer.callback()
    expect(map.resize).not.toHaveBeenCalled()
  })
})
