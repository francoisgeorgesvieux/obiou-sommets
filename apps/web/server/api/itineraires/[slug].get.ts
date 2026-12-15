import { LANGUES, type Langue } from '@obiou/domain'

/**
 * The page of a published route: `/api/itineraires/<slug>?langue=fr`. 404 for an unknown slug, a
 * draft or a missing translation; 503 when the site has no database.
 */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') ?? ''
  const query = getQuery(event)
  const langue: Langue = LANGUES.includes(query.langue as Langue) ? (query.langue as Langue) : 'fr'
  const db = useDb()
  if (!db) throw createError({ statusCode: 503, message: 'Base de données non configurée' })
  const fiche = await lireItineraire(db, slug, langue)
  if (!fiche) throw createError({ statusCode: 404, message: 'Itinéraire introuvable' })
  return fiche
})
