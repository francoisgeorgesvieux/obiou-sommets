import type { ItineraireFiche } from '@obiou/domain'
import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { setResponseStatus } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearError, clearNuxtData, useError } from '#app'
import Fiche from '~/pages/itineraires/[slug].vue'
import { ficheComplete, ficheMinimale } from './fiche.fixture'

// The map needs WebGL and the profile is tested on its own: stand-ins that show what the page
// hands them, and let the test hover the profile.
const carte = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }))
mockComponent('CarteItineraire', async () => {
  const { defineComponent, h } = await import('vue')
  return defineComponent({
    props: ['fond', 'trace', 'reperes', 'survol', 'label'],
    setup(props) {
      return () => {
        carte.props = { ...props }
        return h('div', { 'data-test': 'carte' }, props.survol ? (props.survol as { label: string }).label : '')
      }
    },
  })
})
mockComponent('ProfilAltimetrique', async () => {
  const { defineComponent, h } = await import('vue')
  return defineComponent({
    props: ['profil'],
    emits: ['survol'],
    setup(_props, { emit }) {
      return () => h('div', { 'data-test': 'profil' }, [
        h('button', { 'data-test': 'survoler', onClick: () => emit('survol', 6900) }),
        h('button', { 'data-test': 'quitter', onClick: () => emit('survol', null) }),
      ])
    },
  })
})

let answer: { status: number, body: unknown } = { status: 200, body: ficheComplete() }
registerEndpoint('/api/itineraires/boucle-d-essai', (event) => {
  setResponseStatus(event, answer.status)
  return answer.body
})

async function mountFiche(body: ItineraireFiche | Record<string, unknown>, status = 200) {
  answer = { status, body }
  return mountSuspended(Fiche, { route: '/itineraires/boucle-d-essai' })
}

const text = (s: string) => s.replaceAll(' ', ' ').replace(/\s+/g, ' ')

