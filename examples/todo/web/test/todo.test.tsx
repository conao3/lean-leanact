// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vite-plus/test"
import { App } from "../src/App.tsx"
import { createSimulatedBackend, findMatches } from "../src/backend.ts"
import type { TodoBackend } from "../src/backend.ts"
import { createTodoStore } from "../src/store.ts"
import type { TodoStore } from "../src/store.ts"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

interface Call {
  readonly argument: string
  readonly succeed: () => Promise<void>
  readonly fail: () => Promise<void>
}

interface Harness {
  readonly store: TodoStore
  readonly posts: readonly Call[]
  readonly searches: readonly Call[]
  readonly errors: readonly unknown[]
}

function call<T>(argument: string, value: T): readonly [Call, Promise<T>] {
  let settle: ((succeeded: boolean) => void) | undefined
  const promise = new Promise<T>((resolve, reject) => {
    settle = (succeeded) => {
      if (succeeded) {
        resolve(value)
      } else {
        reject(new Error("offline"))
      }
    }
  })
  const finish = (succeeded: boolean) =>
    act(async () => {
      settle?.(succeeded)
      await promise.catch(() => undefined)
    })
  return [{ argument, succeed: () => finish(true), fail: () => finish(false) }, promise]
}

function mount(): Harness {
  const posts: Call[] = []
  const searches: Call[] = []
  const errors: unknown[] = []
  const backend: TodoBackend = {
    postTodo: (title) => {
      const [entry, promise] = call<void>(title, undefined)
      posts.push(entry)
      return promise
    },
    search: (items, query) => {
      const [entry, promise] = call(query, findMatches(items, query))
      searches.push(entry)
      return promise
    },
  }
  const store = createTodoStore({ backend, onError: (error) => errors.push(error) })
  render(<App store={store} />)
  return { store, posts, searches, errors }
}

function at(calls: readonly Call[], index: number): Call {
  const entry = calls[index]
  if (entry === undefined) {
    throw new Error(`No call ${index}`)
  }
  return entry
}

const draftInput = () => screen.getByTestId<HTMLInputElement>("todo-input")
const searchInput = () => screen.getByTestId<HTMLInputElement>("search-input")
const submitButton = () => screen.getByTestId<HTMLButtonElement>("todo-submit")
const titles = () => screen.queryAllByRole("checkbox").map((box) => box.parentElement?.textContent)
const pills = () => screen.getAllByTestId("status-pill").map((pill) => pill.textContent)
const filterTab = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Filter tasks" })).getByRole("button", { name })

function type(input: HTMLInputElement, value: string): void {
  fireEvent.change(input, { target: { value } })
}

function submit(): void {
  fireEvent.submit(screen.getByTestId("todo-form"))
}

const seeded = [
  "Book train tickets to Kyoto",
  "Send the monthly invoice",
  "Pick up bread and coffee",
]

test("renders the seeded tasks and the foreign components", () => {
  mount()
  expect(titles()).toEqual(seeded)
  expect(pills()).toEqual(["2 tasks left"])
  expect(document.querySelectorAll('svg[data-icon="plus"]')).toHaveLength(1)
  expect(document.querySelectorAll('svg[data-icon="trash"]')).toHaveLength(3)
})

test("adding a task disables submit until the request succeeds", async () => {
  const { posts } = mount()
  type(draftInput(), "  Water the plants ")
  fireEvent.click(submitButton())
  expect(submitButton().disabled).toBe(true)
  expect(submitButton().textContent).toBe("Adding...")
  expect(titles()).toEqual(seeded)

  await at(posts, 0).succeed()
  expect(titles()).toEqual([...seeded, "Water the plants"])
  expect(draftInput().value).toBe("")
  expect(submitButton().disabled).toBe(false)
  expect(submitButton().textContent).toBe("Add")
  expect(document.activeElement).toBe(draftInput())
})

test("a second submit while the first is in flight sends nothing", async () => {
  const { posts } = mount()
  type(draftInput(), "Call the bank")
  submit()
  submit()
  expect(posts.map((post) => post.argument)).toEqual(["Call the bank"])

  await at(posts, 0).succeed()
  expect(titles()).toEqual([...seeded, "Call the bank"])
})

test("text typed while a submit is in flight survives its success", async () => {
  const { posts } = mount()
  type(draftInput(), "First")
  submit()
  type(draftInput(), "Second")
  await at(posts, 0).succeed()
  expect(titles()).toEqual([...seeded, "First"])
  expect(draftInput().value).toBe("Second")

  submit()
  expect(at(posts, 1).argument).toBe("Second")
})

