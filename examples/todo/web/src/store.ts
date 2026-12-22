import { createLeanactStore } from "@conao3/leanact-react"
import type { LeanactStore } from "@conao3/leanact-react"
import { dispatch, init, update, view } from "./_lean/Todo/Api.ts"
import type { Todo_Cmd } from "./_lean/Todo/Api.ts"
import type { TodoBackend } from "./backend.ts"

export type TodoModel = ReturnType<typeof init>
export type TodoMsg = Parameters<typeof update>[1]
export type TodoStore = LeanactStore<TodoModel, TodoMsg>

export interface TodoStoreOptions {
  readonly backend: TodoBackend
  readonly onError: (error: unknown) => void
}

function focusInput(): void {
  const input = document.querySelector<HTMLInputElement>('[data-testid="todo-input"]')
  const active = document.activeElement
  if (active === null || active === document.body || input?.form?.contains(active) === true) {
    input?.focus()
  }
}

export function createTodoStore({ backend, onError }: TodoStoreOptions): TodoStore {
  async function run(cmd: Todo_Cmd, send: (msg: TodoMsg) => void): Promise<void> {
    switch (cmd.ctor) {
      case "postTodo": {
        const { reqId, title } = cmd
        try {
          await backend.postTodo(title)
        } catch (error) {
          onError(error)
          send({ ctor: "domain", msg: { ctor: "addFailed", reqId } })
          return
        }
        send({ ctor: "domain", msg: { ctor: "addSucceeded", reqId, title } })
        return
      }
      case "runSearch": {
        const ids = await backend.search(store.getState().domain.items, cmd.query)
        send({
          ctor: "domain",
          msg: { ctor: "searchResolved", ticket: cmd.ticket, ids: [...ids] },
        })
        return
      }
      case "focusInput":
        focusInput()
    }
  }

  const store: TodoStore = createLeanactStore<TodoModel, TodoMsg, Todo_Cmd>(
    { init, view, dispatch, update },
    {
      onCommand: (cmd, send) => {
        run(cmd, send).catch(onError)
      },
      onError,
    },
  )
  return store
}
