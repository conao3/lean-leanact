<p align="center">
  <img src="docs/assets/banner.png" alt="leanact: Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4 on React 19" width="880">
</p>

<h1 align="center">leanact</h1>

<p align="center"><strong>Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4 on React 19</strong></p>

<p align="center">
  <a href="https://github.com/conao3/lean-leanact/actions/workflows/ci.yml"><img src="https://github.com/conao3/lean-leanact/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="Apache 2.0"></a>
  <a href="lean-toolchain"><img src="https://img.shields.io/badge/Lean-v4.35.0-blue" alt="Lean 4.35.0"></a>
</p>

<p align="center">
  <a href="#write-a-verified-component">Quick start</a> |
  <a href="#what-you-can-prove">What you can prove</a> |
  <a href="#architecture-and-interop">Architecture and interop</a> |
  <a href="#development">Development</a> |
  <a href="https://sample.conao3.com/leanact/">Live demo</a>
</p>

React forms and async views often drift out of sync with their state machines: a button stays clickable while a request is in flight, a late success response wipes out a newly edited draft, or an older search reply overwrites results for a newer query. `leanact` lets you write declarative Reagent-style Hiccup views and pure Elm Architecture updates in Lean 4, prove invariants across both `view` and `update`, and render the generated TypeScript directly inside a React 19 application via [leanfran](https://github.com/conao3/lean-leanfran). `leanact` mounts as an ordinary React component and interoperates with existing React libraries.

An interactive task manager example using `leanact` is maintained in [conao3/sample](https://github.com/conao3/sample) and served at https://sample.conao3.com/leanact/.

## Name

`leanact` combines **Lean** with **React** and **act** (user actions and pure state transitions). It brings Reagent-like Hiccup ergonomics and Elm-style updates to Lean 4 while delegating DOM diffing, controlled inputs, and UI interop to React 19.

## Write a verified component

Add `leanact` to your `lakefile.toml` with `lean-toolchain` set to `leanprover/lean4:v4.35.0`:

```toml
[[require]]
name = "leanact"
git = "https://github.com/conao3/lean-leanact"
rev = "v0.1.0"
```

Define your model, pure update, Hiccup view, and a monomorphic API module for `leanfran generate`:

```lean
import Leanact

open Leanact

inductive Msg where
  | inc
  | dec

def update (count : Nat) : Msg → Nat × List Unit
  | .inc => (count + 1, [])
  | .dec => (count - 1, [])

def view (count : Nat) : VNode Msg :=
  hiccup! [div { className := "flex items-center gap-3" }
    [button { onClick := .dec, "aria-label" := "Decrease" } "-"]
    [span (Html.text (toString count))]
    [button { onClick := .inc, "aria-label" := "Increase" } "+"]]

def app : Program Nat Msg Unit where
  init := 0
  update := update
  view := view

-- Monomorphic exports for `leanfran generate`
def init : Nat := app.init
def render (n : Nat) : Wire := app.render n
def dispatch (rendered latest : Nat) (handler : Nat) (payload : Payload) : Nat × List Unit :=
  app.dispatch rendered latest handler payload
```

Mount the generated TypeScript module in React 19 with `@conao3/leanact-react`:

```tsx
import { LeanactView, createLeanactStore } from "@conao3/leanact-react"
import { dispatch, init, render } from "./_lean/Counter/Api.ts"

const store = createLeanactStore({
  init,
  view: render,
  dispatch,
})

export function Counter() {
  return <LeanactView store={store} />
}
```

## What you can prove

### Library guarantees (`Leanact/`)

- **Wire soundness (`Leanact/Wire.lean`)**: `wire_handlers_eq_range`, `wire_handlers_in_bounds`, `wire_handlers_nodup`, `resolve_out_of_bounds`, `wire_preserves_tag`, plus `LawfulBEq` and `DecidableEq` on `Wire`. Tail-recursive list wiring handles 200,000-row lists without overflowing the stack.
- **Program and local state (`Leanact/Program.lean`)**: `replay_append`, `dispatch_invalid_handler_noop`, `dispatch_uses_rendered_view_and_updates_latest`, `localOp_preserves_domain`, `domainMsg_preserves_display`.
- **Reusable async UI patterns (`Leanact/Patterns.lean`)**:
  - `SingleFlight`: `no_second_start`, `finish_stale_ignored`, `finish_matching_clears`, `restart_uses_fresh_id`
  - `RevisionedDraft`: `edit_preserves_text`, `submit_while_pending_noop`, `succeed_clears_when_unedited`, `succeed_keeps_edited_draft`, `succeed_stale_ignored`, `fail_matching_clears_preserves_text`
  - `LatestSearch` (`SearchState`): `setQuery_preserves_exact_query`, `setQuery_invalidates_prior_ticket`, `receive_stale_ignored`, `receive_current_updates`, `remount_invalidates_prior_ticket`

### View-to-update invariants

Because `view` compiles to the inspectable `Wire` tree inside Lean, applications can prove properties linking the rendered UI directly to `update` (for example, that a submit button is disabled if and only if a request is pending, and that submitting while pending leaves state unchanged and emits no commands even from a stale view).

### Proof boundary

Proofs cover pure state transitions, emitted command lists, and the emitted `Wire` tree. Network delivery, server execution, React DOM reconciliation, focus behavior, and browser IME composition sit outside the Lean proofs and are covered by Vitest runtime tests and application tests.

## Architecture and interop

```text
Lean 4 (VNode Msg, Hiccup, Program, Proofs)
   |
   |  VNode.toWire (handler closures -> indexed handler table)
   v
Monomorphic Wire tree  --[ leanfran generate ]-->  TypeScript module
                                                         |
                                                         v
                                          @conao3/leanact-react (React 19)
                                           - useSyncExternalStore snapshot cache
                                           - rendered-vs-latest event dispatch
                                           - lone UTF-16 surrogate sanitization
                                           - foreign React component registry
```

- **Two-layer Hiccup (`Leanact/Hiccup.lean`)**: `hiccup!` expands directly to typed combinators in `Leanact.Html` and `Leanact.H`. Tag names use non-reserved syntax atoms, so identifiers such as `div`, `p`, and `span` remain usable in ordinary Lean code. String attribute names (`"aria-label" := "Add"`, `"data-testid" := "todo-form"`) work alongside typed React attribute names (`className`, `htmlFor`, `onClick`, `onInput`, `onCheck`, `onSubmit`, `onKeyDown`).
- **Existing React components (`foreign`)**: Write `[foreign "StatusPill" { "label" := "1 of 3 done", "tone" := "open" }]` in Hiccup and register the React component in the `foreign` map passed to `<LeanactView />`.
  Each foreign component keeps its own hook state. Rebuilding the `foreign` map on every render does not remount it.
- **DOM events**: `onInput` and `onCheck` may be combined on one element. `onKeyDown` skips key presses that belong to an IME composition, so the Enter that confirms a conversion never reaches `update`. Custom events (`Attr.onCustom`) are delivered by foreign components through `emit`.
- **Commands and errors**: `createLeanactStore` accepts `onCommand` and `onError`. Commands run in emission order, also when `onCommand` calls `send` synchronously. A transition that throws leaves the state unchanged and reports to `onError`, which defaults to `console.error`. Payload text is sanitized automatically. Pass external text through `sanitizeLeanString` before giving it to `send`.
- **Version matrix**:

| Component                      | Version   |
| ------------------------------ | --------- |
| Lean 4                         | `v4.35.0` |
| `leanfran` CLI and npm package | `0.27.1`  |
| React                          | `19.x`    |
| Node.js                        | `26.x`    |

## Server rendering and hydration

Install React and React DOM 19. Create a fresh store per request and initialize the client store with the same state. Use identical foreign components and a matching `identifierPrefix` for React IDs.

```ts
// Server
import { renderLeanactToString } from "@conao3/leanact-react/server"

const html = renderLeanactToString({ store, foreign }, { identifierPrefix: "app-" })
```

Insert the HTML into the root container. Hydrate that container once on the client.

```ts
import { hydrateLeanact } from "@conao3/leanact-react"

const root = hydrateLeanact(
  document.getElementById("app")!,
  { store, foreign },
  {
    identifierPrefix: "app-",
  },
)
```

Hydration pins the snapshot at the time of the call. If updates can arrive earlier, capture `const serverSnapshot = store.getSnapshot()` before those updates and include it in the props. React attaches to the initial HTML and then catches up with the live store. Call `root.unmount()` to detach.

Lean servers can use `Leanact.Ssr.renderToString wire : Except String String` for ordinary HTML fragments. It supports common structural tags, buttons, labels, forms, inputs, `hr`, `br`, and a restricted set of attributes including lowercase `data-*` and `aria-*`. Keys and handlers stay out of the HTML. Unsupported elements, attributes and foreign components return an error. Use the React server entry point for foreign components and richer DOM features. Supply valid HTML nesting and unique attribute names.

`Leanact.Ssr.escapeHtml_safe`, `text_safe` and `attribute_safe` prove that text and quoted values contain only literal safe characters and five complete HTML entities. The React path uses React DOM escaping and shares test vectors with Lean. Keep markup structure, URLs and foreign components under application control. Escaping covers ordinary HTML text and quoted values only.

### IME input

During composition, text inputs and textareas with `onInput` keep preedit text locally. A changed value is delivered on completion or blur. Conversion keys are filtered on the field and its ancestors using composition events, native `isComposing` and key code 229. Form submission is suppressed during active composition. Foreign components manage their own input events.

## Development

Enter the Nix development shell (provides Lean 4.35.0, `leankeel`, Node 26, pnpm 12, and Vite+):

```sh
nix develop
```

Common targets:

```sh
make check       # Toolchain, treefmt, Lean build, leankeel, Lake tests, Vite+ check & tests, axiom audit
make audit       # Run leanassay mutation audit in audit/ (12 functions, 59 mutants, 0 holes)
nix build        # Build and test Leanact in isolation
nix run .        # Run the compiled leanact_test suite
```

## License

Apache-2.0. See [LICENSE](LICENSE).
