import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { createSimulatedBackend } from "./backend.ts"
import "./index.css"
import { createTodoStore } from "./store.ts"

const root = document.querySelector("#root")
if (root === null) {
  throw new Error("Missing #root element")
}

const store = createTodoStore({
  backend: createSimulatedBackend(),
  onError: (error) => {
    console.error(error)
  },
})

createRoot(root).render(
  <StrictMode>
    <App store={store} />
  </StrictMode>,
)
