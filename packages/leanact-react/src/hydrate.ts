import { createElement } from "react"
import { hydrateRoot } from "react-dom/client"
import type { HydrationOptions, Root } from "react-dom/client"
import { LeanactView } from "./render.ts"
import type { LeanactViewProps } from "./render.ts"

/** Pin the initial snapshot while React attaches listeners, then follow live updates. */
export function hydrateLeanact<State, Msg>(
  container: Element | Document,
  props: LeanactViewProps<State, Msg>,
  options?: HydrationOptions,
): Root {
  const serverSnapshot = props.serverSnapshot ?? props.store.getSnapshot()
  return hydrateRoot(
    container,
    createElement(LeanactView<State, Msg>, { ...props, serverSnapshot }),
    options,
  )
}
