import { Fragment, createElement, useSyncExternalStore } from "react"
import type { ChangeEvent, FormEvent, KeyboardEvent, ReactNode } from "react"
import type { LeanactSnapshot, LeanactStore } from "./store.ts"
import type { WireAttr, WireNode, WirePayload } from "./types.ts"

/** Props handed to a registered `foreign` React component. */
export interface ForeignProps {
  readonly props: Readonly<Record<string, string | boolean>>
  readonly events: Readonly<Record<string, bigint>>
  readonly emit: (handler: bigint, payload?: WirePayload) => void
  readonly children: readonly ReactNode[]
}

export type ForeignRegistry = Readonly<Record<string, (arg: ForeignProps) => ReactNode>>

export type WireEventHandler<State> = (
  rendered: State,
  handler: bigint,
  payload: WirePayload,
) => void

// Legacy HTML attribute names that React spells differently. React-native
// spellings (`className`, `htmlFor`, `value`, `disabled`, `checked`,
// `aria-*`, `data-*`, ...) pass through untouched.
const DOM_NAME_MAP: Readonly<Record<string, string>> = {
  class: "className",
  for: "htmlFor",
}

// HTML void elements never receive children from `createElement`.
const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
])

function domName(name: string): string {
  return DOM_NAME_MAP[name] ?? name
}

function wireKey(attrs: readonly WireAttr[]): string | undefined {
  for (const attr of attrs) {
    if (attr.ctor === "key") {
      return attr.value
    }
  }
  return undefined
}

/**
 * Renders a `WireNode` tree into React elements. Event handlers close over
 * `rendered` (the state this tree was produced from) so the store can replay
 * them against both the rendered and the latest state.
 */
export function renderWire<State>(
  node: WireNode,
  rendered: State,
  onEvent: WireEventHandler<State>,
  foreign?: ForeignRegistry,
  fallbackKey?: string | number,
): ReactNode {
  switch (node.ctor) {
    case "text":
      return node.value
    case "fragment": {
      const children = node.children.map((child, index) =>
        renderWire(child, rendered, onEvent, foreign, index),
      )
      return createElement(
        Fragment,
        fallbackKey === undefined ? null : { key: fallbackKey },
        ...children,
      )
    }
    case "elem": {
      const props: Record<string, unknown> = {}
      for (const attr of node.attrs) {
        switch (attr.ctor) {
          case "prop":
            props[domName(attr.name)] = attr.value
            break
          case "boolProp":
            props[domName(attr.name)] = attr.value
            break
          case "key":
            // Handled below via `wireKey` so it lands on the React `key`.
            break
          case "on": {
            switch (attr.event) {
              case "click":
                props.onClick = () => onEvent(rendered, attr.handler, { ctor: "unit" })
                break
              case "submit":
                props.onSubmit = (event: FormEvent) => {
                  event.preventDefault()
                  onEvent(rendered, attr.handler, { ctor: "unit" })
                }
                break
              case "input":
                props.onChange = (
                  event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
                ) => {
                  onEvent(rendered, attr.handler, {
                    ctor: "text",
                    value: event.currentTarget.value,
                  })
                }
                break
              case "check":
                props.onChange = (event: ChangeEvent<HTMLInputElement>) => {
                  onEvent(rendered, attr.handler, {
                    ctor: "bool",
                    value: event.currentTarget.checked,
                  })
                }
                break
              case "keydown":
                props.onKeyDown = (event: KeyboardEvent) => {
                  onEvent(rendered, attr.handler, { ctor: "text", value: event.key })
                }
                break
              default:
                // Unsupported events are ignored for forward compatibility.
                break
            }
            break
          }
        }
      }
      const key = wireKey(node.attrs) ?? fallbackKey
      const attrs = key === undefined ? props : { ...props, key }
      if (VOID_ELEMENTS.has(node.tag) && node.children.length === 0) {
        return createElement(node.tag, attrs)
      }
      const children = node.children.map((child, index) =>
        renderWire(child, rendered, onEvent, foreign, index),
      )
      return createElement(node.tag, attrs, ...children)
    }
    case "foreign": {
      const component = foreign?.[node.name]
      if (component === undefined) {
        throw new Error(`leanact: foreign component "${node.name}" is not registered`)
      }
      const props: Record<string, string | boolean> = {}
      const events: Record<string, bigint> = {}
      for (const attr of node.attrs) {
        switch (attr.ctor) {
          case "prop":
            props[attr.name] = attr.value
            break
          case "boolProp":
            props[attr.name] = attr.value
            break
          case "on":
            events[attr.event] = attr.handler
            break
          case "key":
            // Foreign keys are applied to the wrapper fragment below.
            break
        }
      }
      const foreignProps: ForeignProps = {
        props,
        events,
        emit: (handler, payload) => onEvent(rendered, handler, payload ?? { ctor: "unit" }),
        children: node.children.map((child, index) =>
          renderWire(child, rendered, onEvent, foreign, index),
        ),
      }
      const content = component(foreignProps)
      const key = wireKey(node.attrs) ?? fallbackKey
      if (key === undefined) {
        return content
      }
      return createElement(Fragment, { key }, content)
    }
  }
  // Exhaustiveness guard: every WireNode variant returns above.
  throw new Error(`leanact: unsupported wire node kind: ${JSON.stringify(node)}`)
}

/** Subscribes a React component to the store via `useSyncExternalStore`. */
export function useLeanact<State, Msg>(store: LeanactStore<State, Msg>): LeanactSnapshot<State> {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}

export interface LeanactViewProps<State, Msg> {
  readonly store: LeanactStore<State, Msg>
  readonly foreign?: ForeignRegistry
}

/** Mounts a Leanact program as a React component. */
export function LeanactView<State, Msg>({
  store,
  foreign,
}: LeanactViewProps<State, Msg>): ReactNode {
  const snapshot = useLeanact(store)
  return renderWire(snapshot.wire, snapshot.state, store.dispatchEvent, foreign)
}
