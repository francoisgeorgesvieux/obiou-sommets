# Fiche : Afficher la fiche d'un itinéraire

> Statut : **livrée** · Rédigée le 2026-11-28 · Validée le 2026-11-30 par le propriétaire · En production le 2026-12-15 (PR #15)

## Problème

Une sortie saisie et publiée dans l'admin n'est visible nulle part : `sommets.obiou.eu` n'affiche
qu'une carte vide. Le visiteur (toi d'abord, sur ton téléphone au parking ou la veille au soir) ne
peut pas répondre à la seule question qui compte : « est-ce que cette sortie est pour moi, et par où
on passe ? ». Le pipeline GPX calcule déjà la trace, le profil et les statistiques ; il ne manque
que la page qui les montre.

## Ce que voit l'utilisateur

Maquettes : `design/FicheItineraire.dc.html` (bureau), `FicheItineraireMobile` et
`FicheItineraireMobileSuite` (téléphone).

1. Il ouvre `/itineraires/voie-normale-par-le-vallon` (lien partagé, ou plus tard depuis la carte).
2. **En haut** : fil d'Ariane (région › sommet s'il y en a un), nom, cotation SAC avec son libellé,
   catégorie, type (aller-retour, boucle, traversée), date de la dernière sortie.
3. **Six chiffres** : distance, D+, D−, durée estimée, altitude min et max. Le kilomètre-effort à
   côté de la cotation (décision du 18 septembre).
4. **La carte** avec la trace, le départ (P), les sommets, les POI et les numéros d'étapes.
5. **Le profil altimétrique** sous la carte. Le survoler (ou le toucher) place un repère sur la
   carte et affiche « 2 240 m · km 5,1 ».
6. **Le texte** : chapeau, étapes (km et altitudes), points de vigilance, équipement, eau et abris,
   accès (parking, route, transports), ma sortie (date, conditions, récit), réglementation et mois
   praticables s'ils sont remplis.
7. **Télécharger la trace** : GPX, KML, GeoJSON, en un clic.
8. **Autres itinéraires** du même sommet, en bas.
9. La phrase « Récit d'une sortie personnelle, pas un topo officiel… » en pied de fiche.

Sur téléphone, même ordre en une colonne : carte, chiffres principaux, profil, bouton de
téléchargement, puis le texte.

## Périmètre

**On fait :**
- La page `/itineraires/[slug]`, rendue côté serveur (lisible sans JavaScript, sauf carte et profil).
- **Les vues SQL dont elle a besoin** (feature 2 réduite au nécessaire) : `public_itineraires`,
  `public_itineraires_sommets`, `public_etapes`, `public_itineraires_poi`, `public_points_depart`,
  `public_sorties`, `public_exports`, plus un rôle Postgres en lecture seule et les types dans
  `packages/domain`. Le site lit ces vues, jamais Directus.
- Une page 404 propre pour un slug inconnu ou un itinéraire non publié.
- Les liens de téléchargement directs vers les exports déjà produits par le pipeline.
- Titre, description et `noindex` tant que le site n'est pas ouvert.

**On ne fait pas (cette fois) :**
- La version anglaise `/en/routes/…` (feature 9) : la page est écrite pour la recevoir, sans plus.
- Le compteur de téléchargements et le guide d'import sur la montre (feature 4).
- Le fond MapTiler hors de France (feature 5), voir question 2.
- Favoris (15), signalement (14), coloration des pentes de plus de 30 % sur le profil, photos.
- La fiche sommet et la carte de toutes les sorties (feature 6).

## Choix de design

- **Profil sous la carte, jamais à côté**, et lié à elle par le survol : sur téléphone il n'y a pas
  la place pour deux colonnes, et le lien carte-profil est ce qui rend le profil utile.
- **Les chiffres viennent des vues, pas d'un recalcul dans la page** : la durée affichée est ta
  correction si tu l'as saisie, sinon le calcul DIN 33466, comme prévu dans docs/05.
