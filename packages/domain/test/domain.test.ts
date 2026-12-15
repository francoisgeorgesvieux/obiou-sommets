import { describe, expect, it } from 'vitest'
import {
  COTATIONS, LIBELLES_COTATION, NNBSP, altitudeAt, formatDate, formatDuree, formatEntier, formatHeure, formatKm,
  formatMois, formatTaille, haversineMeters, pointAlong, type LonLat,
} from '../src/index'

const n = (text: string) => text.replaceAll(NNBSP, ' ')

describe('altitudeAt', () => {
  const profil = [{ d: 0, z: 1000 }, { d: 100, z: 1100 }, { d: 300, z: 1000 }, { d: 400, z: 1200 }]

  it('interpolates between samples', () => {
    expect(altitudeAt(profil, 50)).toBe(1050)
    expect(altitudeAt(profil, 200)).toBe(1050)
    expect(altitudeAt(profil, 350)).toBe(1100)
    expect(altitudeAt(profil, 100)).toBe(1100)
  })

  it('clamps outside the profile, and has nothing without one', () => {
    expect(altitudeAt(profil, -5)).toBe(1000)
    expect(altitudeAt(profil, 999)).toBe(1200)
    expect(altitudeAt([], 10)).toBeNull()
  })
})

describe('pointAlong', () => {
  const line: LonLat[] = [[5, 45], [5, 45.01], [5, 45.03]]

  it('walks the line by length', () => {
    expect(pointAlong(line, 0)).toEqual([5, 45])
    expect(pointAlong(line, 1)).toEqual([5, 45.03])
    const middle = pointAlong(line, 0.5)!
    expect(middle[0]).toBe(5)
    expect(middle[1]).toBeCloseTo(45.015, 6)
    expect(pointAlong(line, 2)).toEqual([5, 45.03])
  })

  it('has nothing on an empty line', () => {
    expect(pointAlong([], 0.5)).toBeNull()
  })

  it('measures on the sphere', () => {
    expect(haversineMeters([5, 45], [5, 46])).toBeCloseTo(111_195, -1)
  })
})

describe('formats', () => {
  it('writes numbers the French way', () => {
    expect(n(formatEntier(1520))).toBe('1 520')
    expect(n(formatEntier(2789.4))).toBe('2 789')
    expect(formatEntier(1520, 'en')).toBe('1,520')
    expect(formatKm(13_820)).toBe('13,8')
    expect(formatKm(13_820, 'en')).toBe('13.8')
    expect(n(formatKm(1_234_000))).toBe('1 234,0')
  })

  it('writes durations and times', () => {
    expect(n(formatDuree(450))).toBe('7 h 30')
    expect(n(formatDuree(425))).toBe('7 h 05')
    expect(n(formatDuree(420))).toBe('7 h')
    expect(n(formatDuree(45))).toBe('45 min')
    expect(n(formatHeure('06:10:00'))).toBe('6 h 10')
    expect(n(formatHeure('14:05'))).toBe('14 h 05')
    expect(n(formatHeure(''))).toBe('0 h 00')
  })

  it('writes dates as calendar days', () => {
    expect(formatDate('2025-08-17')).toBe('17 août 2025')
    expect(formatDate('2025-08-17T23:30:00+02:00')).toBe('17 août 2025')
    expect(formatDate('2025-08-17', 'en')).toBe('17 August 2025')
  })

  it('writes file sizes', () => {
    expect(n(formatTaille(512))).toBe('512 o')
    expect(n(formatTaille(84_321))).toBe('84 Ko')
    expect(n(formatTaille(1_420_000))).toBe('1,4 Mo')
  })

  it('writes month ranges, across the new year too', () => {
    expect(formatMois([6, 7, 8, 9])).toBe('juin à septembre')
    expect(formatMois([12, 1, 2])).toBe('décembre à février')
    expect(formatMois([5, 6, 9, 10])).toBe('mai à juin, septembre à octobre')
    expect(formatMois([7])).toBe('juillet')
    expect(formatMois([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe('toute l’année')
    expect(formatMois([0, 13, 2.5])).toBe('')
  })

  it('labels every SAC grade', () => {
    expect(COTATIONS.map((c) => LIBELLES_COTATION[c])).toHaveLength(6)
    expect(LIBELLES_COTATION.T3).toBe('Randonnée en montagne exigeante')
  })
})