describe('route page', () => {
  afterEach(() => clearNuxtData())

  it('shows the header: breadcrumb, summit, title and badges', async () => {
    const wrapper = await mountFiche(ficheComplete())
    expect(wrapper.findAll('.fil li').map((li) => li.text())).toEqual(['Carte', 'Alpes', 'Dévoluy', 'Obiou', "Boucle d'essai"])
    expect(text(wrapper.find('.sommet').text())).toContain('Obiou · 2 789 m')
    expect(wrapper.find('h1').text()).toBe("Boucle d'essai")
    expect(text(wrapper.find('[data-testid="cotation"]').text())).toBe('T3 Randonnée en montagne exigeante · 29 km-effort')
    const pastilles = wrapper.findAll('.entete .pastille').map((p) => text(p.text()))
    expect(pastilles).toEqual([
      'T3 Randonnée en montagne exigeante · 29 km-effort', 'Sommet', 'Boucle', 'Ma sortie du 17 août 2025', 'Réservation requise',
    ])
  })

  it('shows the six figures', async () => {
    const wrapper = await mountFiche(ficheComplete())
    expect(wrapper.findAll('.chiffre').map((c) => text(c.text()))).toEqual([
      'Distance13,8 km', 'Dénivelé +1 520 m', 'Dénivelé −1 520 m', 'Durée estimée7 h 30', 'Alt. min1 269 m', 'Alt. max2 789 m',
    ])
  })

  it('hands the map its base, trace and markers, and follows the profile', async () => {
    const wrapper = await mountFiche(ficheComplete())
    expect(carte.props).toMatchObject({ fond: 'ign', label: "Carte de l’itinéraire Boucle d'essai", survol: null })
    expect((carte.props!.reperes as { genre: string, nom: string, detail?: string }[]).map((r) => [r.genre, r.nom, r.detail])).toEqual([
      ['depart', 'Parking', undefined],
      ['sommet', 'Obiou', '2 789 m'],
      ['cabane', 'Cabane', 'km 2,8'],
      ['point_de_vue', 'Belvédère', undefined],
    ])
    await wrapper.find('[data-test="survoler"]').trigger('click')
    expect(text(wrapper.find('[data-test="carte"]').text())).toBe('2 789 m · km 6,9')
    expect((carte.props!.survol as { position: number[] }).position[1]).toBeCloseTo(44.75, 2)
    await wrapper.find('[data-test="quitter"]').trigger('click')
    expect(carte.props!.survol).toBeNull()
  })

  it('renders the text: description, stages, vigilance, equipment, water, season', async () => {
    const wrapper = await mountFiche(ficheComplete())
    expect(wrapper.find('.description').html()).toContain('<strong>boucle</strong>')
    const etapes = wrapper.findAll('.etape')
    expect(etapes).toHaveLength(2)
    expect(text(etapes[0]!.find('.etape-detail').text())).toBe('km 0,0–2,8 · 1 269 → 1 640 m')
    expect(etapes[1]!.find('.etape-detail').exists()).toBe(false)
    expect(wrapper.find('.vigilance').text()).toContain('Pas exposé au km 6')
    expect(wrapper.findAll('.puces li').map((li) => li.text())).toEqual(['Bâtons', '2 L d’eau'])
    expect(text(wrapper.find('.duo').text())).toContain('Cabane · km 2,8 · Non gardée')
    expect(wrapper.find('.duo').text()).not.toContain('Belvédère')
    expect(wrapper.find('.reglementation').text()).toContain('Praticable de juin à août.')
    expect(wrapper.find('.reglementation').text()).toContain('Chiens en laisse.')
    expect(wrapper.find('.avertissement').text()).toContain('pas un topo officiel')
  })

  it('offers downloads, access, the outing and the other routes', async () => {
    const wrapper = await mountFiche(ficheComplete())
    expect(wrapper.find('[data-testid="telecharger"]').attributes('href')).toBe('/itineraires/boucle-d-essai/trace.gpx')
    expect(wrapper.findAll('.formats a').map((a) => text(a.text()))).toEqual(['GPX · 84 Ko', 'KML'])
    const acces = text(wrapper.find('.acces').text())
    expect(acces).toContain('Parking · 1 269 m')
    expect(acces).toContain('Village')
    expect(acces).toContain('Transports en commun')
    expect(acces).toContain('Arrivée : Gare')
    const sortie = text(wrapper.find('.sortie').text())
    expect(sortie).toContain('17 août 2025')
    expect(sortie).toContain('Départ 6 h 10')
    expect(sortie).toContain('6 h 50 de marche')
    expect(sortie).toContain('Ciel dégagé')
    expect(sortie).toContain('Départ à la frontale.')
    expect(text(wrapper.find('.autres').text())).toContain('Autres itinéraires vers Obiou')
    expect(wrapper.find('.autres a').text()).toBe('Variante')
    expect(text(wrapper.find('.autres li span').text())).toBe('T4 · Aller-retour · 5,0 km · 900 m D+ · 5 h')
  })

  it('leaves out every empty section', async () => {
    const wrapper = await mountFiche(ficheMinimale())
    expect(wrapper.find('h1').text()).toBe("Boucle d'essai")
    for (const selector of ['.sommet', '.chiffres', '.description', '.etapes', '.vigilance', '.duo', '.reglementation', '.telecharger', '.acces', '.sortie', '.autres', '[data-test="profil"]']) {
      expect(wrapper.find(selector).exists(), selector).toBe(false)
    }
    expect(wrapper.findAll('.entete .pastille')).toHaveLength(0)
    expect(wrapper.findAll('.fil li').map((li) => li.text())).toEqual(['Carte', "Boucle d'essai"])
    expect(carte.props).toMatchObject({ reperes: [] })
  })

  it('says when it was checked without an outing, and shows partial figures and summits', async () => {
    const fiche = ficheMinimale()
    const wrapper = await mountFiche({
      ...fiche,
      verifieLe: '2025-06-01',
      stats: { ...fiche.stats, distanceM: 5000 },
      sommets: [{ slug: 'hallasan', nom: 'Hallasan', nomLocal: '한라산', altitudeM: null, position: null }],
      equipement: ['Gourde'],
      moisPraticables: [5],
      depart: { nom: null, altitudeM: null, commune: null, accesRoutier: 'Route', parking: null, transportCommun: null, position: null },
      sortie: { date: '2025-08-17', heureDepart: null, dureeMarcheMin: null, conditions: null, recit: null },
      autres: [{ slug: 'a', nom: 'A', type: 'boucle', cotation: 'T1', distanceM: null, denivelePosM: null, dureeMin: null }],
    })
    expect(text(wrapper.find('.sommet').text())).toBe('▲ Hallasan (한라산)')
    expect(wrapper.findAll('.chiffre')).toHaveLength(1)
    expect(wrapper.find('.duo').text()).toContain('Gourde')
    expect(wrapper.find('.reglementation').text()).toContain('Praticable de mai.')
    expect(wrapper.find('.acces h3').exists()).toBe(false)
    expect(wrapper.find('.acces').text()).toContain('Par la route')
    expect(wrapper.findAll('.sortie .pastille')).toHaveLength(0)
    expect(text(wrapper.find('.autres li span').text())).toBe('T1 · Boucle')
    expect(carte.props).toMatchObject({ reperes: [] })
  })

  it('shows the check date when there is no outing', async () => {
    const wrapper = await mountFiche({ ...ficheMinimale(), verifieLe: '2025-06-01' })
    expect(wrapper.find('.entete .pastille').text()).toBe('Vérifié le 1 juin 2025')
  })

  it('does not follow the profile without a trace', async () => {
    const wrapper = await mountFiche({ ...ficheComplete(), trace: [] })
    await wrapper.find('[data-test="survoler"]').trigger('click')
    expect(carte.props!.survol).toBeNull()
  })

  it('stops on a 404 from the API, with the error page', async () => {
    const wrapper = await mountFiche({ message: 'Itinéraire introuvable' }, 404)
    await vi.waitFor(() => expect(useError().value).toMatchObject({ statusCode: 404, message: 'Itinéraire introuvable', fatal: true }))
    expect(wrapper.find('main').exists()).toBe(false)
    await clearError()
  })

  it('stops on another error from the API', async () => {
    await mountFiche({ message: 'Base indisponible' }, 503)
    await vi.waitFor(() => expect(useError().value).toMatchObject({ statusCode: 503, message: 'Fiche indisponible' }))
    await clearError()
  })
})
