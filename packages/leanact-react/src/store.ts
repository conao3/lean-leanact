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
  /** Runs once per emitted command, in emission order, after the snapshot update. */
  readonly onCommand?: (cmd: Cmd, send: (msg: Msg) => void) => void
  /** Receives unexpected errors thrown by `dispatch` / `update` / `view`. */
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
    for (const listener of listeners) {
      listener()
    }
  }

  // Swaps in the next snapshot (fresh object, `view` computed once) and then
  // runs emitted commands in order. `send` is intentionally available to
  // commands so asynchronous work can feed messages back into the program.
  function commit(nextState: State, cmds: readonly Cmd[]): void {
    snapshot = { state: nextState, wire: program.view(nextState) }
    notify()
    for (const cmd of cmds) {
      options?.onCommand?.(cmd, send)
    }
  }

  function dispatchEvent(rendered: State, handler: bigint, payload: WirePayload): void {
    const sanitized: WirePayload =
      payload.ctor === "text" ? { ctor: "text", value: sanitizeLeanString(payload.value) } : payload
    let next: readonly [State, readonly Cmd[]]
    try {
      next = program.dispatch(rendered, snapshot.state, handler, sanitized)
    } catch (err) {
      options?.onError?.(err)
      return
    }
    commit(next[0], next[1])
  }

  function send(msg: Msg): void {
    const update = program.update
    if (update === undefined) {
      return
    }
    let next: readonly [State, readonly Cmd[]]
    try {
      next = update(snapshot.state, msg)
    } catch (err) {
      options?.onError?.(err)
      return
    }
    commit(next[0], next[1])
  }

  return { getSnapshot, getState, subscribe, dispatchEvent, send }
}
