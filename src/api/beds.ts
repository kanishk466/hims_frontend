/** Room master (App modifications, 11-Dec): wards → rooms → beds. */
import { request } from './client'

export interface Ward {
  id: string
  name: string
  casualty: boolean
  /** IPD (22-Dec): the service charged per day for a bed in this ward. */
  bedServiceId: string | null
  sortOrder: number
  active: boolean
  rooms: Room[]
}
export interface Room {
  id: string
  wardId: string
  name: string
  roomNo: string
  active: boolean
  beds: Bed[]
}
export interface Bed {
  id: string
  wardId: string
  roomId: string
  bedNo: string
  active: boolean
  occupied: boolean
}

export function getBedTree(includeInactive = false): Promise<Ward[]> {
  return request(`/masters/beds${includeInactive ? '?includeInactive=true' : ''}`)
}
export function saveWard(input: { name: string; casualty: boolean; bedServiceId: string | null }, id?: string): Promise<Ward> {
  return id ? request(`/masters/beds/wards/${id}`, { method: 'PATCH', body: input }) : request('/masters/beds/wards', { method: 'POST', body: input })
}
export function saveRoom(input: { wardId: string; name: string; roomNo: string }, id?: string): Promise<Room> {
  return id ? request(`/masters/beds/rooms/${id}`, { method: 'PATCH', body: input }) : request('/masters/beds/rooms', { method: 'POST', body: input })
}
export function addBeds(roomId: string, bedNos: string[]): Promise<Bed[]> {
  return request('/masters/beds/beds', { method: 'POST', body: { roomId, bedNos } })
}
export function updateBed(id: string, input: { roomId: string; bedNo: string }): Promise<Bed> {
  return request(`/masters/beds/beds/${id}`, { method: 'PATCH', body: input })
}
export function setBedMasterActive(level: 'wards' | 'rooms' | 'beds', id: string, active: boolean): Promise<unknown> {
  return request(`/masters/beds/${level}/${id}/activate`, { method: 'POST', body: { active } })
}

/** "1-6" → 1..6; "1,2,3A" → each; mixed is fine. */
export function parseBedNos(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)-(\d+)$/.exec(part)
    if (m) {
      const a = Number(m[1])
      const b = Number(m[2])
      if (b >= a && b - a < 100) for (let n = a; n <= b; n++) out.push(String(n))
    } else out.push(part)
  }
  return [...new Set(out)]
}
