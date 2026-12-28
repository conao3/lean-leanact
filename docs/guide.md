# leanact Guide: Proofs, Interop, SSR & IME

## Library Guarantees (`Leanact/`)

- **Wire soundness (`Leanact/Wire.lean`)**: `wire_handlers_eq_range`, `wire_handlers_in_bounds`, `wire_handlers_nodup`, `resolve_out_of_bounds`, `wire_preserves_tag`, plus `LawfulBEq` and `DecidableEq` on `Wire`. Tail-recursive list wiring handles 200,000-row lists without stack overflow.
- **Program and local state (`Leanact/Program.lean`)**: `replay_append`, `dispatch_invalid_handler_noop`, `dispatch_uses_rendered_view_and_updates_latest`, `localOp_preserves_domain`, `domainMsg_preserves_display`.
- **Reusable async UI patterns (`Leanact/Patterns.lean`)**:
  - `SingleFlight`: `no_second_start`, `finish_stale_ignored`, `finish_matching_clears`, `restart_uses_fresh_id`
  - `RevisionedDraft`: `edit_preserves_text`, `submit_while_pending_noop`, `succeed_clears_when_unedited`, `succeed_keeps_edited_draft`, `succeed_stale_ignored`, `fail_matching_clears_preserves_text`
  - `LatestSearch` (`SearchState`): `setQuery_preserves_exact_query`, `setQuery_invalidates_prior_ticket`, `receive_stale_ignored`, `receive_current_updates`, `remount_invalidates_prior_ticket`

## Architecture and Interop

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

- **Two-layer Hiccup (`Leanact/Hiccup.lean`)**: `hiccup!` expands directly to typed combinators in `Leanact.Html` and `Leanact.H`. Tag names use non-reserved syntax atoms, so identifiers like `div`, `p`, and `span` remain usable in ordinary Lean code. String attributes (`"aria-label" := "Add"`, `"data-testid" := "todo-form"`) work alongside typed React attributes (`className`, `htmlFor`, `onClick`, `onInput`, `onCheck`, `onSubmit`, `onKeyDown`).
- **Foreign React components (`foreign`)**: Write `[foreign "StatusPill" { "label" := "1 of 3 done", "tone" := "open" }]` in Hiccup and pass the component map to `<LeanactView />`. Each foreign component preserves its own hook state across re-renders.
- **DOM events & commands**: `onInput` and `onCheck` can be combined on one element. `Attr.onCustom` receives events emitted by foreign components. `createLeanactStore` accepts `onCommand` (executed in emission order, even when calling `send` synchronously) and `onError` (defaults to `console.error`; throwing transitions leave state unchanged). Pass external text through `sanitizeLeanString` before `send`.

### Version Matrix

| Component                      | Version   |
| ------------------------------ | --------- |
| Lean 4                         | `v4.37.1` |
| `leanfran` CLI and npm package | `0.27.1`  |
| React                          | `19.x`    |
| Node.js                        | `26.x`    |

## Server Rendering and Hydration

Create a fresh store per request, initialize the client store with the same state, and pass identical `foreign` maps and `identifierPrefix`:

```ts
// Server
import { renderLeanactToString } from "@conao3/leanact-react/server"

const html = renderLeanactToString({ store, foreign }, { identifierPrefix: "app-" })
```

```ts
// Client
import { hydrateLeanact } from "@conao3/leanact-react"

const root = hydrateLeanact(
  document.getElementById("app")!,
  { store, foreign },
  { identifierPrefix: "app-" },
)
```

Hydration pins the snapshot at call time; if updates can arrive earlier, capture `const serverSnapshot = store.getSnapshot()` and pass it in props. Call `root.unmount()` to detach.

Lean servers can also render ordinary HTML fragments via `Leanact.Ssr.renderToString wire : Except String String` (structural tags, buttons, labels, forms, inputs, `hr`, `br`, and lowercase `data-*`/`aria-*` attributes; keys and handlers are omitted and unsupported elements/foreign components return an error). `Leanact.Ssr.escapeHtml_safe`, `text_safe`, and `attribute_safe` prove safe HTML escaping for text and quoted values.

## IME Input

During IME composition, text inputs and textareas with `onInput` retain preedit text locally and deliver changed values on completion or blur. Conversion keys are filtered using composition events, native `isComposing`, and key code 229, and form submission is suppressed while composing. Foreign components manage their own input events.
