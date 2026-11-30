<script setup lang="ts">
import {
  LIBELLES_CATEGORIE, LIBELLES_COTATION, LIBELLES_FORMAT, LIBELLES_POI, LIBELLES_TYPE, NNBSP,
  altitudeAt, formatDate, formatDuree, formatEntier, formatHeure, formatKm, formatMois, formatTaille, pointAlong,
  type ItineraireFiche, type PointDepart,
} from '@obiou/domain'
import type { Repere } from '~/components/CarteItineraire.vue'
import { markdown, texteBrut } from '~/utils/markdown'

const route = useRoute()
const slug = computed(() => String(route.params.slug))

// Rendered on the server: text, figures and downloads read without JavaScript (fiche 03).
const { data: fiche, error } = await useFetch<ItineraireFiche>(() => `/api/itineraires/${slug.value}`, {
  query: { langue: 'fr' },
})

if (error.value || !fiche.value) {
  const statusCode = error.value?.statusCode ?? 404
  throw createError({
    statusCode,
    message: statusCode === 404 ? 'Itinéraire introuvable' : 'Fiche indisponible',
    fatal: true,
  })
}

// From here on the page exists: `f` is never null.
const f = computed(() => fiche.value as ItineraireFiche)

useSeoMeta({
  title: () => `${fiche.value?.nom ?? 'Itinéraire'} · Obiou Sommets`,
  description: () => texteBrut(fiche.value?.description),
  // The site is not open yet (fiche 03): nothing is indexed.
  robots: 'noindex, nofollow',
})

const m = (value: number) => `${formatEntier(value)}${NNBSP}m`

const chiffres = computed(() => {
  const s = f.value.stats
  return [
    { id: 'distance', label: 'Distance', valeur: s.distanceM === null ? null : formatKm(s.distanceM), unite: 'km' },
    { id: 'dplus', label: 'Dénivelé +', valeur: s.denivelePosM === null ? null : formatEntier(s.denivelePosM), unite: 'm' },
    { id: 'dmoins', label: 'Dénivelé −', valeur: s.deniveleNegM === null ? null : formatEntier(s.deniveleNegM), unite: 'm' },
    { id: 'duree', label: 'Durée estimée', valeur: s.dureeMin === null ? null : formatDuree(s.dureeMin), unite: '' },
    { id: 'altmin', label: 'Alt. min', valeur: s.altitudeMinM === null ? null : formatEntier(s.altitudeMinM), unite: 'm' },
    { id: 'altmax', label: 'Alt. max', valeur: s.altitudeMaxM === null ? null : formatEntier(s.altitudeMaxM), unite: 'm' },
  ].filter((c) => c.valeur !== null)
})

const sommet = computed(() => f.value.sommets[0] ?? null)

const reperes = computed<Repere[]>(() => [
  ...(f.value.depart?.position ? [{ nom: f.value.depart.nom ?? 'Départ', position: f.value.depart.position, genre: 'depart' as const }] : []),
  ...f.value.sommets.flatMap((s) => (s.position
    ? [{ nom: s.nom, position: s.position, genre: 'sommet' as const, ...(s.altitudeM === null ? {} : { detail: m(s.altitudeM) }) }]
    : [])),
  ...f.value.poi.map((p) => ({
    nom: p.nom,
    position: p.position,
    genre: p.type,
    ...(p.distanceM === null ? {} : { detail: `km ${formatKm(p.distanceM)}` }),
  })),
])

/** Hovering the profile moves a marker along the map (fiche 03, point 5). */
const survolD = ref<number | null>(null)
const survol = computed(() => {
  const d = survolD.value
  const longueur = f.value.profil.at(-1)?.d
  if (d === null || !longueur) return null
  const position = pointAlong(f.value.trace, d / longueur)
  const z = altitudeAt(f.value.profil, d)
  if (!position || z === null) return null
  return { position, label: `${m(z)} · km ${formatKm(d)}` }
})

const plage = (debut: number | null, fin: number | null) =>
  debut === null || fin === null ? null : `km ${formatKm(debut)}–${formatKm(fin)}`
const altitudes = (debut: number | null, fin: number | null) =>
  debut === null || fin === null ? null : `${formatEntier(debut)} → ${m(fin)}`
const etapeDetail = (e: ItineraireFiche['etapes'][number]) =>
  [plage(e.debutM, e.finM), altitudes(e.altitudeDebutM, e.altitudeFinM)].filter(Boolean).join(' · ')

