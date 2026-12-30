<p align="center"><img src="docs/assets/banner.png" alt="leanact: Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4 on React" width="880"></p>
<p align="center"><strong>Reagent-inspired Hiccup UI and proved Elm Architecture for Lean 4 on React</strong></p>
<p align="center"><a href="https://github.com/conao3/lean-leanact/releases/latest"><img src="https://img.shields.io/github/v/release/conao3/lean-leanact" alt="Latest release"></a> <a href="https://github.com/conao3/lean-leanact/actions/workflows/ci.yml"><img src="https://github.com/conao3/lean-leanact/actions/workflows/ci.yml/badge.svg?branch=master" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/github/license/conao3/lean-leanact" alt="License: Apache-2.0"></a> <a href="lean-toolchain"><img src="https://img.shields.io/badge/Lean-v4.37.1-blue" alt="Lean v4.37.1"></a> <a href="https://github.com/conao3/lean-leanact/stargazers"><img src="https://img.shields.io/github/stars/conao3/lean-leanact?style=flat" alt="GitHub stars"></a></p>
<p align="center"><a href="#before-and-after">Before and after</a> | <a href="#quick-start">Quick start</a> | <a href="#what-you-can-prove">Proofs</a> | <a href="#key-capabilities">Capabilities</a> | <a href="#documentation">Docs</a> | <a href="#development">Development</a> | <a href="#name">Name</a> | <a href="#license">License</a> | <a href="https://sample.conao3.com/leanact/">Live demo</a></p>
<h1>leanact</h1>

