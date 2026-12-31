/** Node accepts one new connection per round of the event loop, so a single round per block would let new visitors queue up. */
const ROUNDS_BETWEEN_BLOCKS = 10

const waiting: Array<() => void> = []
let running = false

function runNext(): void {
  waiting.shift()?.()
  pause(ROUNDS_BETWEEN_BLOCKS)
}

function pause(rounds: number): void {
  setImmediate(() => {
    if (rounds > 1) pause(rounds - 1)
    else if (waiting.length) runNext()
    else running = false
  })
}

/**
 * Waits for the next turn of long synchronous work that is done in blocks. All of it shares one queue with one block
 * at a time, so other requests wait for a single block at most, no matter how many large ones run.
 */
export function nextWorkTurn(): Promise<void> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    if (running) return
    running = true
    setImmediate(runNext)
  })
}
