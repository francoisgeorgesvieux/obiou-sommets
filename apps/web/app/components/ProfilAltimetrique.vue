<script setup lang="ts">
import { altitudeAt, formatEntier, formatKm, NNBSP, type ProfilPoint } from '@obiou/domain'

const props = defineProps<{ profil: ProfilPoint[] }>()
/** Distance hovered (or touched), in metres along the route; null when the pointer leaves. */
const emit = defineEmits<{ survol: [d: number | null] }>()

const L = 800
const H = 200

const bornes = computed(() => {
  const zs = props.profil.map((p) => p.z)
  const min = Math.min(...zs)
  const max = Math.max(...zs)
  // Room above and below, and at least 100 m of span so a flat coastal path does not look alpine.
  const marge = Math.max(50, (max - min) * 0.12)
  // Never below sea level for a route that stays above it.
  const bas = Math.max(min >= 0 ? 0 : -Infinity, Math.floor((min - marge) / 50) * 50)
  const haut = Math.max(bas + 100, Math.ceil((max + marge) / 50) * 50)
  return { longueur: props.profil.at(-1)?.d ?? 0, bas, haut }
})

const x = (d: number) => (bornes.value.longueur ? (d / bornes.value.longueur) * L : 0)
const y = (z: number) => H - ((z - bornes.value.bas) / (bornes.value.haut - bornes.value.bas)) * H

const ligne = computed(() => props.profil.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.z).toFixed(1)}`).join(''))
const aire = computed(() => (props.profil.length ? `${ligne.value}L${L},${H}L0,${H}Z` : ''))

/** Round steps for the axes: 1, 2 or 5 times a power of ten, about `n` per axis. */
function pas(etendue: number, n: number): number {
  const brut = etendue / n
  const puissance = 10 ** Math.floor(Math.log10(brut))
  return [1, 2, 5, 10].map((m) => m * puissance).find((p) => p >= brut) as number
}

const graduationsZ = computed(() => {
  const { bas, haut } = bornes.value
  const p = pas(haut - bas, 4)
  const valeurs: number[] = []
  for (let z = Math.ceil(bas / p) * p; z <= haut; z += p) valeurs.push(z)
  return valeurs.map((z) => ({ z, haut: (y(z) / H) * 100 }))
})

const graduationsD = computed(() => {
  const longueur = bornes.value.longueur
  if (!longueur) return []
  const p = pas(longueur, 6)
  const valeurs: number[] = []
  for (let d = 0; d <= longueur; d += p) valeurs.push(d)
  return valeurs.map((d) => ({ d, gauche: (d / longueur) * 100 }))
})

const survol = ref<number | null>(null)
const survolPoint = computed(() => {
  if (survol.value === null) return null
  const z = altitudeAt(props.profil, survol.value) as number
  return {
    gauche: (x(survol.value) / L) * 100,
    haut: (y(z) / H) * 100,
    label: `${formatEntier(z)}${NNBSP}m · km ${formatKm(survol.value)}`,
  }
})

const zone = useTemplateRef<HTMLDivElement>('zone')

function suivre(event: PointerEvent) {
  const rect = zone.value?.getBoundingClientRect()
  if (!rect || !rect.width || !bornes.value.longueur) return
  const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
  survol.value = Math.round(ratio * bornes.value.longueur)
  emit('survol', survol.value)
}

function quitter() {
  survol.value = null
  emit('survol', null)
}

/** Keyboard: the arrows walk the profile by a fiftieth of its length. */
function clavier(event: KeyboardEvent) {
  const longueur = bornes.value.longueur
  if (!longueur || !['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return
  event.preventDefault()
  if (event.key === 'Escape') return quitter()
  const pasClavier = longueur / 50
  const actuel = survol.value ?? 0
  const suivant = event.key === 'Home'
    ? 0
    : event.key === 'End'
      ? longueur
      : actuel + (event.key === 'ArrowRight' ? pasClavier : -pasClavier)
  survol.value = Math.round(Math.min(longueur, Math.max(0, suivant)))
  emit('survol', survol.value)
}
</script>

<template>
  <figure class="profil">
    <figcaption class="entete">
      <span class="titre">Profil altimétrique</span>
      <span
        class="valeur"
        aria-live="polite"
        data-testid="profil-valeur"
      >{{ survolPoint?.label ?? '' }}</span>
    </figcaption>
    <div class="graphe">
      <div class="axe-z">
        <span
          v-for="g in graduationsZ"
          :key="g.z"
          :style="{ top: `${g.haut}%` }"
        >{{ formatEntier(g.z) }}</span>
      </div>
      <div
        ref="zone"
        class="zone"
        tabindex="0"
        role="img"
        :aria-label="`Profil altimétrique : flèches gauche et droite pour le parcourir`"
        data-testid="profil-zone"
        @pointermove="suivre"
        @pointerdown="suivre"
        @pointerleave="quitter"
        @blur="quitter"
        @keydown="clavier"
      >
        <svg
          :viewBox="`0 0 ${L} ${H}`"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line
            v-for="g in graduationsZ"
            :key="g.z"
            x1="0"
            :x2="L"
            :y1="(g.haut / 100) * H"
            :y2="(g.haut / 100) * H"
            class="grille"
          />
          <path
            :d="aire"
            class="aire"
          />
          <path
            :d="ligne"
            class="ligne"
          />
        </svg>
        <template v-if="survolPoint">
          <span
            class="verticale"
            :style="{ left: `${survolPoint.gauche}%` }"
          />
          <span
            class="point"
            :style="{ left: `${survolPoint.gauche}%`, top: `${survolPoint.haut}%` }"
          />
        </template>
      </div>
      <div class="axe-d">
        <span
          v-for="g in graduationsD"
          :key="g.d"
          :style="{ left: `${g.gauche}%` }"
        >{{ g.d % 1000 === 0 ? formatEntier(g.d / 1000) : formatKm(g.d) }}&#8239;km</span>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.profil {
  margin: 0;
  padding: 18px 20px 14px;
  border: 1px solid var(--trait);
  border-radius: 14px;
  background: var(--surface);
}

.entete {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.titre {
  font-weight: 600;
}

.valeur {
  color: var(--pierre);
  font-variant-numeric: tabular-nums;
}

.graphe {
  display: grid;
  grid-template-columns: 44px 1fr;
  grid-template-rows: 160px 24px;
}

.axe-z {
  position: relative;
}

.axe-z span {
  position: absolute;
  right: 8px;
  transform: translateY(-50%);
  font-size: 11.5px;
  color: var(--pierre);
}

.zone {
  position: relative;
  touch-action: pan-y;
  cursor: crosshair;
  outline-offset: 4px;
}

.zone svg {
  display: block;
  width: 100%;
  height: 100%;
}

.grille {
  stroke: var(--trait);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.aire {
  fill: var(--alpage-clair);
}

.ligne {
  fill: none;
  stroke: var(--alpage);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.verticale {
  position: absolute;
  top: 0;
  bottom: 0;
  border-left: 1px dashed var(--ardoise);
}

.point {
  position: absolute;
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 2px solid var(--surface);
  border-radius: 999px;
  background: var(--orange);
}

.axe-d {
  position: relative;
  grid-column: 2;
}

.axe-d span {
  position: absolute;
  top: 6px;
  transform: translateX(-50%);
  font-size: 11.5px;
  color: var(--pierre);
  white-space: nowrap;
}
</style>