const eauEtAbris = computed(() => f.value.poi.filter((p) => ['source', 'refuge', 'cabane'].includes(p.type)))

const exportPrincipal = computed(() => f.value.exports[0] ?? null)
const exportLabel = (x: ItineraireFiche['exports'][number]) =>
  x.tailleOctets === null ? LIBELLES_FORMAT[x.format] : `${LIBELLES_FORMAT[x.format]} · ${formatTaille(x.tailleOctets)}`

const aDesAcces = (p: PointDepart | null) => Boolean(p && (p.nom || p.parking || p.transportCommun || p.accesRoutier))

const pastilleVerification = computed(() => {
  if (f.value.sortie) return `Ma sortie du ${formatDate(f.value.sortie.date)}`
  if (f.value.verifieLe) return `Vérifié le ${formatDate(f.value.verifieLe)}`
  return null
})

const resumeAutre = (a: ItineraireFiche['autres'][number]) => [
  LIBELLES_TYPE[a.type],
  a.distanceM === null ? null : `${formatKm(a.distanceM)}${NNBSP}km`,
  a.denivelePosM === null ? null : `${m(a.denivelePosM)} D+`,
  a.dureeMin === null ? null : formatDuree(a.dureeMin),
].filter(Boolean).join(' · ')
</script>

