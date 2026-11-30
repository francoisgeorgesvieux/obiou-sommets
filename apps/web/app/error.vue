<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const introuvable = computed(() => props.error.statusCode === 404)

useSeoMeta({
  title: () => (introuvable.value ? 'Page introuvable · Obiou Sommets' : 'Erreur · Obiou Sommets'),
  robots: 'noindex, nofollow',
})
</script>

<template>
  <main class="erreur">
    <p class="code">
      {{ error.statusCode }}
    </p>
    <h1>{{ introuvable ? 'Cette page n’existe pas' : 'La page n’a pas pu s’afficher' }}</h1>
    <p>
      {{ introuvable
        ? 'L’adresse est peut-être mal recopiée, ou l’itinéraire n’est plus publié.'
        : 'Réessayez dans un instant.' }}
    </p>
    <NuxtLink
      to="/"
      @click.prevent="clearError({ redirect: '/' })"
    >
      Retour à la carte
    </NuxtLink>
  </main>
</template>

<style scoped>
.erreur {
  max-width: 560px;
  margin: 0 auto;
  padding: 96px 24px;
  text-align: center;
}

.code {
  margin: 0;
  font-family: var(--font-display);
  font-size: 72px;
  font-weight: 700;
  color: var(--trait);
}

h1 {
  margin: 0 0 12px;
  font-family: var(--font-display);
  font-size: 36px;
}

p {
  color: var(--pierre);
  line-height: 1.5;
}
</style>
