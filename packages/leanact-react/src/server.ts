import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { LeanactView } from "./render.ts"
import type { LeanactViewProps } from "./render.ts"
import type { WireNode } from "./types.ts"

// These elements and attributes interpret strings as code or markup. React's
// ordinary HTML text escaping does not apply to those contexts.
function checkContexts(node: WireNode): void {
  if (node.ctor === "text") return
  if (node.ctor === "elem") {
    if (/^(script|style|noscript|plaintext|xmp|iframe|noembed|noframes)$/i.test(node.tag)) {
      throw new Error(`leanact: unsupported SSR element "${node.tag}"`)
    }
    for (const attr of node.attrs) {
      if (
        (attr.ctor === "prop" || attr.ctor === "boolProp") &&
        /^(on|srcdoc$|dangerouslysetinnerhtml$)/i.test(attr.name)
      ) {
        throw new Error(`leanact: unsupported SSR property "${attr.name}"`)
      }
    }
  }
  node.children.forEach(checkContexts)
}

/** Render the same component tree and useId prefix as hydrateLeanact. */
export function renderLeanactToString<State, Msg>(
  props: LeanactViewProps<State, Msg>,
  options?: { identifierPrefix?: string },
): string {
  const serverSnapshot = props.serverSnapshot ?? props.store.getSnapshot()
  checkContexts(serverSnapshot.wire)
  return renderToString(
    createElement(LeanactView<State, Msg>, { ...props, serverSnapshot }),
    options,
  )
}
