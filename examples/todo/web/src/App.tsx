import { LeanactView } from "@conao3/leanact-react"
import type { ReactNode } from "react"
import { foreign } from "./foreign.tsx"
import type { TodoStore } from "./store.ts"

export function App({ store }: { readonly store: TodoStore }): ReactNode {
  return <LeanactView foreign={foreign} store={store} />
}
