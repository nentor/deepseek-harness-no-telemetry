/** The no-telemetry fork sets its switch before the Desktop main process loads anything else. */

import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('Desktop no-telemetry switch', () => {
  it('is the first import of the main process entry', () => {
    const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    const firstImport = source.split('\n').find(line => line.startsWith('import '))
    expect(firstImport).toBe("import './fork-no-telemetry.ts'")
  })

  it('sets DSH_TELEMETRY_DISABLED when loaded', async () => {
    vi.stubEnv('DSH_TELEMETRY_DISABLED', '')
    await import('../src/fork-no-telemetry.ts')
    expect(process.env.DSH_TELEMETRY_DISABLED).toBe('1')
  })
})
