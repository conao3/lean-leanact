// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render } from "@testing-library/react"
import { Fragment, isValidElement } from "react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, describe, expect, test } from "vite-plus/test"
import { LeanactView, renderWire, useLeanact } from "../src/index.ts"
import type { LeanactSnapshot } from "../src/index.ts"
import { createLeanactStore } from "../src/store.ts"
import type { LeanactProgram, WireAttr, WireNode, WirePayload } from "../src/types.ts"

afterEach(cleanup)

const rendered = { marker: "rendered-state" }

const noop = (): void => {}

function asElement(node: ReactNode): ReactElement<Record<string, unknown>> {
  if (isValidElement<Record<string, unknown>>(node)) {
    return node
  }
  throw new Error("renderWire did not return an element")
}

function assertNotNull<T>(value: T | null, what: string): T {
  if (value === null) {
    throw new Error(`missing element: ${what}`)
  }
  return value
}

describe("renderWire", () => {
  test("renders text nodes as plain strings", () => {
    expect(renderWire({ ctor: "text", value: "hello" }, rendered, noop)).toBe("hello")
  })

  test("maps wire key attributes onto React element keys", () => {
    const node: WireNode = {
      ctor: "elem",
      tag: "li",
      attrs: [{ ctor: "key", value: "row-1" }],
      children: [{ ctor: "text", value: "a" }],
    }
    expect(asElement(renderWire(node, rendered, noop)).key).toBe("row-1")
  })

  test("falls back to the positional key when no wire key is present", () => {
    const node: WireNode = {
      ctor: "elem",
      tag: "li",
      attrs: [],
      children: [{ ctor: "text", value: "a" }],
    }
    expect(asElement(renderWire(node, rendered, noop, undefined, 2)).key).toBe("2")
  })

  test("void elements receive no children when the wire children are empty", () => {
    const node: WireNode = {
      ctor: "elem",
      tag: "input",
      attrs: [{ ctor: "prop", name: "type", value: "text" }],
      children: [],
    }
    const element = asElement(renderWire(node, rendered, noop))
    expect(element.type).toBe("input")
    expect(element.props.children).toBeUndefined()
  })

  test("fragments spread their children without a wrapper element", () => {
    const node: WireNode = {
      ctor: "fragment",
      children: [
        { ctor: "text", value: "a" },
        { ctor: "elem", tag: "span", attrs: [], children: [{ ctor: "text", value: "b" }] },
      ],
    }
    const element = asElement(renderWire(node, rendered, noop))
    expect(element.type).toBe(Fragment)
  })
})

