// @vitest-environment happy-dom

import { act, fireEvent } from "@testing-library/react"
import { useId } from "react"
import { expect, test, vi } from "vite-plus/test"
import { createLeanactStore, hydrateLeanact } from "../src/index.ts"
import type { LeanactProgram, WireNode } from "../src/index.ts"
import { renderLeanactToString } from "../src/server.ts"

const makeProgram = (text: string): LeanactProgram<number, number, never> => ({
  init: () => 0,
  view: (count) => ({
    ctor: "elem",
    tag: "button",
    attrs: [
      { ctor: "key", value: "private" },
      { ctor: "prop", name: "title", value: text },
      { ctor: "on", event: "click", handler: 7n },
    ],
    children: [
      { ctor: "text", value: text },
      { ctor: "fragment", children: [{ ctor: "text", value: String(count) }] },
    ],
  }),
  dispatch: (rendered, latest, handler) => [latest + (handler === 7n ? rendered + 1 : 0), []],
  update: (_, n) => [n, []],
})

const program = makeProgram('日本語 & "hello"')

test("escaped markup hydrates in place and replays the rendered handler", async () => {
  const text = '日本語 & "hello"'
  const html = renderLeanactToString({ store: createLeanactStore(program) })
  const container = document.createElement("div")
  container.innerHTML = html
  const button = container.querySelector("button")!
  expect(button.title).toBe(text)
  expect(button.textContent).toBe(text + "0")
  expect(button.children).toHaveLength(0)
  const store = createLeanactStore(program)
  const onRecoverableError = vi.fn()
  const root = await act(async () => hydrateLeanact(container, { store }, { onRecoverableError }))
  try {
    expect(container.firstChild).toBe(button)
    fireEvent.click(button)
    fireEvent.click(button)
    expect(button.textContent).toBe(text + "3")
    expect(onRecoverableError).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
  }
})

const view = (n: number): WireNode => ({
  ctor: "foreign",
  name: "Badge",
  attrs: [],
  children: [{ ctor: "text", value: String(n) }],
})
function Badge({ children }: { children: readonly React.ReactNode[] }) {
  const id = useId()
  return <span id={id}>{children}</span>
}
test("a pinned server snapshot hydrates foreign useId before catching up", async () => {
  const store = createLeanactStore({ ...program, view })
  const foreign = { Badge }
  const serverSnapshot = store.getSnapshot()
  const options = { identifierPrefix: "badge-", onRecoverableError: vi.fn() }
  const container = document.createElement("div")
  container.innerHTML = renderLeanactToString({ store, foreign }, options)
  const badge = container.firstElementChild!
  expect(badge.id).toContain("badge-")
  store.send(42)
  const root = await act(async () =>
    hydrateLeanact(container, { store, foreign, serverSnapshot }, options),
  )
  try {
    expect(container.firstChild).toBe(badge)
    expect(badge.textContent).toBe("42")
    expect(options.onRecoverableError).not.toHaveBeenCalled()
  } finally {
    act(() => root.unmount())
  }
})
