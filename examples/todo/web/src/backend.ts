import type { Todo_TodoItem } from "./_lean/Todo/Api.ts"

export interface TodoBackend {
  readonly postTodo: (title: string) => Promise<void>
  readonly search: (items: readonly Todo_TodoItem[], query: string) => Promise<readonly bigint[]>
}

export interface SimulatedLatency {
  readonly post: number
  readonly search: (query: string) => number
}

const defaultLatency: SimulatedLatency = {
  post: 250,
  search: (query) => Math.max(120, 600 - query.length * 120),
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export function findMatches(items: readonly Todo_TodoItem[], query: string): readonly bigint[] {
  const needle = query.toLocaleLowerCase()
  return items
    .filter((item) => item.title.toLocaleLowerCase().includes(needle))
    .map((item) => item.id)
}

export function createSimulatedBackend(latency: SimulatedLatency = defaultLatency): TodoBackend {
  return {
    postTodo: () => wait(latency.post),
    search: async (items, query) => {
      const ids = findMatches(items, query)
      await wait(latency.search(query))
      return ids
    },
  }
}