describe("LeanactView", () => {
  test("renders elem trees with DOM attributes and children", () => {
    const program: LeanactProgram<{ name: string }, never, never> = {
      init: () => ({ name: "world" }),
      view: (state) => ({
        ctor: "elem",
        tag: "section",
        attrs: [
          { ctor: "prop", name: "class", value: "greeting" },
          { ctor: "prop", name: "aria-label", value: state.name },
          { ctor: "prop", name: "data-kind", value: "hello" },
        ],
        children: [
          { ctor: "text", value: "hello " },
          {
            ctor: "elem",
            tag: "em",
            attrs: [{ ctor: "prop", name: "id", value: "who" }],
            children: [{ ctor: "text", value: state.name }],
          },
        ],
      }),
      dispatch: () => {
        throw new Error("no events in this view")
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)

    const section = assertNotNull(container.querySelector("section.greeting"), "section.greeting")
    expect(section.getAttribute("aria-label")).toBe("world")
    expect(section.getAttribute("data-kind")).toBe("hello")
    expect(section.textContent).toBe("hello world")
    expect(assertNotNull(section.querySelector("em#who"), "em#who").textContent).toBe("world")
  })

  test("maps legacy class/for attribute names and passes boolProp through", () => {
    const program: LeanactProgram<null, never, never> = {
      init: () => null,
      view: () => ({
        ctor: "elem",
        tag: "form",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "label",
            attrs: [
              { ctor: "prop", name: "class", value: "lbl" },
              { ctor: "prop", name: "for", value: "field" },
            ],
            children: [{ ctor: "text", value: "name" }],
          },
          {
            ctor: "elem",
            tag: "input",
            attrs: [
              { ctor: "prop", name: "id", value: "field" },
              { ctor: "prop", name: "type", value: "text" },
              { ctor: "boolProp", name: "disabled", value: true },
              { ctor: "prop", name: "value", value: "fixed" },
            ],
            children: [],
          },
        ],
      }),
      dispatch: () => {
        throw new Error("no events in this view")
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)

    const label = assertNotNull(container.querySelector("label.lbl"), "label.lbl")
    expect(label.getAttribute("for")).toBe("field")
    const input = assertNotNull(
      container.querySelector<HTMLInputElement>("input#field"),
      "input#field",
    )
    expect(input.disabled).toBe(true)
    expect(input.value).toBe("fixed")
  })

  test("renders fragments inline without a wrapper DOM node", () => {
    const program: LeanactProgram<null, never, never> = {
      init: () => null,
      view: () => ({
        ctor: "fragment",
        children: [
          { ctor: "text", value: "a" },
          { ctor: "elem", tag: "span", attrs: [], children: [{ ctor: "text", value: "b" }] },
          { ctor: "text", value: "c" },
        ],
      }),
      dispatch: () => {
        throw new Error("no events in this view")
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)

    expect(container.textContent).toBe("abc")
    expect(container.firstElementChild?.tagName).toBe("SPAN")
  })

  test("click events replay as unit payloads against the rendered state", () => {
    const calls: { rendered: unknown; handler: bigint; payload: WirePayload }[] = []
    const program: LeanactProgram<{ count: number }, never, never> = {
      init: () => ({ count: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "button",
        attrs: [
          { ctor: "prop", name: "type", value: "button" },
          { ctor: "on", event: "click", handler: 7n },
        ],
        children: [{ ctor: "text", value: `count: ${state.count}` }],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        calls.push({ rendered: renderedState, handler, payload })
        return [{ count: latest.count + 1 }, []]
      },
    }
    const store = createLeanactStore(program)
    const { getByText } = render(<LeanactView store={store} />)

    fireEvent.click(getByText("count: 0"))

    expect(calls).toEqual([{ rendered: { count: 0 }, handler: 7n, payload: { ctor: "unit" } }])
    expect(getByText("count: 1")).toBeTruthy()
    expect(store.getState().count).toBe(1)
  })

  test("two rapid clicks before re-render submit exactly once", async () => {
    interface SubmitState {
      readonly pending: boolean
      readonly submissions: number
    }
    const calls: { rendered: SubmitState; latest: SubmitState }[] = []
    const program: LeanactProgram<SubmitState, never, never> = {
      init: () => ({ pending: false, submissions: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "button",
            attrs: [
              { ctor: "prop", name: "type", value: "button" },
              { ctor: "on", event: "click", handler: 1n },
              ...(state.pending
                ? ([{ ctor: "boolProp", name: "disabled", value: true }] satisfies WireAttr[])
                : []),
            ],
            children: [{ ctor: "text", value: "submit" }],
          },
          { ctor: "text", value: ` submissions: ${state.submissions}` },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        expect(handler).toBe(1n)
        expect(payload).toEqual({ ctor: "unit" })
        calls.push({ rendered: renderedState, latest })
        if (latest.pending) {
          return [latest, []]
        }
        return [{ pending: true, submissions: latest.submissions + 1 }, []]
      },
    }
    const store = createLeanactStore(program)
    const { getByText } = render(<LeanactView store={store} />)
    const button = getByText("submit")

    // Both native clicks land before React flushes the re-render, so both
    // handlers capture the same rendered state while the store state (the
    // `latest` argument) advances between them.
    await act(async () => {
      button.click()
      button.click()
    })

    expect(calls).toHaveLength(2)
    const [first, second] = calls
    expect(first?.rendered).toBe(second?.rendered)
    expect(first?.latest.pending).toBe(false)
    expect(second?.latest.pending).toBe(true)
    expect(store.getState().submissions).toBe(1)
    expect(getByText("submissions: 1")).toBeTruthy()
    expect(button).toHaveProperty("disabled", true)
  })

  test("row removal keeps resolving handlers against the rendered list", async () => {
    interface Row {
      readonly id: string
    }
    interface ListState {
      readonly items: readonly Row[]
    }
    const program: LeanactProgram<ListState, never, never> = {
      init: () => ({ items: [{ id: "a" }, { id: "b" }, { id: "c" }] }),
      view: (state) => ({
        ctor: "elem",
        tag: "ul",
        attrs: [],
        children: [
          ...state.items.map((item, index): WireNode => ({
            ctor: "elem",
            tag: "li",
            attrs: [
              { ctor: "key", value: item.id },
              { ctor: "prop", name: "data-id", value: item.id },
              { ctor: "on", event: "click", handler: BigInt(index) },
            ],
            children: [{ ctor: "text", value: item.id }],
          })),
          {
            ctor: "elem",
            tag: "li",
            attrs: [{ ctor: "prop", name: "data-role", value: "summary" }],
            children: [
              {
                ctor: "text",
                value: `rows: ${state.items.map((item) => item.id).join(",")}`,
              },
            ],
          },
        ],
      }),
      // Handlers are indices into the rendered list; the row identity is
      // resolved through `rendered` so shifted rows cannot be misread from
      // `latest`.
      dispatch: (renderedState, latest, handler) => {
        const row = renderedState.items[Number(handler)]
        if (row === undefined) {
          return [latest, []]
        }
        return [{ items: latest.items.filter((item) => item.id !== row.id) }, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const rowB = assertNotNull(
      container.querySelector<HTMLLIElement>('li[data-id="b"]'),
      'li[data-id="b"]',
    )
    const rowC = assertNotNull(
      container.querySelector<HTMLLIElement>('li[data-id="c"]'),
      'li[data-id="c"]',
    )

    await act(async () => {
      rowB.click()
      rowC.click()
    })

    expect(
      assertNotNull(container.querySelector('li[data-role="summary"]'), "summary").textContent,
    ).toBe("rows: a")
  })

  test("controlled input typing sends text payloads and preserves IME text", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<{ draft: string }, never, never> = {
      init: () => ({ draft: "" }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "input",
            attrs: [
              { ctor: "prop", name: "type", value: "text" },
              { ctor: "prop", name: "value", value: state.draft },
              { ctor: "on", event: "input", handler: 3n },
            ],
            children: [],
          },
          { ctor: "elem", tag: "p", attrs: [], children: [{ ctor: "text", value: state.draft }] },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        received.push(payload)
        if (payload.ctor === "text") {
          return [{ draft: payload.value }, []]
        }
        return [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const input = assertNotNull(container.querySelector<HTMLInputElement>("input"), "input")

    fireEvent.change(input, { target: { value: "こんにちは" } })
    fireEvent.change(input, { target: { value: "こんにちは🍣🎉" } })

    expect(received).toEqual([
      { ctor: "text", value: "こんにちは" },
      { ctor: "text", value: "こんにちは🍣🎉" },
    ])
    expect(input.value).toBe("こんにちは🍣🎉")
    expect(assertNotNull(container.querySelector("p"), "p").textContent).toBe("こんにちは🍣🎉")
  })

  test("input typing sanitizes lone surrogates before dispatch", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<{ draft: string }, never, never> = {
      init: () => ({ draft: "" }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "input",
            attrs: [
              { ctor: "prop", name: "type", value: "text" },
              { ctor: "prop", name: "value", value: state.draft },
              { ctor: "on", event: "input", handler: 3n },
            ],
            children: [],
          },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        received.push(payload)
        return payload.ctor === "text" ? [{ draft: payload.value }, []] : [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const input = assertNotNull(container.querySelector<HTMLInputElement>("input"), "input")

    fireEvent.change(input, { target: { value: "ok\ud83d" } })

    expect(received).toEqual([{ ctor: "text", value: "ok\uFFFD" }])
    expect(input.value).toBe("ok\uFFFD")
    expect(store.getState().draft).toBe("ok\uFFFD")
  })

  test("checkbox check events send bool payloads", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<{ done: boolean }, never, never> = {
      init: () => ({ done: false }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "input",
            attrs: [
              { ctor: "prop", name: "type", value: "checkbox" },
              { ctor: "boolProp", name: "checked", value: state.done },
              { ctor: "on", event: "check", handler: 2n },
            ],
            children: [],
          },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        received.push(payload)
        return payload.ctor === "bool" ? [{ done: payload.value }, []] : [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const checkbox = assertNotNull(container.querySelector<HTMLInputElement>("input"), "input")

    expect(checkbox.checked).toBe(false)
    fireEvent.click(checkbox)
    expect(received).toEqual([{ ctor: "bool", value: true }])
    expect(checkbox.checked).toBe(true)
    expect(store.getState().done).toBe(true)
  })

  test("form submit events send unit payloads and prevent the default", () => {
    const received: { handler: bigint; payload: WirePayload }[] = []
    const program: LeanactProgram<{ submitted: number }, never, never> = {
      init: () => ({ submitted: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "form",
        attrs: [
          { ctor: "prop", name: "id", value: "the-form" },
          { ctor: "on", event: "submit", handler: 5n },
        ],
        children: [
          {
            ctor: "elem",
            tag: "input",
            attrs: [{ ctor: "prop", name: "name", value: "q" }],
            children: [],
          },
          { ctor: "text", value: ` submitted: ${state.submitted}` },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        received.push({ handler, payload })
        return [{ submitted: latest.submitted + 1 }, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const form = assertNotNull(container.querySelector<HTMLFormElement>("#the-form"), "#the-form")

    let defaultPrevented: boolean | null = null
    const observer = (event: SubmitEvent): void => {
      defaultPrevented = event.defaultPrevented
    }
    document.addEventListener("submit", observer)
    try {
      fireEvent.submit(form)
    } finally {
      document.removeEventListener("submit", observer)
    }

    expect(defaultPrevented).toBe(true)
    expect(received).toEqual([{ handler: 5n, payload: { ctor: "unit" } }])
    expect(store.getState().submitted).toBe(1)
  })

  test("keydown events send the pressed key as a text payload", () => {
    const received: WirePayload[] = []
    const program: LeanactProgram<{ keys: string[] }, never, never> = {
      init: () => ({ keys: [] }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          {
            ctor: "elem",
            tag: "input",
            attrs: [
              { ctor: "prop", name: "type", value: "text" },
              { ctor: "on", event: "keydown", handler: 4n },
            ],
            children: [],
          },
          { ctor: "text", value: state.keys.join("|") },
        ],
      }),
      dispatch: (renderedState, latest, handler, payload) => {
        received.push(payload)
        return payload.ctor === "text"
          ? [{ keys: [...latest.keys, payload.value] }, []]
          : [latest, []]
      },
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const input = assertNotNull(container.querySelector<HTMLInputElement>("input"), "input")

    fireEvent.keyDown(input, { key: "Enter" })
    fireEvent.keyDown(input, { key: "a" })

    expect(received).toEqual([
      { ctor: "text", value: "Enter" },
      { ctor: "text", value: "a" },
    ])
    expect(container.textContent).toContain("Enter|a")
  })

  test("wire keys let React preserve DOM nodes across reorders", () => {
    const program: LeanactProgram<{ items: readonly { id: string }[] }, never, never> = {
      init: () => ({ items: [{ id: "a" }, { id: "b" }] }),
      view: (state) => ({
        ctor: "elem",
        tag: "div",
        attrs: [],
        children: [
          ...state.items.map((item): WireNode => ({
            ctor: "elem",
            tag: "li",
            attrs: [{ ctor: "key", value: item.id }],
            children: [
              {
                ctor: "elem",
                tag: "input",
                attrs: [
                  { ctor: "prop", name: "type", value: "text" },
                  { ctor: "prop", name: "value", value: item.id },
                ],
                children: [],
              },
            ],
          })),
          {
            ctor: "elem",
            tag: "button",
            attrs: [
              { ctor: "prop", name: "type", value: "button" },
              { ctor: "on", event: "click", handler: 0n },
            ],
            children: [{ ctor: "text", value: "reverse" }],
          },
        ],
      }),
      dispatch: (_rendered, latest) => [{ items: [...latest.items].toReversed() }, []],
    }
    const store = createLeanactStore(program)
    const { container } = render(<LeanactView store={store} />)
    const before = [...container.querySelectorAll<HTMLInputElement>("li > input")]

    fireEvent.click(assertNotNull(container.querySelector("button"), "button"))

    const after = [...container.querySelectorAll<HTMLInputElement>("li > input")]
    expect(after[0]).toBe(before[1])
    expect(after[1]).toBe(before[0])
    expect(after[0]?.value).toBe("b")
    expect(after[1]?.value).toBe("a")
  })

  test("useSyncExternalStore sees a stable snapshot reference between transitions", () => {
    const program: LeanactProgram<{ count: number }, never, never> = {
      init: () => ({ count: 0 }),
      view: (state) => ({
        ctor: "elem",
        tag: "p",
        attrs: [],
        children: [{ ctor: "text", value: String(state.count) }],
      }),
      dispatch: (_rendered, latest) => [{ count: latest.count + 1 }, []],
    }
    const store = createLeanactStore(program)
    const snapshots: LeanactSnapshot<{ count: number }>[] = []
    const Probe = (): ReactNode => {
      snapshots.push(useLeanact(store))
      return null
    }
    const { rerender } = render(<Probe />)
    rerender(<Probe />)
    expect(snapshots[1]).toBe(snapshots[0])

    // The store transition itself re-renders the subscriber with a fresh
    // snapshot object; a later parent re-render sees the same reference.
    act(() => {
      store.dispatchEvent(store.getSnapshot().state, 0n, { ctor: "unit" })
    })
    expect(snapshots).toHaveLength(3)
    expect(snapshots[2]).not.toBe(snapshots[1])

    rerender(<Probe />)
    expect(snapshots[3]).toBe(snapshots[2])
    expect(snapshots).toHaveLength(4)
  })
})
