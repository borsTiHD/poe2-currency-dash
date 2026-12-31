import { serverLog } from '~~/server/utils/serverLog'

/** Order of the steps when the server stops: nothing new starts, then pending alerts are sent, the database closes last. */
const SHUTDOWN_PHASES = ['schedulers', 'alerts', 'database'] as const
type ShutdownPhase = typeof SHUTDOWN_PHASES[number]
type ShutdownStep = () => unknown

interface ShutdownApp {
  hooks: { hook: (name: 'close', run: () => Promise<void>) => unknown }
}

/** Longest wait for a running scheduler task; Docker ends the container 10 s after the stop signal. */
export const TASK_STOP_TIMEOUT_MS = 5000

const registered = new WeakMap<ShutdownApp, Map<ShutdownPhase, ShutdownStep[]>>()

/** Runs a step when the server stops. Plugins use this instead of their own `close` hook, because those run in the order of the file names. */
export function onShutdown(nitroApp: ShutdownApp, phase: ShutdownPhase, step: ShutdownStep): void {
  let steps = registered.get(nitroApp)
  if (!steps) {
    const phases = steps = new Map<ShutdownPhase, ShutdownStep[]>()
    registered.set(nitroApp, phases)
    nitroApp.hooks.hook('close', () => runShutdown(phases))
  }
  steps.set(phase, [...steps.get(phase) ?? [], step])
}

async function runShutdown(phases: Map<ShutdownPhase, ShutdownStep[]>): Promise<void> {
  for (const phase of SHUTDOWN_PHASES) {
    await Promise.all((phases.get(phase) ?? []).map(async (step) => {
      try {
        await step()
      } catch (err) {
        serverLog.error(`[shutdown] stopping ${phase} failed`, err)
      }
    }))
  }
}

/** Waits for a task that is still running, at most `TASK_STOP_TIMEOUT_MS`. */
export async function waitForTask(task: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, TASK_STOP_TIMEOUT_MS)
  })
  await Promise.race([task.then(() => undefined, () => undefined), timeout])
  clearTimeout(timer)
}