test("Japanese text and emoji are kept verbatim", async () => {
  const { posts } = mount()
  for (const text of ["g", "ぎゅ", "ぎゅうにゅう", "牛乳を買う 🥛"]) {
    type(draftInput(), text)
    expect(draftInput().value).toBe(text)
  }
  submit()
  expect(at(posts, 0).argument).toBe("牛乳を買う 🥛")
  await at(posts, 0).succeed()
  expect(titles()).toEqual([...seeded, "牛乳を買う 🥛"])
})

test("a blank title is not submitted", () => {
  const { posts } = mount()
  type(draftInput(), " \u3000 ")
  submit()
  expect(posts).toHaveLength(0)
  expect(submitButton().disabled).toBe(false)
  expect(draftInput().value).toBe(" \u3000 ")
})

test("a failed request keeps the draft and can be retried", async () => {
  const { posts, errors } = mount()
  type(draftInput(), "Renew passport")
  submit()
  await at(posts, 0).fail()
  expect(screen.getByRole("alert").textContent).toContain("could not be added")
  expect(draftInput().value).toBe("Renew passport")
  expect(titles()).toEqual(seeded)
  expect(errors).toHaveLength(1)

  submit()
  expect(screen.queryByRole("alert")).toBeNull()
  await at(posts, 1).succeed()
  expect(titles()).toEqual([...seeded, "Renew passport"])
})

test("switching the filter keeps the draft and the pending request", () => {
  const { store } = mount()
  type(draftInput(), "Draft")
  submit()
  const before = store.getState().domain

  fireEvent.click(filterTab(/^Active/))
  expect(titles()).toEqual([seeded[0], seeded[2]])
  expect(filterTab(/^Active/).getAttribute("aria-pressed")).toBe("true")
  fireEvent.click(filterTab(/^Completed/))
  expect(titles()).toEqual([seeded[1]])
  fireEvent.click(filterTab(/^All/))
  expect(titles()).toEqual(seeded)

  expect(store.getState().domain).toEqual(before)
  expect(draftInput().value).toBe("Draft")
  expect(submitButton().disabled).toBe(true)
})

test("toggling, deleting and clearing tasks update the list", () => {
  mount()
  fireEvent.click(screen.getByRole("checkbox", { name: "Pick up bread and coffee" }))
  expect(
    screen.getByRole<HTMLInputElement>("checkbox", { name: "Pick up bread and coffee" }).checked,
  ).toBe(true)
  expect(pills()).toEqual(["1 task left"])

  fireEvent.click(screen.getByRole("button", { name: "Delete Send the monthly invoice" }))
  expect(titles()).toEqual([seeded[0], seeded[2]])

  fireEvent.click(screen.getByRole("button", { name: "Clear completed" }))
  expect(titles()).toEqual([seeded[0]])
  expect(screen.queryByRole("button", { name: "Clear completed" })).toBeNull()
})

test("a late response to an earlier search is ignored", async () => {
  const { store, searches } = mount()
  type(searchInput(), "a")
  type(searchInput(), "ab")
  type(searchInput(), "a")
  expect(searches.map((search) => search.argument)).toEqual(["a", "ab", "a"])

  await at(searches, 0).succeed()
  await at(searches, 1).succeed()
  expect(store.getState().domain.matchingIds).toBeNull()
  expect(pills()).toEqual(["2 tasks left", "Searching..."])
  expect(titles()).toEqual(seeded)

  await at(searches, 2).succeed()
  expect(pills()).toEqual(["2 tasks left", "2 matches"])
  expect(titles()).toEqual([seeded[0], seeded[2]])
})

test("clearing the query drops the search still in flight", async () => {
  const { searches } = mount()
  type(searchInput(), "bread")
  type(searchInput(), "")
  await at(searches, 0).succeed()
  expect(titles()).toEqual(seeded)
  expect(pills()).toEqual(["2 tasks left"])
})

test("a task added during a search shows up once the search has run again", async () => {
  const { posts, searches } = mount()
  type(searchInput(), "bread")
  await at(searches, 0).succeed()
  type(draftInput(), "Bake bread")
  submit()
  await at(posts, 0).succeed()
  await at(searches, 1).succeed()
  expect(titles()).toEqual(["Pick up bread and coffee", "Bake bread"])
  expect(pills()).toEqual(["3 tasks left", "2 matches"])
})

test("the simulated backend answers short queries after longer ones", async () => {
  vi.useFakeTimers()
  const store = createTodoStore({
    backend: createSimulatedBackend(),
    onError: (error) => {
      throw error
    },
  })
  render(<App store={store} />)
  type(searchInput(), "b")
  type(searchInput(), "bread")
  await act(() => vi.advanceTimersByTimeAsync(200))
  expect(titles()).toEqual(["Pick up bread and coffee"])
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(titles()).toEqual(["Pick up bread and coffee"])

  type(draftInput(), "Water the plants")
  submit()
  await act(() => vi.advanceTimersByTimeAsync(249))
  expect(submitButton().disabled).toBe(true)
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(submitButton().disabled).toBe(false)
})
