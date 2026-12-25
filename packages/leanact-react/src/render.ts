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
const DOM_NAME_MAP: ReadonlyMap<string, string> = new Map([
  ["class", "className"],
  ["for", "htmlFor"],
])

function domName(name: string): string {
  return DOM_NAME_MAP.get(name) ?? name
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
 * Renders siblings with an explicit key each. Positional keys carry a prefix so
 * that they never equal a wire key such as `"0"`.
 */
function renderChildren<State>(
  children: readonly WireNode[],
  rendered: State,
  onEvent: WireEventHandler<State>,
  foreign: ForeignRegistry | undefined,
): ReactNode[] {
  return children.map((child, index) =>
    renderWire(child, rendered, onEvent, foreign, `leanact:${index}`),
  )
}

/**
 * The value of the `children` prop. Siblings are passed as one array because
 * spreading a wide list into call arguments exhausts the stack, and an only
 * child is passed bare because elements such as `title` expect a single string.
 */
function childrenProp(children: readonly ReactNode[]): { children?: ReactNode } {
  if (children.length === 0) {
    return {}
  }
  return { children: children.length === 1 ? children[0] : children }
}

interface ForeignHostProps {
  readonly component: (arg: ForeignProps) => ReactNode
  readonly arg: ForeignProps
}

/**
 * Gives a foreign component its own hook state. The host has a stable identity,
 * so a registry rebuilt on every render does not remount its components.
 */
function ForeignHost({ component, arg }: ForeignHostProps): ReactNode {
  return component(arg)
}

/** Whether a key press belongs to an IME, such as the Enter that confirms a conversion. */
function isImeKey(event: KeyboardEvent): boolean {
  // Safari ends the composition before the confirming keydown and marks it with keyCode 229.
  return event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229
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
      const props = childrenProp(renderChildren(node.children, rendered, onEvent, foreign))
      return createElement(
        Fragment,
        fallbackKey === undefined ? props : { ...props, key: fallbackKey },
      )
    }
    case "elem": {
      const props: Record<string, unknown> = {}
      // React reports both `input` and `check` through `onChange`.
      let inputHandler: bigint | undefined
      let checkHandler: bigint | undefined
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
                inputHandler = attr.handler
                break
              case "check":
                checkHandler = attr.handler
                break
              case "keydown":
                props.onKeyDown = (event: KeyboardEvent) => {
                  if (!isImeKey(event)) {
                    onEvent(rendered, attr.handler, { ctor: "text", value: event.key })
                  }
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
      if (inputHandler !== undefined || checkHandler !== undefined) {
        props.onChange = (event: ChangeEvent<HTMLInputElement>) => {
          // Read before dispatching: a re-render may reset the controlled element.
          const { value, checked } = event.currentTarget
          if (inputHandler !== undefined) {
            onEvent(rendered, inputHandler, { ctor: "text", value })
          }
          if (checkHandler !== undefined) {
            onEvent(rendered, checkHandler, { ctor: "bool", value: checked })
          }
        }
      }
      Object.assign(props, childrenProp(renderChildren(node.children, rendered, onEvent, foreign)))
      const key = wireKey(node.attrs) ?? fallbackKey
      return createElement(node.tag, key === undefined ? props : { ...props, key })
    }
    case "foreign": {
      const component =
        foreign !== undefined && Object.hasOwn(foreign, node.name) ? foreign[node.name] : undefined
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
        children: renderChildren(node.children, rendered, onEvent, foreign),
      }
      // Keyed by name so that another component at the same position starts with fresh hooks.
      const content = createElement(ForeignHost, { key: node.name, component, arg: foreignProps })
      const key = wireKey(node.attrs) ?? fallbackKey
      if (key === undefined) {
        return content
      }
      return createElement(Fragment, { key }, content)
    }
  }
  // Exhaustiveness guard: every WireNode variant returns above.
  throw new Error(`leanact: unsupported wire node kind: ${(node as WireNode).ctor}`)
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
