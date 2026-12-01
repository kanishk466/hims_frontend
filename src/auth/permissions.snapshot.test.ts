import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PERMISSION_CATALOGUE, type Action } from './permissions'

interface PermissionSnapshotEntry {
  code: string
  module: string
  screen: string
  action: Action
}

/** Same shape/sort as hims-server's buildPermissionSnapshot() — kept in lockstep by hand since
 * these are two different repos, which is exactly what this test (and its backend twin) guards. */
function buildLocalSnapshot(): PermissionSnapshotEntry[] {
  const entries: PermissionSnapshotEntry[] = []
  for (const m of PERMISSION_CATALOGUE) {
    for (const s of m.screens) {
      for (const a of s.actions) {
        entries.push({ code: `${m.module}.${s.key}.${a}`, module: m.module, screen: s.key, action: a })
      }
    }
  }
  entries.sort((a, b) => a.code.localeCompare(b.code))
  return entries
}

const snapshotPath = join(dirname(fileURLToPath(import.meta.url)), 'permissions.snapshot.json')

/**
 * P0-4: this repo's permissions.ts is a hand-kept copy of hims-server's permissions.catalogue.ts.
 * permissions.snapshot.json is exported from the backend's catalogue (`npm run
 * export:permissions` there) and committed to both repos. This test fails the moment this
 * repo's own catalogue drifts from that shared file — the backend has the matching half, so a
 * permission change can't go out in just one repo without both test suites failing first.
 */
describe('permissions.snapshot.json', () => {
  it('matches what hims-server exported', () => {
    const committed: PermissionSnapshotEntry[] = JSON.parse(readFileSync(snapshotPath, 'utf8'))
    const local = buildLocalSnapshot()
    expect(local, 'src/auth/permissions.ts has drifted from permissions.snapshot.json — copy the latest snapshot from hims-server (npm run export:permissions there) and reconcile the catalogues').toEqual(committed)
  })
})
