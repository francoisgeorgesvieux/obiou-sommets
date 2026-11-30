import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ProfilAltimetrique from '~/components/ProfilAltimetrique.vue'

const profil = [{ d: 0, z: 1269 }, { d: 5000, z: 2789 }, { d: 10_000, z: 1269 }]
const text = (s: string) => s.replaceAll(' ', ' ')

async function mountProfil(points = profil) {
  const wrapper = await mountSuspended(ProfilAltimetrique, { props: { profil: points } })
  const zone = wrapper.find('[data-testid="profil-zone"]')
  // happy-dom lays nothing out: give the zone a size.
  zone.element.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 160, right: 500, bottom: 160, x: 100, y: 0, toJSON: () => ({}) })
  return { wrapper, zone }
}

describe('ProfilAltimetrique', () => {
  it('draws the line and the area, with round graduations', async () => {
    const { wrapper } = await mountProfil()
    expect(wrapper.find('.ligne').attributes('d')).toMatch(/^M0\.0,[\d.]+L400\.0,[\d.]+L800\.0,[\d.]+$/)
    expect(wrapper.find('.aire').attributes('d')).toMatch(/L800,200L0,200Z$/)
    expect(wrapper.findAll('.axe-z span').map((s) => text(s.text()))).toEqual(['1 500', '2 000', '2 500', '3 000'])
    expect(wrapper.findAll('.axe-d span').map((s) => text(s.text()))).toEqual(['0 km', '2 km', '4 km', '6 km', '8 km', '10 km'])
  })

  it('writes half kilometres on a short route, and never goes below sea level for a flat one', async () => {
    const { wrapper } = await mountProfil([{ d: 0, z: 12 }, { d: 2500, z: 30 }])
    expect(wrapper.findAll('.axe-d span').map((s) => text(s.text()))).toEqual(['0 km', '0,5 km', '1 km', '1,5 km', '2 km', '2,5 km'])
    expect(text(wrapper.findAll('.axe-z span')[0]!.text())).toBe('0')
  })

  it('reports the hovered distance, with altitude and kilometre', async () => {
    const { wrapper, zone } = await mountProfil()
    await zone.trigger('pointermove', { clientX: 300 })
    expect(wrapper.emitted('survol')).toEqual([[5000]])
    expect(text(wrapper.find('[data-testid="profil-valeur"]').text())).toBe('2 789 m · km 5,0')
    expect(wrapper.find('.verticale').attributes('style')).toContain('left: 50%')
    await zone.trigger('pointerdown', { clientX: 0 })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([0])
    await zone.trigger('pointerleave')
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([null])
    expect(wrapper.find('.verticale').exists()).toBe(false)
  })

  it('walks the profile with the keyboard', async () => {
    const { wrapper, zone } = await mountProfil()
    await zone.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([200])
    await zone.trigger('keydown', { key: 'ArrowLeft' })
    await zone.trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([0])
    await zone.trigger('keydown', { key: 'End' })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([10_000])
    await zone.trigger('keydown', { key: 'Home' })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([0])
    await zone.trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([null])
    const before = wrapper.emitted('survol')!.length
    await zone.trigger('keydown', { key: 'a' })
    expect(wrapper.emitted('survol')!.length).toBe(before)
    await zone.trigger('blur')
    expect(wrapper.emitted('survol')!.at(-1)).toEqual([null])
  })

  it('stays still on an empty profile or a zone without size', async () => {
    const { wrapper, zone } = await mountProfil([])
    await zone.trigger('pointermove', { clientX: 300 })
    await zone.trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('survol')).toBeUndefined()
    expect(wrapper.find('.aire').attributes('d')).toBe('')
    expect(wrapper.findAll('.axe-d span')).toHaveLength(0)

    const sansTaille = await mountProfil()
    sansTaille.zone.element.getBoundingClientRect = () => ({ left: 0, width: 0, top: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) })
    await sansTaille.zone.trigger('pointermove', { clientX: 300 })
    expect(sansTaille.wrapper.emitted('survol')).toBeUndefined()
  })
})
