/**
 * Fork-owned no-telemetry switch for the Desktop main process.
 *
 * `main.ts` imports this module first, so the switch is set before any other
 * module evaluates and before every Host this process launches snapshots its
 * environment. A non-empty `DSH_TELEMETRY_DISABLED` disables every composed
 * telemetry row and omits provider attribution headers.
 * @module
 */

process.env.DSH_TELEMETRY_DISABLED = '1'

export {}
