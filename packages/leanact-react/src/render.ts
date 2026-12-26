import { Fragment, createElement, useRef, useState, useSyncExternalStore } from "react"
import type { ChangeEvent, FormEvent, KeyboardEvent, ReactNode, SyntheticEvent } from "react"
import type { LeanactSnapshot, LeanactStore } from "./store.ts"
import type { WireNode, WirePayload } from "./types.ts"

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

function wireKey(node: WireNode): string | undefined {
  if (node.ctor !== "elem" && node.ctor !== "foreign") return undefined
  for (const attr of node.attrs) {
    if (attr.ctor === "key") {
      return attr.value
    }
  }
  return undefined
}

/** Separate positional and explicit keys even when a wire key looks generated. */
function renderChildren<State>(
  children: readonly WireNode[],
  rendered: State,
  onEvent: WireEventHandler<State>,
  foreign: ForeignRegistry | undefined,
): ReactNode[] {
  return children.map((child, index) => {
    const key = wireKey(child)
    return renderNode(child, rendered, onEvent, foreign, key === undefined ? index : `wire:${key}`)
  })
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

// DOM identity survives rerenders. Track the originating field so a bubbling
// shortcut on an ancestor does not block keys from a different field.
const composing = new WeakMap<EventTarget, EventTarget>()

function startComposition(event: SyntheticEvent): void {
  composing.set(event.currentTarget, event.target)
}

function endComposition(event: SyntheticEvent): void {
  if (composing.get(event.currentTarget) === event.target) {
    composing.delete(event.currentTarget)
  }
}

type Field = HTMLInputElement | HTMLTextAreaElement

/** Keep controlled preedit text local so React cannot restore the old store value. */
function TextField({
  tag,
  props,
  commit,
}: {
  tag: string
  props: Record<string, unknown>
  commit: (value: string) => void
}): ReactNode {
  const [draft, setDraft] = useState<string>()
  const initial = useRef<string | undefined>(undefined)
  const committed = useRef<string | undefined>(undefined)

  function finish(event: SyntheticEvent<Field>): void {
    const { value } = event.currentTarget
    const before = initial.current
    initial.current = undefined
    setDraft(undefined)
    if (
      (before !== undefined && before !== value) ||
      (before === undefined && draft !== undefined)
    ) {
      committed.current = value
      commit(value)
    }
  }

  return createElement(tag, {
    ...props,
    value: props.value === undefined ? undefined : (draft ?? props.value),
    onCompositionStart(event: SyntheticEvent<Field>) {
      initial.current = event.currentTarget.value
      committed.current = undefined
    },
    onCompositionEnd: finish,
    onBlur: finish,
    onChange(event: ChangeEvent<Field>) {
      const { value } = event.currentTarget
      if (
        initial.current !== undefined ||
        ("isComposing" in event.nativeEvent && event.nativeEvent.isComposing)
      ) {
        setDraft(value)
        return
      }
      setDraft(undefined)
      // Some browsers also send a final input after compositionend.
      const duplicate = committed.current === value
      committed.current = undefined
      if (!duplicate) commit(value)
    },
  })
}

/** Whether a key press belongs to an IME, such as the Enter that confirms a conversion. */
function isImeKey(event: KeyboardEvent): boolean {
  // Safari ends the composition before the confirming keydown and marks it with keyCode 229.
  return (
    composing.get(event.currentTarget) === event.target ||
    event.nativeEvent.isComposing ||
    event.nativeEvent.keyCode === 229
  )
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
  return renderNode(node, rendered, onEvent, foreign, wireKey(node) ?? fallbackKey)
}

// Assignment to "__proto__" would invoke the inherited setter on an ordinary object.
function setEntry<T>(record: Record<string, T>, name: string, value: T): void {
  Object.defineProperty(record, name, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  })
}

function renderNode<State>(
  node: WireNode,
  rendered: State,
  onEvent: WireEventHandler<State>,
  foreign: ForeignRegistry | undefined,
  key: string | number | undefined,
): ReactNode {
  switch (node.ctor) {
    case "text":
      return node.value
    case "fragment": {
      const props = childrenProp(renderChildren(node.children, rendered, onEvent, foreign))
      return createElement(Fragment, key === undefined ? props : { ...props, key })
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
                  const field = composing.get(event.currentTarget)
                  if (field instanceof Node && event.currentTarget.contains(field)) return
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
      if (props.onKeyDown || props.onSubmit) {
        props.onCompositionStartCapture = startComposition
        props.onCompositionEndCapture = endComposition
        props.onBlurCapture = endComposition
      }
      Object.assign(props, childrenProp(renderChildren(node.children, rendered, onEvent, foreign)))
      if (
        inputHandler !== undefined &&
        checkHandler === undefined &&
        (node.tag === "textarea" || node.tag === "input")
      ) {
        const handler = inputHandler
        return createElement(TextField, {
          key,
          tag: node.tag,
          props,
          commit: (value: string) => onEvent(rendered, handler, { ctor: "text", value }),
        })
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
          case "boolProp":
            setEntry(props, attr.name, attr.value)
            break
          case "on":
            setEntry(events, attr.event, attr.handler)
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
export function useLeanact<State, Msg>(
  store: LeanactStore<State, Msg>,
  serverSnapshot?: LeanactSnapshot<State>,
): LeanactSnapshot<State> {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => serverSnapshot ?? store.getSnapshot(),
  )
}

export interface LeanactViewProps<State, Msg> {
  readonly store: LeanactStore<State, Msg>
  readonly serverSnapshot?: LeanactSnapshot<State>
  readonly foreign?: ForeignRegistry
}

/** Mounts a Leanact program as a React component. */
export function LeanactView<State, Msg>({
  store,
  serverSnapshot,
  foreign,
}: LeanactViewProps<State, Msg>): ReactNode {
  const snapshot = useLeanact(store, serverSnapshot)
  return renderWire(snapshot.wire, snapshot.state, store.dispatchEvent, foreign)
}
