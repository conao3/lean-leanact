// @vitest-environment happy-dom

import { cleanup, createEvent, fireEvent, render } from "@testing-library/react"
import { isValidElement, useState } from "react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vite-plus/test"
import { LeanactView, createLeanactStore, renderWire } from "../src/index.ts"
import type { ForeignRegistry, LeanactProgram, WireAttr, WireNode } from "../src/index.ts"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const noop = (): void => {}

const elem = (
  tag: string,
  attrs: readonly WireAttr[] = [],
  children: readonly WireNode[] = [],
): WireNode => ({ ctor: "elem", tag, attrs, children })

const text = (value: string): WireNode => ({ ctor: "text", value })

function renderNode(node: WireNode, foreign?: ForeignRegistry): HTMLElement {
  return render(<>{renderWire(node, null, noop, foreign)}</>).container
}

describe("sibling lists", () => {
  test("a wide sibling list renders without exhausting the call stack", () => {
    const rows = Array.from({ length: 200_000 }, () => text("x"))
    expect(() => renderWire(elem("ul", [], rows), null, noop)).not.toThrow()
    expect(() =>
      renderWire({ ctor: "fragment", children: rows }, null, noop, undefined, 0),
    ).not.toThrow()
  })

  test("a wire key never collides with the position of an unkeyed sibling", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(noop)
    const container = renderNode(
      elem(
        "ul",
        [],
        [
          elem("li", [], [text("header")]),
          elem("li", [{ ctor: "key", value: "0" }], [text("row")]),
        ],
      ),
    )
    expect([...container.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "header",
      "row",
    ])
    expect(consoleError).not.toHaveBeenCalled()
  })

  test("a wire key resembling a positional key preserves the row across reorders", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(noop)
    const header = elem("li", [], [text("header")])
    const row = elem("li", [{ ctor: "key", value: "leanact:0" }], [text("row")])
    const list = (children: WireNode[]) => renderWire(elem("ul", [], children), null, noop)
    const { getByText, rerender } = render(list([header, row]))
    const original = getByText("row")
    rerender(list([row, header]))
    expect(getByText("row")).toBe(original)
    expect(consoleError).not.toHaveBeenCalled()
  })

  test("static unkeyed children render without React key warnings", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(noop)
    const foreign: ForeignRegistry = { Box: ({ children }) => <b>{children}</b> }
    renderNode(
      elem(
        "div",
        [],
        [
          elem("i"),
          text("a"),
          { ctor: "fragment", children: [elem("i"), elem("i")] },
          { ctor: "foreign", name: "Box", attrs: [], children: [elem("i"), elem("i")] },
        ],
      ),
      foreign,
    )
    expect(consoleError).not.toHaveBeenCalled()
  })
})

describe("names inherited from Object.prototype", () => {
  test.each(["constructor", "toString"])("foreign %s is reported as not registered", (name) => {
    expect(() =>
      renderWire({ ctor: "foreign", name, attrs: [], children: [] }, null, noop, {}),
    ).toThrow(`leanact: foreign component "${name}" is not registered`)
  })

  test("a foreign component receives own enumerable __proto__ props and events", () => {
    const box: WireNode = {
      ctor: "foreign",
      name: "Box",
      attrs: [
        { ctor: "boolProp", name: "__proto__", value: false },
        { ctor: "prop", name: "__proto__", value: "ok" },
        { ctor: "on", event: "__proto__", handler: 7n },
      ],
      children: [],
    }
    renderNode(box, {
      Box: ({ props, events }) => {
        expect(Object.entries(props)).toEqual([["__proto__", "ok"]])
        expect(Object.entries(events)).toEqual([["__proto__", 7n]])
        expect(Object.getPrototypeOf(props)).toBe(Object.prototype)
        expect(Object.getPrototypeOf(events)).toBe(Object.prototype)
        return null
      },
    })
  })

  test("a property called constructor keeps its name", () => {
    const node = renderWire(
      elem("div", [{ ctor: "prop", name: "constructor", value: "x" }]),
      null,
      noop,
    )
    expect(isValidElement<object>(node) && Object.keys(node.props)).toEqual(["constructor"])
  })
})

describe("events", () => {
  test("input and check on one element both reach the program", () => {
    const onEvent = vi.fn()
    const { container } = render(
      <>
        {renderWire(
          elem("input", [
            { ctor: "prop", name: "type", value: "checkbox" },
            { ctor: "prop", name: "value", value: "v" },
            { ctor: "boolProp", name: "checked", value: false },
            { ctor: "on", event: "input", handler: 0n },
            { ctor: "on", event: "check", handler: 1n },
          ]),
          null,
          onEvent,
        )}
      </>,
    )
    fireEvent.click(container.querySelector("input")!)
    expect(onEvent.mock.calls).toEqual([
      [null, 0n, { ctor: "text", value: "v" }],
      [null, 1n, { ctor: "bool", value: true }],
    ])
  })

  test("keys pressed during IME composition are not dispatched", () => {
    const onEvent = vi.fn()
    const { container } = render(
      <>
        {renderWire(elem("input", [{ ctor: "on", event: "keydown", handler: 0n }]), null, onEvent)}
      </>,
    )
    const input = container.querySelector("input")!
    const composing = createEvent.keyDown(input, { key: "Enter" })
    Object.defineProperty(composing, "isComposing", { value: true })
    fireEvent(input, composing)
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 })
    expect(onEvent).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: "Enter", keyCode: 13 })
    expect(onEvent.mock.calls).toEqual([[null, 0n, { ctor: "text", value: "Enter" }]])
  })
})

