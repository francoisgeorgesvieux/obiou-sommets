import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import ErrorPage from '~/error.vue'
import { STYLE_IGN, STYLE_OUTDOOR, attributionDuFond, styleDuFond } from '~/utils/fondsCarte'
import { markdown, texteBrut } from '~/utils/markdown'

describe('error page', () => {
  it('says a page does not exist on a 404', async () => {
    const wrapper = await mountSuspended(ErrorPage, { props: { error: { statusCode: 404 } as never } })
    expect(wrapper.find('h1').text()).toBe('Cette page n’existe pas')
    expect(wrapper.text()).toContain('n’est plus publié')
    expect(wrapper.find('a').text()).toBe('Retour à la carte')
  })

  it('asks to try again on another error', async () => {
    const wrapper = await mountSuspended(ErrorPage, { props: { error: { statusCode: 503 } as never } })
    expect(wrapper.find('h1').text()).toBe('La page n’a pas pu s’afficher')
    await wrapper.find('a').trigger('click')
  })
})

describe('markdown', () => {
  it('renders Markdown and escapes raw HTML', () => {
    expect(markdown('**gras**')).toBe('<p><strong>gras</strong></p>\n')
    expect(markdown('<script>alert(1)</script>')).not.toContain('<script>')
    expect(markdown(null)).toBe('')
    expect(markdown('')).toBe('')
  })

  it('opens outside links elsewhere, and keeps local ones', () => {
    expect(markdown('[site](https://example.org)')).toContain('rel="noopener noreferrer" target="_blank"')
    expect(markdown('[guide](/guides/cotations)')).not.toContain('target')
  })

  it('reduces Markdown to plain text for a description', () => {
    expect(texteBrut('Une **boucle** [ici](https://x.org) ![photo](a.jpg)\n# Titre')).toBe('Une boucle ici Titre')
    expect(texteBrut('a'.repeat(200))).toHaveLength(160)
    expect(texteBrut('a'.repeat(200)).endsWith('…')).toBe(true)
    expect(texteBrut(undefined)).toBe('')
  })
})

describe('base maps', () => {
  it('picks IGN in France and OpenTopoMap elsewhere', () => {
    expect(styleDuFond('ign')).toBe(STYLE_IGN)
    expect(styleDuFond('outdoor')).toBe(STYLE_OUTDOOR)
    expect(attributionDuFond('ign')).toBe('© IGN – Géoplateforme')
    expect(attributionDuFond('outdoor')).toBeUndefined()
  })
})
