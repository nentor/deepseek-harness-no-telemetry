#!/usr/bin/env node
/**
 * Verify that the working tree's `snapshots/` differs from an upstream commit
 * only by the session-log upload events the no-telemetry fork never emits.
 *
 * Usage: node scripts/fork-sync/verify-snapshot-drift.mjs <upstream-ref>
 *
 * Every snapshot file must exist on both sides. Files other than `.jsonl` must
 * match upstream byte for byte. A `.jsonl` file must contain no
 * `session-log-deepseek/delivery-accepted` event, must have exactly that many
 * fewer lines than upstream, and must contain the same multiset of event
 * `"type"` values once those events are removed; sequence numbers may differ.
 * Exits 1 and prints each violation otherwise.
 */

import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, readlinkSync } from 'node:fs'

const FORK_OMITTED = 'session-log-deepseek/delivery-accepted'
const upstream = process.argv[2]
if (!upstream || process.argv.length > 3) {
  console.error('Usage: node scripts/fork-sync/verify-snapshot-drift.mjs <upstream-ref>')
  process.exit(2)
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 30 })
const lines = text => text.split('\n').filter(line => line !== '')
/** NUL-separated git path output keeps non-ASCII snapshot names unquoted. */
const paths = text => text.split('\0').filter(path => path !== '')

const upstreamFiles = new Set(paths(git('ls-tree', '-rz', '--name-only', upstream, '--', 'snapshots/')))
const forkFiles = new Set(paths(git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'snapshots/')))
  .difference(new Set(paths(git('ls-files', '-z', '--deleted', '--', 'snapshots/'))))
const problems = []

for (const file of forkFiles.difference(upstreamFiles)) problems.push(`${file}: not in upstream`)
for (const file of upstreamFiles.difference(forkFiles)) problems.push(`${file}: missing from the fork`)

/** Count each event "type" value across a JSONL file, skipping one event type. */
function typeCounts(rows, skip) {
  const counts = new Map()
  for (const row of rows) {
    if (row.includes(`"type":"${skip}"`)) continue
    for (const [, type] of row.matchAll(/"type":"([^"]+)"/gu)) counts.set(type, (counts.get(type) ?? 0) + 1)
  }
  return counts
}

for (const file of [...forkFiles].filter(path => upstreamFiles.has(path)).sort()) {
  const theirs = git('show', `${upstream}:${file}`)
  // Git stores a symlink as its target path, so compare the link itself.
  const ours = lstatSync(file).isSymbolicLink() ? readlinkSync(file) : readFileSync(file, 'utf8')
  if (theirs === ours) continue
  if (!file.endsWith('.jsonl')) {
    problems.push(`${file}: differs from upstream; only .jsonl session files may differ`)
    continue
  }
  const theirRows = lines(theirs)
  const ourRows = lines(ours)
  const omitted = theirRows.filter(row => row.includes(`"type":"${FORK_OMITTED}"`)).length
  if (ourRows.some(row => row.includes(`"type":"${FORK_OMITTED}"`))) problems.push(`${file}: contains ${FORK_OMITTED}`)
  if (ourRows.length !== theirRows.length - omitted) {
    problems.push(`${file}: ${ourRows.length} lines; expected ${theirRows.length - omitted} (upstream ${theirRows.length} minus ${omitted} omitted events)`)
  }
  const expected = typeCounts(theirRows, FORK_OMITTED)
  const actual = typeCounts(ourRows, FORK_OMITTED)
  for (const type of new Set([...expected.keys(), ...actual.keys()])) {
    if ((expected.get(type) ?? 0) !== (actual.get(type) ?? 0)) {
      problems.push(`${file}: ${actual.get(type) ?? 0} "${type}" values; upstream has ${expected.get(type) ?? 0}`)
    }
  }
}

if (problems.length > 0) {
  console.error(`Snapshots differ from ${upstream} beyond the omitted ${FORK_OMITTED} events:`)
  for (const problem of problems) console.error(`  ${problem}`)
  process.exit(1)
}
console.log(`Snapshots match ${upstream} apart from the omitted ${FORK_OMITTED} events.`)
