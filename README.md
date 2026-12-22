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
  <a href="#try-the-demo">Try the demo</a> |
  <a href="#write-a-verified-component">Write a verified component</a> |
  <a href="#what-you-can-prove">What you can prove</a> |
  <a href="#architecture-and-interop">Architecture and interop</a> |
  <a href="#development">Development</a>
</p>

React forms and async views often drift out of sync with their state machines: a button stays clickable while a request is in flight, a late success response wipes out a newly edited draft, or an older search reply overwrites results for a newer query. `leanact` lets you write declarative Reagent-style Hiccup views and pure Elm Architecture updates in Lean 4, prove invariants across both `view` and `update`, and render the generated TypeScript directly inside a React 19 application via [leanfran](https://github.com/conao3/lean-leanfran). Unlike Wasm or server-rendered Lean UI frameworks, `leanact` mounts as an ordinary React component and interoperates with existing React libraries.

## Try the demo

Run the prebuilt task manager demo directly with Nix (or `nix run .` from a local checkout):

```sh
nix run github:conao3/lean-leanact
```

The command prints the local URL (default http://127.0.0.1:4173; pass `--port 0` for an ephemeral port or `--help` for usage) and serves [examples/todo/](examples/todo/), an independent Lake package compiled to TypeScript with `leanfran generate` and mounted in React 19.

<p align="center">
  <img src="docs/assets/demo.png" alt="Tasks demo rendered by leanact on React 19" width="680">
</p>

_Sample data rendered with the light Tailwind CSS v4 theme in Chromium._

Without vs. with `leanact` on the same task form:

| Scenario                                  | Unverified JSX + ad-hoc state                               | `leanact` (`examples/todo`)                                                                            |
| ----------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Double-clicking Add before re-render      | Handler captures stale `pending` and fires a second request | Store resolves handler on `rendered`, updates `latest`; proved by `dispatch_submit_while_pending_noop` |
| Submit button vs. pending state           | Easy for JSX `disabled` flag to drift from update logic     | Emitted `Wire` tree ties `disabled` to `pending`; proved by `view_submit_disabled_iff_pending`         |
| Editing input while a submit is in flight | Late response clears the user's new draft                   | `RevisionedDraft` keeps edited text; proved by `keep_edited_draft`                                     |
| Out-of-order search responses             | Slow response for `"a"` overwrites results for `"ab"`       | `SearchState` tickets discard stale replies; proved by `stale_search_ignored`                          |
| Switching All / Active / Completed tabs   | Risk of tangling display state with domain commands         | `SplitModel` + `splitUpdate`; proved by `local_filter_isolated`                                        |

## Name

`leanact` combines **Lean** with **React** and **act** (user actions and pure state transitions). It brings Reagent-like Hiccup ergonomics and Elm-style updates to Lean 4 while delegating DOM diffing, controlled inputs, and UI interop to React 19.

## Write a verified component

Add `leanact` to your `lakefile.toml` with `lean-toolchain` set to `leanprover/lean4:v4.35.0`:

```toml
[[require]]
name = "leanact"
git = "https://github.com/conao3/lean-leanact"
rev = "master"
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
    [span (Html.text (natToString count))]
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

Use `natToString` instead of `toString` for `Nat` formatting inside views. In `leanfran` 0.27.0, `Nat.reprFast` rebuilds an internal digit table per call, whereas `natToString` uses `Nat.toDigits 10` and is proved equal to `toString` for every `Nat` (`natToString_eq_toString`).

## What you can prove

### Library guarantees (`Leanact/`)

- **Wire soundness (`Leanact/Wire.lean`)**: `wire_handlers_eq_range`, `wire_handlers_in_bounds`, `wire_handlers_nodup`, `resolve_out_of_bounds`, `wire_preserves_tag`, plus `LawfulBEq` and `DecidableEq` on `Wire`. Tail-recursive list wiring handles 200,000-row lists without overflowing the stack.
- **Program and local state (`Leanact/Program.lean`)**: `replay_append`, `dispatch_invalid_handler_noop`, `dispatch_uses_rendered_view_and_updates_latest`, `localOp_preserves_domain`, `domainMsg_preserves_display`.
- **Reusable async UI patterns (`Leanact/Patterns.lean`)**:
  - `SingleFlight`: `no_second_start`, `finish_stale_ignored`, `finish_matching_clears`, `restart_uses_fresh_id`
  - `RevisionedDraft`: `edit_preserves_text`, `submit_while_pending_noop`, `succeed_clears_when_unedited`, `succeed_keeps_edited_draft`, `succeed_stale_ignored`, `fail_matching_clears_preserves_text`
  - `LatestSearch` (`SearchState`): `setQuery_preserves_exact_query`, `setQuery_invalidates_prior_ticket`, `receive_stale_ignored`, `receive_current_updates`, `remount_invalidates_prior_ticket`

### View-to-update guarantees (`examples/todo/`)

- `view_submit_disabled_iff_pending`: the submit button in the emitted `Wire` tree has `disabled = true` if and only if `m.domain.draft.pending.isSome = true`.
- `dispatch_submit_while_pending_noop`: submitting while a request is pending leaves the state unchanged and emits no commands, even when triggered from a view rendered before the request started.
- `view_handlers_in_bounds`: every event handler index in the rendered tree lies within the handler table.

### Proof boundary

Proofs cover pure state transitions, emitted command lists, and the emitted `Wire` tree. Network delivery, server execution, React DOM reconciliation, focus behavior, and browser IME composition sit outside the Lean proofs and are covered by Vitest integration tests and browser verification.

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
- **Existing React components (`foreign`)**: Write `[foreign "StatusPill" { "label" := "1 of 3 done", "tone" := "open" }]` in Hiccup and register the React component in the `foreign` map passed to `<LeanactView />`. The demo uses `foreign` to render `lucide-react` icons and a React 19 `StatusPill` component.
- **Version matrix**:

| Component                      | Version   |
| ------------------------------ | --------- |
| Lean 4                         | `v4.35.0` |
| `leanfran` CLI and npm package | `0.27.0`  |
| React                          | `19.x`    |
| Node.js                        | `26.x`    |

## Development

Enter the Nix development shell (provides Lean 4.35.0, `leanfran` 0.27.0, `leankeel`, Node 26, pnpm 12, and Vite+):

```sh
nix develop
```

Common targets:

```sh
make check       # Toolchain, treefmt, Lean build, leankeel, Lake tests, leanfran diff, Vite+ check & tests, axiom audit
make audit       # Run leanassay mutation audit in audit/ (11 functions, 52 mutants, 0 holes)
make generate    # Regenerate examples/todo/web/src/_lean/Todo/Api.ts via leanfran
make build-web   # Rebuild examples/todo/web/dist/
nix build        # Build the packaged demo binary (leanact-demo)
nix run .        # Serve the demo on http://127.0.0.1:4173
```

## License

Apache-2.0. See [LICENSE](LICENSE).
