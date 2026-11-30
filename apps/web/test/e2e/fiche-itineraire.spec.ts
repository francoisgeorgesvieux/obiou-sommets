import { SEED } from '@obiou/db'
import { DRAWN_MAP_COLORS, expect, expectHttpError, mapColors, test, tracePixels, withoutMapTiles, withoutOutdoorTiles } from './fixtures'
import { seeded } from './target'

// The route page (fiche 03) on the synthetic content of @obiou/db: a local build on a test database.
// A deployed site has no such content: these tests are skipped there.
test.skip(!seeded, 'needs the synthetic content (local build on a test database)')

const BOUCLE = `/itineraires/${SEED.boucle.slug}`
const COTIER = `/itineraires/${SEED.cotier.slug}`

async function sansWebglFirefox(page: import('@playwright/test').Page, browserName: string) {
  if (browserName !== 'firefox') return
  // See carte.spec.ts: some Firefox builds have no WebGL at all.
  await page.goto('about:blank')
  const webgl = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))
  test.skip(!webgl, 'this Firefox build has no WebGL')
}

test.describe('route page', () => {
  test('shows the route: title, grade, figures, stages, access and outing', async ({ page }) => {
    await withoutMapTiles(page)
    await page.goto(BOUCLE)
    await expect(page).toHaveTitle(`${SEED.boucle.nom} · Obiou Sommets`)
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.boucle.nom)
    await expect(page.getByRole('navigation', { name: 'Fil d’Ariane' })).toContainText('Alpes')
    await expect(page.getByRole('navigation', { name: 'Fil d’Ariane' })).toContainText(SEED.sommet.nom)
    await expect(page.getByTestId('cotation')).toContainText('T3 Randonnée en montagne exigeante')
    for (const id of ['distance', 'dplus', 'dmoins', 'duree', 'altmin', 'altmax']) {
      await expect(page.getByTestId(`chiffre-${id}`)).toBeVisible()
    }
    // The owner's correction (7 h 30) wins over the computed duration.
    await expect(page.getByTestId('chiffre-duree')).toContainText('7 h 30')
    await expect(page.getByRole('heading', { name: 'Étape par étape' })).toBeVisible()
    await expect(page.locator('.etape')).toHaveCount(3)
    await expect(page.locator('.etape').first()).toContainText('km 0,0–')
    await expect(page.getByText('Points de vigilance')).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Ma sortie/ })).toBeVisible()
    await expect(page.getByText('Départ 6 h 10')).toBeVisible()
    await expect(page.getByText("Autres itinéraires vers Sommet d'essai")).toBeVisible()
    await expect(page.getByRole('link', { name: SEED.variante.nom })).toHaveAttribute('href', `/itineraires/${SEED.variante.slug}`)
    await expect(page.getByText('pas un topo officiel')).toBeVisible()
    // The private outing never shows.
    await expect(page.getByText('Brouillard')).toHaveCount(0)
  })

  test('offers the three exports, at the site’s own address', async ({ page }) => {
    await withoutMapTiles(page)
    await page.goto(BOUCLE)
    await expect(page.getByTestId('telecharger')).toHaveAttribute('href', `${BOUCLE}/trace.gpx`)
    for (const format of ['GPX', 'KML', 'GeoJSON']) {
      await expect(page.locator('.formats').getByRole('link', { name: new RegExp(`^${format} ·`) })).toBeVisible()
    }
  })

  test('fits the screen width without horizontal scrolling', async ({ page }) => {
    await withoutMapTiles(page)
    await page.goto(BOUCLE)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('shows a route without summit, by its region', async ({ page }) => {
    await withoutMapTiles(page)
    await page.goto(COTIER)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.cotier.nom)
    const fil = page.getByRole('navigation', { name: 'Fil d’Ariane' })
    await expect(fil).toContainText('Corée du Sud')
    await expect(fil).toContainText('Jeju')
    await expect(page.locator('.sommet')).toHaveCount(0)
    await expect(page.getByText('Sentier côtier', { exact: true })).toBeVisible()
  })

  test('answers 404 for a draft route', async ({ page }) => {
    const path = `/itineraires/${SEED.brouillon.slug}`
    expectHttpError(path, 404)
    const response = await page.goto(path)
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas')
    await expect(page.getByRole('link', { name: 'Retour à la carte' })).toBeVisible()
  })

  test('readable without JavaScript: text, figures and download come from the server', async ({ browser, browserName }) => {
    test.skip(browserName !== 'chromium', 'server rendering: one engine is enough')
    const context = await browser.newContext({ javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto(BOUCLE)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(SEED.boucle.nom)
    await expect(page.getByTestId('chiffre-distance')).toBeVisible()
    await expect(page.getByTestId('telecharger')).toBeVisible()
    await expect(page.locator('.etape')).toHaveCount(3)
    await context.close()
  })
})

test.describe('route map and profile', () => {
  test.beforeEach(async ({ page, browserName }) => sansWebglFirefox(page, browserName))

  test('draws the IGN plan and the trace in France', async ({ page }) => {
    await page.goto(BOUCLE)
    await expect(page.getByRole('region', { name: `Carte de l’itinéraire ${SEED.boucle.nom}` }).locator('canvas')).toBeVisible()
    await expect.poll(() => mapColors(page), { timeout: 30_000 }).toBeGreaterThan(DRAWN_MAP_COLORS)
    await expect.poll(() => tracePixels(page), { message: 'red pixels of the trace', timeout: 15_000 }).toBeGreaterThan(300)
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('© IGN – Géoplateforme')
  })

  test('uses OpenTopoMap outside France, trace drawn', async ({ page }) => {
    await withoutOutdoorTiles(page)
    const tile = page.waitForRequest((request) => request.url().includes('tile.opentopomap.org'))
    await page.goto(COTIER)
    await tile
    await expect.poll(() => tracePixels(page), { message: 'red pixels of the trace', timeout: 15_000 }).toBeGreaterThan(300)
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('OpenTopoMap')
  })

  test('hovering the profile moves a marker along the map', async ({ page, isMobile }) => {
    test.skip(isMobile, 'no hover on a phone; touching uses the same code (pointerdown)')
    await withoutMapTiles(page)
    await page.goto(BOUCLE)
    const zone = page.getByTestId('profil-zone')
    await zone.scrollIntoViewIfNeeded()
    const box = (await zone.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2)
    const curseur = page.getByTestId('curseur-carte')
    await expect(curseur).toBeAttached()
    const label = await page.getByTestId('profil-valeur').textContent()
    expect(label).toMatch(/^\d[\d\u202F]*\u202Fm · km \d+,\d$/)
    await expect(curseur).toHaveText(label!)
    const first = await curseur.evaluate((el) => el.getBoundingClientRect().toJSON())
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2)
    await expect.poll(() => curseur.evaluate((el) => el.getBoundingClientRect().toJSON())).not.toEqual(first)
    await page.mouse.move(0, 0)
    await expect(curseur).not.toBeAttached()
  })
})
