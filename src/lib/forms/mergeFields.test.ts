import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Must match hims-server src/opd/forms/merge-fields.ts exactly (copied verbatim, like formSchema). */
const BACKEND_SHA256 = 'd7ed8a272ebcd4ace55bf797259b461b2ec984b26447a3e1f34a5ab84d04cfcd'

describe('merge-field list parity', () => {
  it('matches the backend shared merge-field file byte for byte', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/lib/forms/mergeFields.ts'))
    expect(createHash('sha256').update(source).digest('hex')).toBe(BACKEND_SHA256)
  })
})
