import type { LonLat, ProfilPoint } from './types'

const EARTH_RADIUS_M = 6_371_008.8
const rad = (deg: number) => (deg * Math.PI) / 180

export function haversineMeters(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1])
  const dLon = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/** Altitude at `d` metres along the route, interpolated in the profile; null without a profile. */
export function altitudeAt(profil: readonly ProfilPoint[], d: number): number | null {
  const first = profil[0]
  const last = profil.at(-1)
  if (!first || !last) return null
  if (d <= first.d) return first.z
  if (d >= last.d) return last.z
  let lo = 0
  let hi = profil.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if ((profil[mid] as ProfilPoint).d <= d) lo = mid
    else hi = mid
  }
  const a = profil[lo] as ProfilPoint
  const b = profil[hi] as ProfilPoint
  return a.z + ((b.z - a.z) * (d - a.d)) / (b.d - a.d)
}

/**
 * The point at `fraction` (0 to 1) of the length of a line, interpolated between its vertices.
 * The profile is measured on the full trace and the map draws a simplified one: a fraction, not a
 * distance in metres, keeps the two in step.
 */
export function pointAlong(line: readonly LonLat[], fraction: number): LonLat | null {
  const first = line[0]
  if (!first) return null
  const lengths = [0]
  for (let i = 1; i < line.length; i++) {
    lengths.push((lengths[i - 1] as number) + haversineMeters(line[i - 1] as LonLat, line[i] as LonLat))
  }
  const total = lengths.at(-1) as number
  const target = Math.min(1, Math.max(0, fraction)) * total
  const i = lengths.findIndex((length) => length >= target)
  if (i <= 0) return [...first] as LonLat
  const a = line[i - 1] as LonLat
  const b = line[i] as LonLat
  const t = (target - (lengths[i - 1] as number)) / ((lengths[i] as number) - (lengths[i - 1] as number))
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