test("an unsupported node that carries handlers is reported by its kind", () => {
  const node: WireNode = JSON.parse('{ "ctor": "portal" }')
  Object.assign(node, { attrs: [{ ctor: "on", event: "click", handler: 0n }] })
  expect(() => renderWire(node, null, noop)).toThrow("leanact: unsupported wire node kind: portal")
})

function toggleProgram(
  names: (shown: boolean) => readonly string[],
): LeanactProgram<boolean, never, never> {
  return {
    init: () => false,
    view: (shown) =>
      elem(
        "div",
        [],
        [
          elem("button", [{ ctor: "on", event: "click", handler: 0n }], [text("toggle")]),
          ...names(shown).map((name): WireNode => ({
            ctor: "foreign",
            name,
            attrs: [],
            children: [],
          })),
        ],
      ),
    dispatch: (_rendered, latest) => [!latest, []],
  }
}

function Counter(): ReactNode {
  const [count, setCount] = useState(0)
  return <i onClick={() => setCount(count + 1)}>count {count}</i>
}

describe("foreign components with hooks", () => {
  test("a component with state can appear and disappear", () => {
    const store = createLeanactStore(toggleProgram((shown) => (shown ? ["Counter"] : [])))
    const { getByText, queryByText } = render(
      <LeanactView store={store} foreign={{ Counter: () => Counter() }} />,
    )
    fireEvent.click(getByText("toggle"))
    fireEvent.click(getByText("count 0"))
    expect(getByText("count 1")).toBeTruthy()
    fireEvent.click(getByText("toggle"))
    expect(queryByText("count 1")).toBeNull()
  })

  test("component state survives a registry rebuilt on every render", () => {
    const store = createLeanactStore(toggleProgram(() => ["Counter"]))
    const App = (): ReactNode => (
      <LeanactView store={store} foreign={{ Counter: () => Counter() }} />
    )
    const { getByText, rerender } = render(<App />)
    fireEvent.click(getByText("count 0"))
    rerender(<App />)
    expect(getByText("count 1")).toBeTruthy()
  })

  test("a different component at the same position starts with fresh hooks", () => {
    const store = createLeanactStore(toggleProgram((shown) => [shown ? "Label" : "Counter"]))
    const foreign: ForeignRegistry = { Counter: () => Counter(), Label: () => "label" }
    const { container, getByText } = render(<LeanactView store={store} foreign={foreign} />)
    fireEvent.click(getByText("count 0"))
    fireEvent.click(getByText("toggle"))
    expect(container.textContent).toBe("togglelabel")
    fireEvent.click(getByText("toggle"))
    expect(getByText("count 0")).toBeTruthy()
  })
})

describe("Japanese IME", () => {
  test.each(["input", "textarea"])("%s holds preedit locally across rerenders", (tag) => {
    const onEvent = vi.fn()
    const field = elem(tag, [
      { ctor: "prop", name: "value", value: "" },
      { ctor: "on", event: "input", handler: 1n },
      { ctor: "on", event: "keydown", handler: 2n },
    ])
    const form = elem(
      "form",
      [
        { ctor: "on", event: "submit", handler: 3n },
        { ctor: "on", event: "keydown", handler: 4n },
      ],
      [field],
    )
    const view = (state: number) => <>{renderWire(form, state, onEvent)}</>
    const { container, rerender } = render(view(0))
    const input = container.querySelector<HTMLInputElement>(tag)!
    fireEvent.compositionStart(input)
    fireEvent.change(input, { target: { value: "にほん" } })
    rerender(view(1))
    expect(input.value).toBe("にほん")
    fireEvent.keyDown(input, { key: "Escape" })
    fireEvent.keyDown(input, { key: "Enter" })
    fireEvent.submit(container.querySelector("form")!)
    expect(onEvent).not.toHaveBeenCalled()
    fireEvent.compositionEnd(input, { target: { value: "日本" } })
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 })
    fireEvent.change(input, { target: { value: "日本" } })
    fireEvent.keyDown(input, { key: "Enter", keyCode: 13 })
    expect(onEvent.mock.calls).toEqual([
      [1, 1n, { ctor: "text", value: "日本" }],
      [1, 2n, { ctor: "text", value: "Enter" }],
      [1, 4n, { ctor: "text", value: "Enter" }],
    ])
  })

  test("cancel, blur and unrelated fields do not swallow later shortcuts", () => {
    const onEvent = vi.fn()
    const parent = elem(
      "div",
      [{ ctor: "on", event: "keydown", handler: 0n }],
      [elem("input", [{ ctor: "on", event: "input", handler: 1n }]), elem("input", [])],
    )
    const { container } = render(<>{renderWire(parent, null, onEvent)}</>)
    const inputs = container.querySelectorAll("input")
    const input = inputs[0]!
    fireEvent.compositionStart(input)
    fireEvent.keyDown(inputs[1]!, { key: "Tab" })
    fireEvent.keyDown(input, { key: "Escape" })
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: "Escape" })
    fireEvent.compositionStart(input)
    fireEvent.blur(input)
    fireEvent.keyDown(input, { key: "Enter" })
    expect(onEvent.mock.calls).toEqual(
      ["Tab", "Escape", "Enter"].map((value) => [null, 0n, { ctor: "text", value }]),
    )
  })
})

test("removing the composing field releases the form submission guard", () => {
  const onEvent = vi.fn()
  const form = (children: WireNode[]) => (
    <>
      {renderWire(
        elem("form", [{ ctor: "on", event: "submit", handler: 1n }], children),
        null,
        onEvent,
      )}
    </>
  )
  const { container, rerender } = render(form([elem("input", [])]))
  fireEvent.compositionStart(container.querySelector("input")!)
  rerender(form([]))
  fireEvent.submit(container.querySelector("form")!)
  expect(onEvent).toHaveBeenCalledWith(null, 1n, { ctor: "unit" })
})
