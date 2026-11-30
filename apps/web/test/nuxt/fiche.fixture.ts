import type { ItineraireFiche } from '@obiou/domain'

/** A route page as /api/itineraires/:slug returns it: every section filled. */
export function ficheComplete(): ItineraireFiche {
  return {
    slug: 'boucle-d-essai',
    langue: 'fr',
    nom: "Boucle d'essai",
    description: 'Une **boucle** pour essayer.',
    pointsVigilance: ['Pas exposé au km 6'],
    equipement: ['Bâtons', '2 L d’eau'],
    reglementation: 'Chiens en laisse.',
    categorie: 'sommet',
    type: 'boucle',
    cotation: 'T3',
    pays: 'FR',
    fondCarte: 'ign',
    moisPraticables: [6, 7, 8],
    reservationRequise: true,
    transportCommun: true,
    stats: { distanceM: 13_800, denivelePosM: 1520, deniveleNegM: 1520, altitudeMinM: 1269, altitudeMaxM: 2789, dureeMin: 450, effortKm: 29 },
    profil: [{ d: 0, z: 1269 }, { d: 6900, z: 2789 }, { d: 13_800, z: 1269 }],
    trace: [[5.88, 44.7], [5.89, 44.75], [5.88, 44.7]],
    verifieLe: '2025-08-17',
    zone: { slug: 'alpes', nom: 'Alpes' },
    massif: { slug: 'devoluy', nom: 'Dévoluy' },
    sommets: [{ slug: 'obiou', nom: 'Obiou', nomLocal: null, altitudeM: 2789, position: [5.89, 44.75] }],
    depart: { nom: 'Parking', altitudeM: 1269, commune: 'Village', accesRoutier: 'Route', parking: '40 places', transportCommun: 'Bus', position: [5.88, 44.7] },
    arrivee: { nom: 'Gare', altitudeM: null, commune: null, accesRoutier: null, parking: 'Payant', transportCommun: null, position: null },
    etapes: [
      { ordre: 1, titre: 'Parking → cabane', texte: 'Piste.', debutM: 0, finM: 2800, altitudeDebutM: 1269, altitudeFinM: 1640 },
      { ordre: 2, titre: 'Cabane → sommet', texte: null, debutM: 2800, finM: null, altitudeDebutM: 1640, altitudeFinM: null },
    ],
    poi: [
      { nom: 'Cabane', type: 'cabane', description: 'Non gardée', altitudeM: 1640, distanceM: 2800, lien: null, position: [5.885, 44.72] },
      { nom: 'Belvédère', type: 'point_de_vue', description: null, altitudeM: null, distanceM: null, lien: null, position: [5.886, 44.73] },
    ],
    sortie: { date: '2025-08-17', heureDepart: '06:10:00', dureeMarcheMin: 410, conditions: 'Ciel dégagé', recit: 'Départ à la frontale.' },
    exports: [
      { format: 'gpx', tailleOctets: 84_000, url: '/itineraires/boucle-d-essai/trace.gpx' },
      { format: 'kml', tailleOctets: null, url: '/itineraires/boucle-d-essai/trace.kml' },
    ],
    autres: [{ slug: 'variante', nom: 'Variante', type: 'aller_retour', cotation: 'T4', distanceM: 5000, denivelePosM: 900, dureeMin: 300 }],
  }
}

/** The barest published route: nothing optional filled. */
export function ficheMinimale(): ItineraireFiche {
  return {
    ...ficheComplete(),
    description: null,
    pointsVigilance: [],
    equipement: [],
    reglementation: null,
    categorie: null,
    type: null,
    cotation: null,
    moisPraticables: [],
    reservationRequise: false,
    stats: { distanceM: null, denivelePosM: null, deniveleNegM: null, altitudeMinM: null, altitudeMaxM: null, dureeMin: null, effortKm: null },
    profil: [],
    trace: [],
    verifieLe: null,
    zone: null,
    massif: null,
    sommets: [],
    depart: null,
    arrivee: null,
    etapes: [],
    poi: [],
    sortie: null,
    exports: [],
    autres: [],
  }
}