React forms and async views drift out of sync with their state machines: a button stays enabled while a request is in flight, a late response overwrites a newly edited draft, or an older search reply clobbers a newer query. `leanact` lets you write declarative Reagent-style Hiccup views and pure Elm Architecture updates in Lean 4, prove invariants linking `view` and `update`, and mount the [leanfran](https://github.com/conao3/lean-leanfran)-generated TypeScript inside React 19.

Try the live task manager demo at [sample.conao3.com/leanact](https://sample.conao3.com/leanact/) (source in [conao3/sample](https://github.com/conao3/sample)).

## Before and after

**Before:** a React `useState` form splits `disabled` in JSX from the imperative `onSubmit` handler, so duplicate submissions can slip through and a late `save()` response can wipe edits typed while the request was in flight.

```tsx
function DraftForm({ save }: { save: (text: string) => Promise<void> }) {
  const [text, setText] = useState("")
  const [pending, setPending] = useState(false)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setPending(true)
    await save(text)
    setText("") // wipes edits typed while save() was in flight
    setPending(false)
  }

  return (
    <form onSubmit={onSubmit}>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button disabled={pending}>Save</button>
    </form>
  )
}
```

**After:** `view` compiles to an inspectable `Wire` tree in Lean 4, so Lean proves that the submit button carries `disabled = true` iff `draft.pending.isSome`.

```lean
open Leanact Leanact.Patterns

def draftView (draft : RevisionedDraft) : VNode DraftMsg :=
  hiccup! [form { onSubmit := .submit }
    [input { value := draft.text, onInput := .edit }]
    [button { disabled := draft.pending.isSome } "Save"]]

theorem saveButton_disabled_iff_pending (draft : RevisionedDraft) :
    ((draftView draft).toWire.anyElem fun tag attrs =>
      tag == "button" && WAttr.hasBoolProp attrs "disabled" true) =
      draft.pending.isSome := by
  cases draft.pending <;> rfl
```

On the update side, `RevisionedDraft.submit_while_pending_noop`, `RevisionedDraft.submit_edit_succeed_keeps_text`, and `SingleFlight.no_second_start` prove that `update` rejects duplicate submits, ignores stale replies, and preserves text typed during flight.

## Quick start

Add `leanact` to `lakefile.toml` (`lean-toolchain`: `leanprover/lean4:v4.37.1`):

```toml
[[require]]
name = "leanact"
git = "https://github.com/conao3/lean-leanact"
rev = "v0.1.0"
```

Define a model, pure update, Hiccup view, and monomorphic exports for `leanfran generate`:

```lean
import Leanact
open Leanact

inductive Msg where | inc | dec

def update (count : Nat) : Msg → Nat × List Unit
  | .inc => (count + 1, [])
  | .dec => (count - 1, [])

def view (count : Nat) : VNode Msg :=
  hiccup! [div { className := "flex items-center gap-3" }
    [button { onClick := .dec, "aria-label" := "Decrease" } "-"]
    [span (Html.text (toString count))]
    [button { onClick := .inc, "aria-label" := "Increase" } "+"]]

def app : Program Nat Msg Unit := { init := 0, update, view }
def init : Nat := app.init
def render (n : Nat) : Wire := app.render n
def dispatch (rendered latest : Nat) (h : Nat) (p : Payload) : Nat × List Unit :=
  app.dispatch rendered latest h p
```

Mount the generated TypeScript module in React 19 with `@conao3/leanact-react`:

```tsx
import { LeanactView, createLeanactStore } from "@conao3/leanact-react"
import { dispatch, init, render } from "./_lean/Counter/Api.ts"

const store = createLeanactStore({ init, view: render, dispatch })
export function Counter() {
  return <LeanactView store={store} />
}
```

## What you can prove

- **View-to-update invariants**: Because `view` compiles to an inspectable `Wire` tree inside Lean, theorems can link rendered UI to `update` (for example, proving a submit button is disabled iff a request is pending, and submitting while pending is a no-op even from a stale view).
- **Wire & Program soundness**: `Leanact/Wire.lean` proves handler index bounds, no-duplicate wiring, and tag preservation (with tail-recursive list wiring handling 200,000 rows); `Leanact/Program.lean` proves `replay_append`, invalid-handler no-ops, and local-vs-domain state separation.
- **Reusable async UI patterns**: `Leanact/Patterns.lean` ships proved `SingleFlight`, `RevisionedDraft`, and `LatestSearch` state machines that reject stale responses and preserve edited drafts.

Proofs cover pure transitions, emitted commands, and `Wire` trees; Vitest runtime tests cover network delivery, React DOM reconciliation, focus, and browser IME.

## Key capabilities

- **Two-layer Hiccup (`hiccup!`)**: Expands to typed combinators without reserving `div`, `p`, or `span`, mixing typed React props (`className`, `onClick`, `onInput`) with string attributes (`aria-*`, `data-*`).
- **Foreign React component interop**: Embed existing React components via `[foreign "StatusPill" { ... }]` while preserving their hook state across re-renders.
- **SSR & hydration**: Server-render via `@conao3/leanact-react/server` (`renderLeanactToString` / `hydrateLeanact`) or pure Lean (`Leanact.Ssr.renderToString` with proved HTML escaping).
- **IME-safe input handling**: Filters composition keys and suppresses form submit during active IME preedit.

## Documentation

- [Guide: proofs, interop, SSR & IME](docs/guide.md): Full theorem index, architecture diagram, React 19 interop, SSR/hydration snippets, IME behavior, and version matrix.

## Development

```sh
nix develop      # Lean 4.37.1, leankeel, Node 26, pnpm 12, Vite+
make check       # toolchain, treefmt, Lean build, leankeel, Lake & Vite+ tests, axiom audit
make audit       # leanassay mutation audit (12 functions, 59 mutants, 0 holes)
nix build        # build and test Leanact in isolation
```

## Name

`leanact` combines **Lean** with **React** and **act** (user actions and pure state transitions). It brings Reagent-inspired Hiccup views and proved Elm Architecture updates to Lean 4 while delegating DOM reconciliation and controlled inputs to React. `leanact` is an independent library unaffiliated with React, Meta, Elm, or the Lean FRO.

## License

[Apache-2.0](LICENSE)
