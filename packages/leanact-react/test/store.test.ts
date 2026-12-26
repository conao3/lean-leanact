import { describe, expect, test, vi } from "vite-plus/test"
import { createLeanactStore } from "../src/store.ts"
import type { LeanactSnapshot, LeanactStore } from "../src/store.ts"
import type { LeanactProgram, WireNode, WirePayload } from "../src/types.ts"

interface CounterState {
  readonly count: number
  readonly label: string
}

const counterView = (state: CounterState): WireNode => ({
  ctor: "elem",
  tag: "p",
  attrs: [],
  children: [{ ctor: "text", value: `${state.label}: ${state.count}` }],
})

const counterProgram: LeanactProgram<CounterState, never, never> = {
  init: () => ({ count: 0, label: "count" }),
  view: counterView,
  dispatch: (rendered, latest) => [{ count: latest.count + 1, label: rendered.label }, []],
}

describe("createLeanactStore", () => {
  test("getSnapshot returns the exact same object between transitions", () => {
    const store = createLeanactStore(counterProgram)
    const first = store.getSnapshot()
    expect(store.getSnapshot()).toBe(first)
    expect(store.getSnapshot()).toBe(first)
    expect(store.getState()).toBe(first.state)

    store.dispatchEvent(first.state, 0n, { ctor: "unit" })

    const second = store.getSnapshot()
    expect(second).not.toBe(first)
    expect(second.state.count).toBe(1)
    expect(store.getSnapshot()).toBe(second)
    expect(second.wire).not.toBe(first.wire)
  })

  test("view is computed once per transition, not per getSnapshot call", () => {
    const view = vi.fn(counterView)
    const program: LeanactProgram<CounterState, never, never> = {
      ...counterProgram,
      view,
    }
    const store = createLeanactStore(program)
    expect(view).toHaveBeenCalledTimes(1)

    store.getSnapshot()
    store.getSnapshot()
    store.getState()
    expect(view).toHaveBeenCalledTimes(1)

    const rendered = store.getSnapshot().state
    store.dispatchEvent(rendered, 0n, { ctor: "unit" })
    expect(view).toHaveBeenCalledTimes(2)
  })

  test("rapid double dispatch sees the same rendered state but the updated latest state", () => {
    interface SubmitState {
      readonly pending: boolean
      readonly submissions: number
    }
    const calls: { rendered: SubmitState; latest: SubmitState }[] = []
    const program: LeanactProgram<SubmitState, never, never> = {
      init: () => ({ pending: false, submissions: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "button",
        attrs: state.pending ? [{ ctor: "boolProp", name: "disabled", value: true }] : [],
        children: [{ ctor: "text", value: "submit" }],
      }),
      dispatch: (rendered, latest, handler, payload) => {
        calls.push({ rendered, latest })
        expect(handler).toBe(1n)
        expect(payload).toEqual({ ctor: "unit" })
        if (latest.pending) {
          return [latest, []]
        }
        return [{ pending: true, submissions: latest.submissions + 1 }, []]
      },
    }
    const store = createLeanactStore(program)
    const rendered = store.getSnapshot().state

    store.dispatchEvent(rendered, 1n, { ctor: "unit" })
    store.dispatchEvent(rendered, 1n, { ctor: "unit" })

    expect(calls).toHaveLength(2)
    const [first, second] = calls
    expect(first?.rendered).toBe(second?.rendered)
    expect(first?.latest.pending).toBe(false)
    expect(second?.latest.pending).toBe(true)
    expect(store.getState().submissions).toBe(1)
  })

  test("handler lookup uses the rendered state when list rows shift before re-render", () => {
    interface Row {
      readonly id: string
    }
    interface ListState {
      readonly items: readonly Row[]
    }
    const ids = (state: ListState): readonly string[] => state.items.map((item) => item.id)
    const program: LeanactProgram<ListState, never, never> = {
      init: () => ({ items: [{ id: "a" }, { id: "b" }, { id: "c" }] }),
      view: (state) => ({
        ctor: "elem",
        tag: "ul",
        attrs: [],
        children: state.items.map((item, index) => ({
          ctor: "elem",
          tag: "li",
          attrs: [
            { ctor: "key", value: item.id },
            { ctor: "on", event: "click", handler: BigInt(index) },
          ],
          children: [{ ctor: "text", value: item.id }],
        })),
      }),
      // Handlers are row indices in the *rendered* list. The row identity is
      // resolved through `rendered` and removed from `latest`: two clicks on
      // the same rendered row cannot accidentally remove a shifted neighbor.
      dispatch: (rendered, latest, handler) => {
        const row = rendered.items[Number(handler)]
        if (row === undefined) {
          return [latest, []]
        }
        return [{ items: latest.items.filter((item) => item.id !== row.id) }, []]
      },
    }
    const store = createLeanactStore(program)
    const rendered = store.getSnapshot().state

    store.dispatchEvent(rendered, 1n, { ctor: "unit" })
    expect(ids(store.getState())).toEqual(["a", "c"])

    // Same rendered row ("b" at index 1): a no-op against latest ["a", "c"].
    // Index-based lookup against `latest` would have removed "c" instead.
    store.dispatchEvent(rendered, 1n, { ctor: "unit" })
    expect(ids(store.getState())).toEqual(["a", "c"])
  })

  test("subscribers are notified once per transition and can unsubscribe", () => {
    const listener = vi.fn()
    const store = createLeanactStore(counterProgram)
    const unsubscribe = store.subscribe(listener)
    expect(listener).not.toHaveBeenCalled()

    const rendered = store.getSnapshot().state
    store.dispatchEvent(rendered, 0n, { ctor: "unit" })
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    store.dispatchEvent(rendered, 0n, { ctor: "unit" })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test("emitted commands run in order after the snapshot update", () => {
    type Cmd = { readonly tag: "log"; readonly message: string }
    const log: string[] = []
    const snapshots: LeanactSnapshot<CounterState>[] = []
    const program: LeanactProgram<CounterState, never, Cmd> = {
      init: () => ({ count: 0, label: "count" }),
      view: counterView,
      dispatch: (_rendered, latest, handler) => [
        { ...latest, count: latest.count + 1 },
        handler === 0n
          ? [
              { tag: "log", message: "first" },
              { tag: "log", message: "second" },
            ]
          : [],
      ],
    }
    const store = createLeanactStore(program, {
      onCommand: (cmd) => {
        snapshots.push(store.getSnapshot())
        log.push(cmd.message)
      },
    })
    const rendered = store.getSnapshot().state
    store.dispatchEvent(rendered, 0n, { ctor: "unit" })

    expect(log).toEqual(["first", "second"])
    // Commands observe the already-updated snapshot.
    expect(snapshots).toHaveLength(2)
    expect(snapshots[0]?.state.count).toBe(1)
  })

  test("commands can feed messages back asynchronously via send", async () => {
    type Msg = { readonly tag: "loaded"; readonly value: number }
    type Cmd = { readonly tag: "fetchEcho"; readonly value: number }
    interface LoadState {
      readonly loading: boolean
      readonly value: number
    }
    const program: LeanactProgram<LoadState, Msg, Cmd> = {
      init: () => ({ loading: false, value: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "p",
        attrs: [],
        children: [{ ctor: "text", value: `${state.loading}:${state.value}` }],
      }),
      dispatch: (_rendered, latest, handler) =>
        handler === 0n
          ? [{ ...latest, loading: true }, [{ tag: "fetchEcho", value: 42 }]]
          : [latest, []],
      update: (state, msg) =>
        msg.tag === "loaded" ? [{ loading: false, value: msg.value }, []] : [state, []],
    }
    const store: LeanactStore<LoadState, Msg> = createLeanactStore(program, {
      onCommand: (cmd, send) => {
        if (cmd.tag === "fetchEcho") {
          setTimeout(() => send({ tag: "loaded", value: cmd.value }), 0)
        }
      },
    })
    const listener = vi.fn()
    store.subscribe(listener)

    const rendered = store.getSnapshot().state
    store.dispatchEvent(rendered, 0n, { ctor: "unit" })
    expect(store.getState().loading).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    await vi.waitFor(() => {
      expect(store.getState()).toEqual({ loading: false, value: 42 })
    })
    expect(listener).toHaveBeenCalledTimes(2)
  })

  test("send routes messages through update synchronously and runs commands", () => {
    type Msg = { readonly tag: "increment" } | { readonly tag: "noop" }
    type Cmd = { readonly tag: "announce"; readonly message: string }
    const commands: Cmd[] = []
    const program: LeanactProgram<CounterState, Msg, Cmd> = {
      init: () => ({ count: 0, label: "count" }),
      view: counterView,
      dispatch: (_rendered, latest) => [latest, []],
      update: (state, msg) => {
        if (msg.tag === "increment") {
          return [{ ...state, count: state.count + 1 }, [{ tag: "announce", message: "up" }]]
        }
        return [state, []]
      },
    }
    const store = createLeanactStore(program, { onCommand: (cmd) => commands.push(cmd) })

    store.send({ tag: "increment" })
    expect(store.getState().count).toBe(1)
    expect(commands).toEqual([{ tag: "announce", message: "up" }])

    store.send({ tag: "noop" })
    expect(store.getState().count).toBe(1)
    expect(commands).toHaveLength(1)
  })

  test("send is a no-op when the program has no update", () => {
    type Msg = { readonly tag: "ignored" }
    const program: LeanactProgram<CounterState, Msg, never> = {
      init: () => ({ count: 0, label: "count" }),
      view: counterView,
      dispatch: (rendered, latest) => [{ count: latest.count + 1, label: rendered.label }, []],
      // No `update` declared: the message cannot be handled, so `send` must
      // stay a no-op instead of throwing.
    }
    const store = createLeanactStore(program)
    const before = store.getSnapshot()

    store.send({ tag: "ignored" })

    expect(store.getSnapshot()).toBe(before)
    expect(store.getState().count).toBe(0)
  })

  test("dispatch errors go to onError and leave the snapshot intact", () => {
    const onError = vi.fn()
    const program: LeanactProgram<CounterState, never, never> = {
      ...counterProgram,
      dispatch: () => {
        throw new Error("lean validation failed")
      },
    }
    const store = createLeanactStore(program, { onError })
    const before = store.getSnapshot()

    store.dispatchEvent(before.state, 0n, { ctor: "unit" })

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(Error)
    expect(store.getSnapshot()).toBe(before)
    expect(store.getState().count).toBe(0)
  })

  test("update errors go to onError and leave the snapshot intact", () => {
    const onError = vi.fn()
    const program: LeanactProgram<CounterState, { tag: "boom" }, never> = {
      ...counterProgram,
      update: () => {
        throw new Error("update exploded")
      },
    }
    const store = createLeanactStore(program, { onError })
    const before = store.getSnapshot()

    store.send({ tag: "boom" })

    expect(onError).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot()).toBe(before)
  })

  test("view errors go to onError, keep the snapshot and drop the commands", () => {
    const onError = vi.fn()
    const onCommand = vi.fn()
    const listener = vi.fn()
    const failure = new Error("view exploded")
    const program: LeanactProgram<CounterState, "go", string> = {
      ...counterProgram,
      view: (state) => {
        if (state.count > 0) {
          throw failure
        }
        return counterView(state)
      },
      dispatch: (_rendered, latest) => [{ ...latest, count: 1 }, ["cmd"]],
      update: (state) => [{ ...state, count: 1 }, ["cmd"]],
    }
    const store = createLeanactStore(program, { onError, onCommand })
    store.subscribe(listener)
    const before = store.getSnapshot()

    store.dispatchEvent(before.state, 0n, { ctor: "unit" })
    store.send("go")

    expect(onError.mock.calls).toEqual([[failure], [failure]])
    expect(store.getSnapshot()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
    expect(onCommand).not.toHaveBeenCalled()
  })

  test("errors are logged when no onError is given", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {})
    const failure = new Error("update exploded")
    const store = createLeanactStore<CounterState, "boom", never>({
      ...counterProgram,
      update: () => {
        throw failure
      },
    })
    try {
      store.send("boom")
      expect(consoleError.mock.calls).toEqual([["leanact:", failure]])
    } finally {
      consoleError.mockRestore()
    }
  })

  describe("command order", () => {
    const program: LeanactProgram<readonly string[], string, string> = {
      init: () => [],
      view: (state) => ({ ctor: "text", value: state.join(",") }),
      dispatch: (_rendered, latest) => [latest, []],
      update: (state, msg) => [
        [...state, msg],
        msg === "start" ? ["first", "second"] : [`after ${msg}`],
      ],
    }

    test("commands of a synchronous send run after the ones already emitted", () => {
      const log: string[] = []
      const store = createLeanactStore(program, {
        onCommand: (cmd, send) => {
          log.push(cmd)
          if (cmd === "first") {
            send("nested")
            log.push(`state ${store.getState().join(",")}`)
          }
        },
      })

      store.send("start")

      expect(log).toEqual(["first", "state start,nested", "second", "after nested"])
    })

    test("subscription changes during notification respect the transition boundary", () => {
      const log: string[] = []
      const store = createLeanactStore(program, { onCommand: (cmd) => log.push(cmd) })
      const late = () => log.push("late")
      function listener() {
        log.push("listener")
        removePending()
        unsubscribe()
        // Bound the regression case so a live iterator cannot hang the suite.
        if (log.length < 6) unsubscribe = store.subscribe(listener)
        store.subscribe(late)
      }
      let unsubscribe = store.subscribe(listener)
      const removePending = store.subscribe(() => log.push("removed"))

      store.send("start")
      expect(log).toEqual(["listener", "first", "second"])
      store.send("next")
      expect(log).toEqual(["listener", "first", "second", "listener", "late", "after next"])
    })

    test("a send from a subscriber keeps the emission order", () => {
      const log: string[] = []
      const store = createLeanactStore(program, { onCommand: (cmd) => log.push(cmd) })
      const unsubscribe = store.subscribe(() => {
        unsubscribe()
        store.send("nested")
      })

      store.send("start")

      expect(log).toEqual(["first", "second", "after nested"])
    })

    test("a throwing subscriber does not delay commands until the next transition", () => {
      const log: string[] = []
      const onError = vi.fn()
      const failure = new Error("subscriber exploded")
      const store = createLeanactStore(program, { onError, onCommand: (cmd) => log.push(cmd) })
      store.subscribe(() => {
        if (store.getState().length === 1) {
          throw failure
        }
      })
      store.subscribe(() => log.push(`state ${store.getState().join(",")}`))

      store.send("start")
      expect(log).toEqual(["state start", "first", "second"])

      store.send("next")
      expect(log).toEqual(["state start", "first", "second", "state start,next", "after next"])
      expect(onError.mock.calls).toEqual([[failure]])
    })

    test("a failing command is reported and the remaining commands still run", () => {
      const log: string[] = []
      const onError = vi.fn()
      const failure = new Error("command exploded")
      const store = createLeanactStore(program, {
        onError,
        onCommand: (cmd) => {
          if (cmd === "first") {
            throw failure
          }
          log.push(cmd)
        },
      })

      store.send("start")
      store.send("next")

      expect(onError.mock.calls).toEqual([[failure]])
      expect(log).toEqual(["second", "after next"])
    })
  })

  test("text payloads are sanitized before reaching dispatch", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<CounterState, never, never> = {
      ...counterProgram,
      dispatch: (_rendered, latest, _handler, payload) => {
        received.push(payload)
        return [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const rendered = store.getSnapshot().state

    store.dispatchEvent(rendered, 0n, { ctor: "text", value: "\ud83d" })
    store.dispatchEvent(rendered, 0n, { ctor: "text", value: "ok🍣" })

    expect(received[0]).toEqual({ ctor: "text", value: "\uFFFD" })
    expect(received[1]).toEqual({ ctor: "text", value: "ok🍣" })
  })

  test("non-text payloads pass through untouched", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<CounterState, never, never> = {
      ...counterProgram,
      dispatch: (_rendered, latest, _handler, payload) => {
        received.push(payload)
        return [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const rendered = store.getSnapshot().state

    const unit: WirePayload = { ctor: "unit" }
    const bool: WirePayload = { ctor: "bool", value: true }
    store.dispatchEvent(rendered, 0n, unit)
    store.dispatchEvent(rendered, 0n, bool)

    expect(received[0]).toBe(unit)
    expect(received[1]).toBe(bool)
  })
})