<!-- eslint-disable vue/no-v-html -- markdown() escapes raw HTML (utils/markdown.ts) -->
<template>
  <div class="page-fiche">
    <div class="bandeau">
      <NuxtLink
        to="/"
        class="marque"
      >
        <span class="triangle">▲</span> Obiou <span>Sommets</span>
      </NuxtLink>
    </div>
    <main
      v-if="fiche"
      class="fiche"
    >
      <div class="disposition">
        <header class="entete">
          <nav
            class="fil"
            aria-label="Fil d’Ariane"
          >
            <ol>
              <li><NuxtLink to="/">Carte</NuxtLink></li>
              <li v-if="f.zone">{{ f.zone.nom }}</li>
              <li v-if="f.massif">{{ f.massif.nom }}</li>
              <li v-if="sommet">{{ sommet.nom }}</li>
              <li aria-current="page">{{ f.nom }}</li>
            </ol>
          </nav>
          <p
            v-if="sommet"
            class="sommet"
          >
            <span class="triangle">▲</span>
            {{ sommet.nom }}<template v-if="sommet.nomLocal"> ({{ sommet.nomLocal }})</template><template v-if="sommet.altitudeM !== null"> · {{ m(sommet.altitudeM) }}</template>
          </p>
          <h1 class="titre">{{ f.nom }}</h1>
          <ul class="pastilles">
            <li
              v-if="f.cotation"
              class="pastille cotation"
              data-testid="cotation"
            >
              <strong>{{ f.cotation }}</strong> {{ LIBELLES_COTATION[f.cotation] }}<template v-if="f.stats.effortKm !== null"> · {{ formatEntier(f.stats.effortKm) }} km-effort</template>
            </li>
            <li
              v-if="f.categorie"
              class="pastille"
            >
              {{ LIBELLES_CATEGORIE[f.categorie] }}
            </li>
            <li
              v-if="f.type"
              class="pastille"
            >
              {{ LIBELLES_TYPE[f.type] }}
            </li>
            <li
              v-if="pastilleVerification"
              class="pastille verifiee"
            >
              {{ pastilleVerification }}
            </li>
            <li
              v-if="f.reservationRequise"
              class="pastille alerte"
            >
              Réservation requise
            </li>
          </ul>
        </header>

        <dl
          v-if="chiffres.length"
          class="chiffres"
        >
          <div
            v-for="c in chiffres"
            :key="c.id"
            class="chiffre"
            :data-testid="`chiffre-${c.id}`"
          >
            <dt>{{ c.label }}</dt>
            <dd>{{ c.valeur }}<small v-if="c.unite">&#8239;{{ c.unite }}</small></dd>
          </div>
        </dl>

        <div class="principale">
          <section
            class="carte-bloc"
            aria-label="Carte"
          >
            <ClientOnly>
              <CarteItineraire
                :fond="f.fondCarte"
                :trace="f.trace"
                :reperes="reperes"
                :survol="survol"
                :label="`Carte de l’itinéraire ${f.nom}`"
              />
            </ClientOnly>
          </section>

          <ClientOnly v-if="f.profil.length > 1">
            <ProfilAltimetrique
              class="profil-bloc"
              :profil="f.profil"
              @survol="survolD = $event"
            />
          </ClientOnly>

          <section
            v-if="f.description"
            class="bloc texte description"
            v-html="markdown(f.description)"
          />

          <section
            v-if="f.etapes.length"
            class="bloc etapes"
          >
            <h2>Étape par étape</h2>
            <ol>
              <li
                v-for="e in f.etapes"
                :key="e.ordre"
                class="etape"
              >
                <span class="numero">{{ e.ordre }}</span>
                <div>
                  <div class="etape-tete">
                    <h3>{{ e.titre }}</h3>
                    <span
                      v-if="etapeDetail(e)"
                      class="etape-detail"
                    >{{ etapeDetail(e) }}</span>
                  </div>
                  <div
                    v-if="e.texte"
                    class="texte"
                    v-html="markdown(e.texte)"
                  />
                </div>
              </li>
            </ol>
          </section>

          <section
            v-if="f.pointsVigilance.length"
            class="bloc vigilance"
          >
            <h2>⚠ Points de vigilance</h2>
            <ul>
              <li
                v-for="(p, i) in f.pointsVigilance"
                :key="i"
              >
                {{ p }}
              </li>
            </ul>
          </section>

          <div
            v-if="f.equipement.length || eauEtAbris.length"
            class="duo"
          >
            <section
              v-if="f.equipement.length"
              class="carte-info"
            >
              <h2>Équipement conseillé</h2>
              <ul class="puces">
                <li
                  v-for="(e, i) in f.equipement"
                  :key="i"
                >
                  {{ e }}
                </li>
              </ul>
            </section>
            <section
              v-if="eauEtAbris.length"
              class="carte-info"
            >
              <h2>Eau et abris</h2>
              <ul class="liste">
                <li
                  v-for="p in eauEtAbris"
                  :key="p.nom"
                >
                  <strong>{{ p.nom }}</strong>
                  <span>{{ [LIBELLES_POI[p.type], p.distanceM === null ? null : `km ${formatKm(p.distanceM)}`, p.description].filter(Boolean).join(' · ') }}</span>
                </li>
              </ul>
            </section>
          </div>

          <section
            v-if="f.reglementation || f.moisPraticables.length"
            class="bloc reglementation"
          >
            <h2>Saison et réglementation</h2>
            <p v-if="f.moisPraticables.length">
              Praticable de {{ formatMois(f.moisPraticables) }}.
            </p>
            <div
              v-if="f.reglementation"
              class="texte"
              v-html="markdown(f.reglementation)"
            />
          </section>

          <p class="avertissement">
            Récit d’une sortie personnelle, pas un topo officiel. Les conditions changent : vérifiez la
            météo et renseignez-vous sur place.
          </p>
        </div>

        <aside class="laterale">
          <section
            v-if="exportPrincipal"
            class="carte-info telecharger"
          >
            <h2>Télécharger la trace</h2>
            <p class="discret">
              Pour votre téléphone ou votre montre.
            </p>
            <a
              class="bouton"
              :href="exportPrincipal.url"
              data-testid="telecharger"
            >Télécharger la trace ({{ LIBELLES_FORMAT[exportPrincipal.format] }})</a>
            <ul class="formats">
              <li
                v-for="x in f.exports"
                :key="x.format"
              >
                <a :href="x.url">{{ exportLabel(x) }}</a>
              </li>
            </ul>
            <p class="discret petit">
              Trace nettoyée : sans horodatage ni données personnelles.
            </p>
          </section>

          <section
            v-if="aDesAcces(f.depart) || aDesAcces(f.arrivee)"
            class="carte-info acces"
          >
            <h2>Accès</h2>
            <template
              v-for="(p, i) in [f.depart, f.arrivee]"
              :key="i"
            >
              <div
                v-if="p && aDesAcces(p)"
                class="point"
              >
                <h3 v-if="p.nom">
                  {{ i === 0 ? '' : 'Arrivée : ' }}{{ p.nom }}<template v-if="p.altitudeM !== null"> · {{ m(p.altitudeM) }}</template>
                </h3>
                <p
                  v-if="p.commune"
                  class="discret"
                >
                  {{ p.commune }}
                </p>
                <div
                  v-if="p.parking"
                  class="acces-ligne"
                >
                  <strong>Parking</strong>
                  <div v-html="markdown(p.parking)" />
                </div>
                <div
                  v-if="p.transportCommun"
                  class="acces-ligne"
                >
                  <strong>Transports en commun</strong>
                  <div v-html="markdown(p.transportCommun)" />
                </div>
                <div
                  v-if="p.accesRoutier"
                  class="acces-ligne"
                >
                  <strong>Par la route</strong>
                  <div v-html="markdown(p.accesRoutier)" />
                </div>
              </div>
            </template>
          </section>

          <section
            v-if="f.sortie"
            class="carte-info sortie"
          >
            <h2>
              Ma sortie <span class="discret">{{ formatDate(f.sortie.date) }}</span>
            </h2>
            <ul class="pastilles">
              <li
                v-if="f.sortie.heureDepart"
                class="pastille"
              >
                Départ {{ formatHeure(f.sortie.heureDepart) }}
              </li>
              <li
                v-if="f.sortie.dureeMarcheMin !== null"
                class="pastille"
              >
                {{ formatDuree(f.sortie.dureeMarcheMin) }} de marche
              </li>
              <li
                v-if="f.sortie.conditions"
                class="pastille"
              >
                {{ f.sortie.conditions }}
              </li>
            </ul>
            <div
              v-if="f.sortie.recit"
              class="texte"
              v-html="markdown(f.sortie.recit)"
            />
          </section>

          <section
            v-if="sommet && f.autres.length"
            class="carte-info autres"
          >
            <h2>Autres itinéraires vers {{ sommet.nom }}</h2>
            <ul class="liste">
              <li
                v-for="a in f.autres"
                :key="a.slug"
              >
                <NuxtLink :to="`/itineraires/${a.slug}`">
                  {{ a.nom }}
                </NuxtLink>
                <span>{{ a.cotation }} · {{ resumeAutre(a) }}</span>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </main>
  </div>
