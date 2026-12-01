import { describe, expect, it } from 'vitest'
import { haversineMeters, lit, seedSql, syntheticCoast, syntheticLoop, traceStats } from '../src/index.ts'

describe('synthetic traces', () => {
  it('measures distances on the sphere', () => {
    expect(haversineMeters([5, 45, 0], [5, 46, 0])).toBeCloseTo(111_195, -1)
  })

  it('builds a closed loop that climbs to its middle', () => {
    const loop = syntheticLoop([5.88, 44.71], 2_000, 40, 1_000, 2_000)
    expect(loop).toHaveLength(41)
    expect(loop[0]).toEqual(loop[40])
    expect(loop[20]![2]).toBe(2_000)
    const stats = traceStats(loop)
    expect(stats.altitude_min_m).toBe(1_000)
    expect(stats.altitude_max_m).toBe(2_000)
    expect(stats.denivele_pos_m).toBe(1_000)
    expect(stats.denivele_neg_m).toBe(1_000)
    expect(stats.profil.at(-1)!.d).toBe(stats.distance_m)
  })

  it('builds a nearly flat coastal line', () => {
    const coast = syntheticCoast([126.27, 33.41], 5_000, 50)
    const stats = traceStats(coast)
    expect(stats.distance_m).toBeGreaterThan(5_000)
    expect(stats.altitude_max_m).toBeLessThanOrEqual(30)
  })
})

describe('lit', () => {
  it('writes SQL literals', () => {
    expect(lit(null)).toBe('null')
    expect(lit(undefined)).toBe('null')
    expect(lit(3)).toBe('3')
    expect(lit(false)).toBe('false')
    expect(lit("l'eau")).toBe("'l''eau'")
    expect(lit([1, 'a'])).toBe(`'[1,"a"]'`)
  })
})

describe('seedSql', () => {
  it('fills every collection the views read', () => {
    const sql = seedSql()
    for (const table of ['languages', 'regions', 'sommets', 'points_depart', 'poi', 'itineraires', 'itineraires_translations', 'etapes', 'sorties', 'exports']) {
      expect(sql).toContain(`insert into public.${table} `)
    }
  })
})