- **Carte et profil chargés après le texte** : MapLibre pèse lourd ; le texte et les chiffres
  s'affichent d'abord, et la fiche reste lisible si WebGL manque (déjà le cas sur la page d'accueil).
- **Une section vide ne s'affiche pas** (pas de « Équipement : — ») : beaucoup de champs sont
  facultatifs et les premières fiches seront courtes.
- **Écarté : lire Directus directement** depuis le site, plus rapide à écrire mais contraire à
  l'invariant « le site ne dépend pas de Directus à l'exécution ».

## Comment on saura que c'est fini

- [ ] Un itinéraire de test (trace synthétique, aucune donnée réelle dans le dépôt) publié dans un
      Directus local s'affiche en entier ; repassé en brouillon, il donne une 404.
- [ ] Un itinéraire **sans sommet** (sentier côtier) s'affiche aussi, fil d'Ariane par la région.
- [ ] Les vues ne laissent sortir aucun champ privé (`gpx_source`, `anomalies`, options du
      pipeline) : test de contrat sur les colonnes, et le rôle lecture seule ne peut rien écrire.
- [ ] Playwright sur les cinq navigateurs : chiffres, étapes et liens de téléchargement présents ;
      carte dessinée (mesure des pixels) et trace visible ; survol du profil qui déplace le repère.
- [ ] Sans WebGL, la page reste servie avec texte, chiffres et téléchargement.
- [ ] Démo sur staging avec une de tes sorties, avant la production (changement visible du site).

## Décisions du 2026-11-30

Le propriétaire a validé la fiche et les trois propositions :

1. **Vues SQL dans cette feature** : oui, la feature 2 est faite en même temps, limitée à ce que la
   fiche affiche (vues `public_regions`, `public_itineraires`, `public_itineraires_sommets`,
   `public_etapes`, `public_itineraires_poi`, `public_points_depart`, `public_sorties`,
   `public_exports`).
2. **Hors de France** : repli sur OpenTopoMap dès maintenant ; MapTiler viendra avec la feature 5.
3. **Heure de départ** de « Ma sortie » : affichée, comme sur la maquette.

## Ce qui a été fait (2026-12-01)

- Vues dans le schéma Postgres `site` (`apps/cms/db/views.sql`), rôle `site_lecture` qui ne lit
  qu'elles. Le cms les supprime avant `schema apply` et les recrée après, à chaque démarrage.
- `packages/db` : test de contrat (colonnes exactes, aucune valeur privée, rôle sans droit sur les
  tables) et base de test synthétique ; `packages/domain` : types et formats partagés.
- Page `/itineraires/[slug]`, 404 propre, téléchargements à l'adresse `/itineraires/<slug>/trace.<format>`
  (redirigés vers le fichier que Directus sert ; lecture publique du seul dossier `exports`, posée
  par le cms au démarrage).
- Essai local de bout en bout sur Directus 12.3 : itinéraire publié avec une trace synthétique,
  affiché en entier ; repassé en brouillon, 404 ; sentier côtier sans sommet affiché par sa région.
  **Limite** : sans licence, Directus ignore la règle qui ouvre le dossier `exports` (403 mesuré,
  200 sans la règle) ; le téléchargement se vérifie donc sur staging, qui a la licence.

## Mise en production (2026-12-15)

- Démo sur staging avec une vraie sortie (Sainte-Luce, depuis Strava, trace coupée au départ du
  sentier sur la D1085 à la demande du propriétaire), validée par lui.
- Premier appel réel au service d'altitude de l'IGN, sans anomalie.
- Erreur 500 trouvée en démo : la première page après la veille interrogeait la base avant son
  réveil. La lecture publique réessaie désormais environ 15 s sur les erreurs de connexion.
- Codes de langue ramenés à `fr` et `en` (staging à la main, production par le cms au démarrage).