</template>

<style scoped>
.bandeau {
  display: flex;
  align-items: center;
  height: 56px;
  padding: 0 16px;
  border-bottom: 1px solid var(--trait);
  background: var(--surface);
}

.marque {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  color: var(--ardoise);
  text-decoration: none;
}

.marque span:last-child {
  font-weight: 500;
  color: var(--pierre);
}

@media (min-width: 960px) {
  .bandeau {
    /* Aligned with the page content: 1280 px wide at most, 32 px inside. */
    padding: 0 max(32px, calc((100% - 1280px) / 2 + 32px));
  }
}

.fiche {
  max-width: 1280px;
  margin: 0 auto;
  padding: 20px 16px 48px;
}

.disposition {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* Phone: one column, map first, then the figures, profile and download (fiche 03). */
.principale,
.laterale {
  display: contents;
}

.carte-bloc { order: 1; }
.entete { order: 2; }
.chiffres { order: 3; }
.profil-bloc { order: 4; }
.telecharger { order: 5; }
.description { order: 6; }
.etapes { order: 7; }
.vigilance { order: 8; }
.duo { order: 9; }
.acces { order: 10; }
.sortie { order: 11; }
.reglementation { order: 12; }
.autres { order: 13; }
.avertissement { order: 14; }

.carte-bloc {
  position: relative;
  height: 320px;
  margin: -20px -16px 0;
  overflow: hidden;
  background: var(--trait);
}

@media (min-width: 960px) {
  .fiche {
    padding: 24px 32px 64px;
  }

  .disposition {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    grid-template-areas:
      'entete entete'
      'chiffres chiffres'
      'principale laterale';
    gap: 24px 32px;
  }

  .entete { grid-area: entete; }
  .chiffres { grid-area: chiffres; }

  .principale {
    grid-area: principale;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .laterale {
    grid-area: laterale;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .principale > *,
  .laterale > * {
    order: 0;
  }

  .carte-bloc {
    height: 540px;
    margin: 0;
    border: 1px solid var(--trait);
    border-radius: 14px;
  }
}

.fil ol {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 0;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  color: var(--pierre);
}

.fil li + li::before {
  content: '›';
  margin: 0 10px;
}

.fil a {
  color: var(--pierre);
}

.fil [aria-current] {
  color: var(--ardoise);
}

.sommet {
  margin: 14px 0 0;
  color: var(--pierre);
}

.triangle {
  color: var(--alpage);
}

.titre {
  margin: 6px 0 12px;
  font-family: var(--font-display);
  font-size: clamp(34px, 6vw, 60px);
  font-weight: 700;
  line-height: 1.02;
}

.pastilles {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.pastille {
  padding: 4px 10px;
  border: 1px solid var(--trait);
  border-radius: 6px;
  background: var(--surface);
  font-size: 13.5px;
  color: var(--pierre);
}

.pastille strong {
  color: var(--ardoise);
}

.pastille.verifiee {
  border-color: #b9d5c4;
  background: var(--alpage-clair);
  color: var(--alpage);
}

.pastille.alerte {
  border-color: #e8b9b4;
  background: var(--alerte-clair);
  color: var(--alerte);
}

.chiffres {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--trait);
  border-radius: 14px;
  background: var(--surface);
}

@media (min-width: 960px) {
  .chiffres {
    grid-template-columns: repeat(6, minmax(0, 1fr));
  }
}

.chiffre {
  padding: 14px 16px;
  border-right: 1px solid var(--trait);
  border-bottom: 1px solid var(--trait);
  margin: -1px -1px 0 0;
}

.chiffre dt {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--pierre);
}

.chiffre dd {
  margin: 4px 0 0;
  font-family: var(--font-display);
  font-size: clamp(24px, 4vw, 34px);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.chiffre small {
  font-family: var(--font-body);
  font-size: 15px;
  font-weight: 500;
  color: var(--pierre);
}

.bloc h2,
.carte-info h2 {
  margin: 0 0 12px;
  font-size: 18px;
  font-weight: 600;
}

.etapes h2 {
  font-family: var(--font-display);
  font-size: 30px;
}

.texte {
  line-height: 1.6;
}

.texte :deep(p) {
  margin: 0 0 0.7em;
}

.description {
  font-size: 17px;
}

.etapes ol {
  margin: 0;
  padding: 0;
  list-style: none;
}

.etape {
  display: grid;
  grid-template-columns: 32px 1fr;
  gap: 14px;
  padding: 16px 0;
  border-bottom: 1px solid var(--trait);
}

.numero {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 2px solid var(--ardoise);
  border-radius: 999px;
  font-weight: 700;
}

.etape-tete {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 16px;
}

.etape h3 {
  margin: 4px 0;
  font-size: 17px;
}

.etape-detail {
  font-size: 13.5px;
  color: var(--pierre);
  font-variant-numeric: tabular-nums;
}

.vigilance {
  padding: 18px 22px;
  border: 1px solid #e8b9b4;
  border-radius: 14px;
  background: var(--alerte-clair);
}

.vigilance h2 {
  color: var(--alerte);
}

.vigilance ul {
  margin: 0;
  padding-left: 20px;
  line-height: 1.7;
}

.duo {
  display: grid;
  gap: 16px;
}

@media (min-width: 720px) {
  .duo {
    grid-template-columns: 1fr 1fr;
  }
}

.carte-info {
  padding: 18px 20px;
  border: 1px solid var(--trait);
  border-radius: 14px;
  background: var(--surface);
}

.puces {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.puces li {
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--calcaire);
  font-size: 14px;
}

.liste {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.liste li {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.liste span,
.discret {
  color: var(--pierre);
  font-size: 14px;
}

.discret {
  margin: 0 0 12px;
  font-weight: 400;
}

.petit {
  margin: 12px 0 0;
  font-size: 12.5px;
}

.bouton {
  display: block;
  padding: 12px 16px;
  border-radius: 8px;
  background: var(--orange);
  color: #fff;
  font-weight: 600;
  text-align: center;
  text-decoration: none;
}

.bouton:hover {
  background: var(--orange-fonce);
  color: #fff;
}

.formats {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin: 12px 0 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
}

.point + .point {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--trait);
}

.point h3 {
  margin: 0 0 4px;
  font-size: 15.5px;
}

.acces-ligne {
  margin-top: 10px;
  font-size: 14.5px;
  line-height: 1.5;
}

.acces-ligne :deep(p) {
  margin: 2px 0 0;
  color: var(--pierre);
}

.sortie h2 {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.sortie .pastilles {
  margin-bottom: 12px;
}

.avertissement {
  margin: 8px 0 0;
  padding: 14px 0;
  border-top: 1px solid var(--trait);
  border-bottom: 1px solid var(--trait);
  font-size: 13.5px;
  color: var(--pierre);
}
</style>
