// Structural TypeScript types for the monomorphic `Leanact.Wire` tree that
// crosses the Lean / TypeScript boundary. These mirror the default leanfran
// 0.27.0 output (`tagKey: "ctor"`, `option: "null"`) without importing any
// app-generated `_lean/` module, so this package stays decoupled from
// generated code.

export type WirePayload =
  | { readonly ctor: "unit" }
  | { readonly ctor: "text"; readonly value: string }
  | { readonly ctor: "bool"; readonly value: boolean }

export type WireAttr =
  | { readonly ctor: "prop"; readonly name: string; readonly value: string }
  | { readonly ctor: "boolProp"; readonly name: string; readonly value: boolean }
  | { readonly ctor: "key"; readonly value: string }
  | { readonly ctor: "on"; readonly event: string; readonly handler: bigint }

export type WireNode =
  | { readonly ctor: "text"; readonly value: string }
  | {
      readonly ctor: "elem"
      readonly tag: string
      readonly attrs: readonly WireAttr[]
      readonly children: readonly WireNode[]
    }
  | {
      readonly ctor: "fragment"
      readonly children: readonly WireNode[]
    }
  | {
      readonly ctor: "foreign"
      readonly name: string
      readonly attrs: readonly WireAttr[]
      readonly children: readonly WireNode[]
    }

export interface LeanactProgram<State, Msg, Cmd> {
  readonly init: () => State
  readonly view: (state: State) => WireNode
  readonly dispatch: (
    rendered: State,
    latest: State,
    handler: bigint,
    payload: WirePayload,
  ) => readonly [State, readonly Cmd[]]
  readonly update?: (state: State, msg: Msg) => readonly [State, readonly Cmd[]]
}
