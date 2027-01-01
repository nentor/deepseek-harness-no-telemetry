/**
 * Review gate for the no-telemetry fork: every workspace package that a shipped
 * app or bundle reaches through runtime dependencies must appear in
 * `fork-reviewed-packages.json`. An upstream package that is not listed fails
 * here, whatever its name, so a new outbound feature cannot ship unreviewed.
 * Review a listed failure by reading the package README and source for
 * network calls, then either add the name to the JSON file or disable its
 * rows in the bundle's `cordis.fork.patch.yml` and guard them in
 * `fork-telemetry.spec.ts`. Removed upstream packages are not reported.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

interface Manifest {
  name?: string
  dependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url))
const REVIEWED = fileURLToPath(new URL('./fork-reviewed-packages.json', import.meta.url))

/** Shipped entry points: the published CLI, Desktop and Web apps, and every bundle. */
const SHIPPED_ROOTS = ['apps/cli', 'apps/desktop', 'apps/desktop-host', 'apps/web']

/** Third-party SDKs that exist to collect product, error, or usage data. */
const TELEMETRY_VENDOR = new RegExp([
  'sentry', 'posthog', 'segment', 'amplitude', 'mixpanel', 'datadog', 'bugsnag', 'rollbar', 'statsig', 'launchdarkly',
  'heap', 'hotjar', 'logrocket', 'fullstory', 'newrelic', 'honeycomb', '@opentelemetry/exporter', 'growthbook',
  'rudderstack', 'snowplow', 'plausible', 'umami', 'matomo', 'countly',
].join('|'), 'iu')

function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest
}

/** Map every workspace package name to its directory. */
function workspacePackages(): Map<string, string> {
  const packages = new Map<string, string>()
  const visit = (dir: string, depth: number): void => {
    if (existsSync(join(dir, 'package.json'))) {
      const { name } = readManifest(dir)
      if (name !== undefined) packages.set(name, dir)
    }
    if (depth === 0) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.')) visit(join(dir, entry.name), depth - 1)
    }
  }
  for (const top of ['apps', 'packages', 'vendor', 'native']) {
    if (existsSync(join(ROOT, top))) visit(join(ROOT, top), 3)
  }
  return packages
}

function runtimeDependencies(manifest: Manifest): string[] {
  return [manifest.dependencies, manifest.optionalDependencies, manifest.peerDependencies]
    .flatMap(section => Object.keys(section ?? {}))
}

/** Walk runtime dependencies from the shipped roots through the workspace. */
function shippedClosure(): { workspace: string[]; thirdParty: string[] } {
  const packages = workspacePackages()
  const bundles = readdirSync(join(ROOT, 'packages/bundle'), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(ROOT, 'packages/bundle', entry.name, 'package.json')))
    .map(entry => `packages/bundle/${entry.name}`)
  const pending = [...SHIPPED_ROOTS, ...bundles].map(dir => readManifest(resolve(ROOT, dir)).name!)
  const workspace = new Set<string>()
  const thirdParty = new Set<string>()
  while (pending.length > 0) {
    const name = pending.pop()!
    if (workspace.has(name)) continue
    workspace.add(name)
    for (const dependency of runtimeDependencies(readManifest(packages.get(name)!))) {
      if (packages.has(dependency)) pending.push(dependency)
      else thirdParty.add(dependency)
    }
  }
  return { workspace: [...workspace].sort(), thirdParty: [...thirdParty].sort() }
}

describe('fork package review gate', () => {
  const { workspace, thirdParty } = shippedClosure()

  it('ships only reviewed workspace packages', () => {
    const reviewed = new Set(JSON.parse(readFileSync(REVIEWED, 'utf8')) as string[])
    expect(
      workspace.filter(name => !reviewed.has(name)),
      'unreviewed packages reach a shipped app; review them, then list them in fork-reviewed-packages.json or disable their rows',
    ).toEqual([])
  })

  it('ships no third-party telemetry SDK', () => {
    expect(thirdParty.filter(name => TELEMETRY_VENDOR.test(name))).toEqual([])
  })
})
