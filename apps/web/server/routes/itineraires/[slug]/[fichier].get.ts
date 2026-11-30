import { FORMATS_EXPORT, type FormatExport } from '@obiou/domain'

/**
 * Downloading a trace: `/itineraires/<slug>/trace.<format>`. The address stays the site's own; for
 * now it sends the browser to the file the GPX pipeline generated, which Directus serves (public
 * read of the `exports` folder only, set by the cms entrypoint). Feature 4 may change what is
 * behind it (counter, signed URL) without changing the address.
 */
export default defineEventHandler(async (event) => {
  const slug = getRouterParam(event, 'slug') ?? ''
  const match = /^trace\.([a-z]+)$/.exec(getRouterParam(event, 'fichier') ?? '')
  const format = match?.[1] as FormatExport | undefined
  if (!format || !FORMATS_EXPORT.includes(format)) throw createError({ statusCode: 404, message: 'Fichier introuvable' })
  const db = useDb()
  const cmsUrl = useRuntimeConfig().cmsUrl
  if (!db || !cmsUrl) throw createError({ statusCode: 503, message: 'Téléchargement indisponible' })
  const fichier = await lireExport(db, slug, format)
  if (!fichier) throw createError({ statusCode: 404, message: 'Fichier introuvable' })
  return sendRedirect(event, `${cmsUrl.replace(/\/$/, '')}/assets/${fichier}?download`, 302)
})
