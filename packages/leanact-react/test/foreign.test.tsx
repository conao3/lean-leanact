// @vitest-environment happy-dom

import { cleanup, fireEvent, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test"
import { LeanactView } from "../src/index.ts"
import type { ForeignRegistry } from "../src/index.ts"
import { createLeanactStore } from "../src/store.ts"
import type { LeanactProgram, WireNode, WirePayload } from "../src/types.ts"

afterEach(cleanup)

interface ForeignState {
  readonly count: number
  readonly lastKey: string
}

interface Received {
  readonly rendered: ForeignState
  readonly handler: bigint
  readonly payload: WirePayload
}

const received: Received[] = []
beforeEach(() => {
  received.length = 0
})

const foreignProgram: LeanactProgram<ForeignState, never, never> = {
  init: () => ({ count: 0, lastKey: "" }),
  view: (state) => ({
    ctor: "elem",
    tag: "div",
    attrs: [],
    children: [
      {
        ctor: "foreign",
        name: "Stepper",
        attrs: [
          { ctor: "prop", name: "label", value: "votes" },
          { ctor: "prop", name: "count", value: String(state.count) },
          { ctor: "boolProp", name: "compact", value: true },
          { ctor: "on", event: "click", handler: 11n },
          { ctor: "on", event: "keydown", handler: 12n },
        ],
        children: [{ ctor: "text", value: "!" }],
      },
      {
        ctor: "elem",
        tag: "p",
        attrs: [],
        children: [{ ctor: "text", value: `${state.count} ${state.lastKey}` }],
      },
    ],
  }),
  dispatch: (rendered, latest, handler, payload) => {
    received.push({ rendered, handler, payload })
    const value = payload.ctor === "text" ? payload.value : ""
    return [{ count: latest.count + 1, lastKey: value }, []]
  },
}

const foreign: ForeignRegistry = {
  Stepper: ({ props, events, emit, children }) => {
    const label = props["label"]
    const count = props["count"]
    const click = events["click"]
    const keydown = events["keydown"]
    return (
      <button type="button" data-testid="stepper">
        {String(label ?? "")}:{String(count ?? "")}
        {children}
        <span
          onKeyDown={(event) => {
            if (keydown !== undefined) {
              emit(keydown, { ctor: "text", value: event.key })
            }
          }}
          tabIndex={0}
        >
          keysink
        </span>
        <span
          onClick={() => {
            if (click !== undefined) {
              emit(click)
            }
          }}
        >
          clickzone
        </span>
      </button>
    )
  },
}

describe("foreign component interop", () => {
  test("registered foreign components receive props, events, emit, and children", () => {
    const store = createLeanactStore(foreignProgram)
    const { getByTestId } = render(<LeanactView store={store} foreign={foreign} />)

    const stepper = getByTestId("stepper")
    expect(stepper.textContent).toBe("votes:0!keysinkclickzone")
    expect(stepper.tagName).toBe("BUTTON")
  })

  test("emit without a payload defaults to the unit payload", () => {
    const store = createLeanactStore(foreignProgram)
    const { getByText } = render(<LeanactView store={store} foreign={foreign} />)

    fireEvent.click(getByText("clickzone"))

    expect(received).toEqual([
      { rendered: { count: 0, lastKey: "" }, handler: 11n, payload: { ctor: "unit" } },
    ])
    expect(getByText("1")).toBeTruthy()
  })

  test("emit with an explicit payload forwards it to dispatch", () => {
    const store = createLeanactStore(foreignProgram)
    const { getByText } = render(<LeanactView store={store} foreign={foreign} />)

    fireEvent.keyDown(getByText("keysink"), { key: "ArrowUp" })

    expect(received).toEqual([
      {
        rendered: { count: 0, lastKey: "" },
        handler: 12n,
        payload: { ctor: "text", value: "ArrowUp" },
      },
    ])
    expect(getByText("1 ArrowUp")).toBeTruthy()
  })

  test("unregistered foreign components throw a clear error", () => {
    const program: LeanactProgram<ForeignState, never, never> = {
      ...foreignProgram,
      view: (): WireNode => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [{ ctor: "foreign", name: "Missing", attrs: [], children: [] }],
      }),
    }
    const store = createLeanactStore(program)
    expect(() => render(<LeanactView store={store} foreign={{}} />)).toThrow(
      'leanact: foreign component "Missing" is not registered',
    )
  })

  test("foreign children render as ordinary React children", () => {
    const program: LeanactProgram<ForeignState, never, never> = {
      ...foreignProgram,
      view: (): WireNode => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "foreign",
            name: "Stepper",
            attrs: [{ ctor: "prop", name: "label", value: "wrapped" }],
            children: [
              {
                ctor: "elem",
                tag: "strong",
                attrs: [],
                children: [{ ctor: "text", value: "bold" }],
              },
            ],
          },
        ],
      }),
    }
    const store = createLeanactStore(program)
    const { getByTestId } = render(<LeanactView store={store} foreign={foreign} />)

    const strong = getByTestId("stepper").querySelector("strong")
    expect(strong?.textContent).toBe("bold")
  })
})
