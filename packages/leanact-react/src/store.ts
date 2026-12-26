import { sanitizeLeanString } from "./sanitize.ts"
import type { LeanactProgram, WireNode, WirePayload } from "./types.ts"

/**
 * The immutable snapshot served to `useSyncExternalStore`. The object
 * reference only changes when the program state changes; `view` is computed
 * exactly once per transition so `getSnapshot` stays referentially stable.
 */
export interface LeanactSnapshot<State> {
  readonly state: State
  readonly wire: WireNode
}

export interface LeanactStoreOptions<Msg, Cmd> {
  /**
   * Runs once per emitted command, in emission order, after the snapshot update. A synchronous
   * `send` updates the state immediately and queues its commands behind the ones already emitted.
   */
  readonly onCommand?: (cmd: Cmd, send: (msg: Msg) => void) => void
  /**
   * Receives errors thrown by `dispatch` / `update` / `view`, which leave the snapshot unchanged
   * and emit no commands. Errors from subscribers and `onCommand` are also reported and do
   * not stop later subscribers or commands.
   * Defaults to `console.error`.
   */
  readonly onError?: (err: unknown) => void
}

export interface LeanactStore<State, Msg> {
  /** Stable between transitions; a fresh object after each one. */
  readonly getSnapshot: () => LeanactSnapshot<State>
  readonly getState: () => State
  readonly subscribe: (listener: () => void) => () => void
  /** Replays a DOM event captured against `rendered` into the current state. */
  readonly dispatchEvent: (rendered: State, handler: bigint, payload: WirePayload) => void
  /** Routes a `Msg` through the optional `program.update` transition. */
  readonly send: (msg: Msg) => void
}

export function createLeanactStore<State, Msg, Cmd>(
  program: LeanactProgram<State, Msg, Cmd>,
  options?: LeanactStoreOptions<Msg, Cmd>,
): LeanactStore<State, Msg> {
  const listeners = new Set<() => void>()
  const commands: Cmd[] = []
  let runningCommands = false

  const initial = program.init()
  let snapshot: LeanactSnapshot<State> = { state: initial, wire: program.view(initial) }

  function getSnapshot(): LeanactSnapshot<State> {
    return snapshot
  }

  function getState(): State {
    return snapshot.state
  }

  function subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  function notify(): void {
    // Additions wait for the next transition, but removals take effect immediately.
    const pending = [...listeners]
    for (const listener of pending) {
      if (!listeners.has(listener)) continue
      try {
        listener()
      } catch (err) {
        reportError(err)
      }
    }
  }

  function reportError(err: unknown): void {
    if (options?.onError === undefined) {
      console.error("leanact:", err)
    } else {
      options.onError(err)
    }
  }

  // Runs queued commands in emission order. A transition committed by a command
  // only extends the queue, which the outermost call drains.
  function runCommands(): void {
    if (runningCommands) {
      return
    }
    runningCommands = true
    try {
      // The iteration also visits commands appended while it is running.
      for (const cmd of commands) {
        try {
          options?.onCommand?.(cmd, send)
        } catch (err) {
          reportError(err)
        }
      }
    } finally {
      commands.length = 0
      runningCommands = false
    }
  }

  // Computes one transition, swaps in the next snapshot (fresh object, `view`
  // computed once) and then runs the emitted commands.
  function transition(step: () => readonly [State, readonly Cmd[]]): void {
    let cmds: readonly Cmd[]
    try {
      const next = step()
      snapshot = { state: next[0], wire: program.view(next[0]) }
      cmds = next[1]
    } catch (err) {
      reportError(err)
      return
    }
    for (const cmd of cmds) {
      commands.push(cmd)
    }
    try {
      notify()
    } finally {
      runCommands()
    }
  }

  function dispatchEvent(rendered: State, handler: bigint, payload: WirePayload): void {
    const sanitized: WirePayload =
      payload.ctor === "text" ? { ctor: "text", value: sanitizeLeanString(payload.value) } : payload
    transition(() => program.dispatch(rendered, snapshot.state, handler, sanitized))
  }

  function send(msg: Msg): void {
    const update = program.update
    if (update === undefined) {
      return
    }
    transition(() => update(snapshot.state, msg))
  }

  return { getSnapshot, getState, subscribe, dispatchEvent, send }
}
