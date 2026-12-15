import { describe, expect, it, vi } from 'vitest'
import fiche from '../../server/api/itineraires/[slug].get'
import telechargement from '../../server/routes/itineraires/[slug]/[fichier].get'
import { fetchRoute, runtimeConfig } from './nitro'

// The routes read their parameters from the router: serve them under their real path pattern.
import { createApp, createRouter, toWebHandler, type EventHandler } from 'h3'

function serve(path: string, handler: EventHandler, url: string) {
  const app = createApp()
  app.use(createRouter().get(path, handler))
  return toWebHandler(app)(new Request(new URL(url, 'http://localhost')))
}

describe('/api/itineraires/:slug', () => {
  const get = (url: string) => serve('/api/itineraires/:slug', fiche, url)

  it('answers 503 without a database', async () => {
    vi.stubGlobal('useDb', () => null)
    expect((await get('/api/itineraires/x')).status).toBe(503)
  })

  it('answers 404 for a route it cannot read', async () => {
    vi.stubGlobal('useDb', () => ({}))
    vi.stubGlobal('lireItineraire', vi.fn(async () => null))
    expect((await get('/api/itineraires/x')).status).toBe(404)
  })

  it('returns the page in the asked language, French otherwise', async () => {
    const db = {}
    const lire = vi.fn(async (_db: unknown, slug: string, langue: string) => ({ slug, langue }))
    vi.stubGlobal('useDb', () => db)
    vi.stubGlobal('lireItineraire', lire)
    expect(await (await get('/api/itineraires/col?langue=en')).json()).toEqual({ slug: 'col', langue: 'en' })
    expect(await (await get('/api/itineraires/col?langue=xx')).json()).toEqual({ slug: 'col', langue: 'fr' })
    expect(lire).toHaveBeenCalledWith(db, 'col', 'fr')
  })

  it('is not served without its parameter', async () => {
    vi.stubGlobal('useDb', () => null)
    expect((await fetchRoute(fiche, '/api/itineraires/')).status).toBe(503)
  })
})

describe('/itineraires/:slug/trace.:format', () => {
  const get = (url: string) => serve('/itineraires/:slug/:fichier', telechargement, url)

  it('sends the browser to the file Directus serves', async () => {
    runtimeConfig.cmsUrl = 'https://admin.example.test/'
    vi.stubGlobal('useDb', () => ({}))
    const lire = vi.fn(async () => 'uuid-1')
    vi.stubGlobal('lireExport', lire)
    const response = await get('/itineraires/col/trace.gpx')
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toBe('https://admin.example.test/assets/uuid-1?download')
    expect(lire).toHaveBeenCalledWith({}, 'col', 'gpx')
  })

  it('answers 404 for an unknown format or file name, and for a missing export', async () => {
    runtimeConfig.cmsUrl = 'https://admin.example.test'
    vi.stubGlobal('useDb', () => ({}))
    vi.stubGlobal('lireExport', vi.fn(async () => null))
    expect((await get('/itineraires/col/trace.exe')).status).toBe(404)
    expect((await get('/itineraires/col/autre.gpx')).status).toBe(404)
    expect((await get('/itineraires/col/trace.kml')).status).toBe(404)
    expect((await fetchRoute(telechargement, '/itineraires/col')).status).toBe(404)
  })

  it('answers 503 without a database or a Directus address', async () => {
    vi.stubGlobal('useDb', () => null)
    runtimeConfig.cmsUrl = 'https://admin.example.test'
    expect((await get('/itineraires/col/trace.gpx')).status).toBe(503)
    vi.stubGlobal('useDb', () => ({}))
    runtimeConfig.cmsUrl = ''
    expect((await get('/itineraires/col/trace.gpx')).status).toBe(503)
  })
})
