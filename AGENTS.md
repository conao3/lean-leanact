# leanact development

Keep the Lean version in `lean-toolchain`, `audit/lean-toolchain`,
`examples/todo/lean-toolchain`, and the Nix shell in sync (`make check-toolchain`
verifies `lean --version` against `lean-toolchain`). The core `Leanact` library
depends only on Lean 4 core (`Init` / `Std`).

## Repository layout

- `Leanact.lean` and `Leanact/` (`Html.lean`, `Hiccup.lean`, `Wire.lean`,
  `Program.lean`, `Patterns.lean`): public Lean 4 library. `VNode` and handler
  closures stay inside Lean; only the monomorphic `Wire` tree crosses the
  TypeScript boundary.
- `TestMain.lean`: Lean unit tests (`leanact_test`).
- `audit/`: separate Lake package running `leanassay` mutation checks against
  `Leanact` functions and theorems.
- `packages/leanact-react/`: thin React 19 renderer and store runtime. Declares
  structural TypeScript types matching `Leanact.Wire` without importing
  app-generated modules.
- `examples/todo/`: independent Lake package (`[[require]] path = "../.."`)
  compiled to TypeScript with `leanfran generate` (`leanfran.toml`) and mounted
  in React 19 + Tailwind CSS v4 under `examples/todo/web/`. Prebuilt
  `examples/todo/web/src/_lean/` and `examples/todo/web/dist/` are committed so
  `nix run` works offline.
- `scripts/`: `Audit.lean` (transitive axiom audit) and `serve-demo.mjs`
  (loopback static server for `nix run`).

## Stack notes

- The React 19 demo under `examples/todo/web/` uses Tailwind CSS v4 and
  `lucide-react`, keeping state and UI rendering inside Lean via `leanact`
  rather than TanStack Router/Query or React Aria Components so the runtime
  boundary stays minimal and verifiable. A custom `foreign` component adapter
  demonstrates interop with ordinary React components.

## Checks

- Run `nix fmt` after editing `flake.nix`.
- Run `nix develop -c make check` before committing. CI and Lefthook run the
  same target.
- Run `nix develop -c make audit` separately after editing library functions or
  proofs.
- Run `nix develop -c make generate` after changing `examples/todo/Todo/`.
- Run `nix build` and `nix run . -- --port 0` to verify the packaged demo.
- Regenerate workflow locks with `gh actions-lock --no-interactive` and verify
  with `gh actions-lock --verify`.

## Guarantees and boundaries

- `Leanact.Wire` proves that every emitted event handler index is within the
  returned handler table (`wire_handlers_in_bounds`) and that wiring preserves
  node structure and stack safety on wide trees.
- `Leanact.Program` proves event replay composition (`replay_append`), invalid
  handler index stability (`dispatch_invalid_handler_noop`), and domain
  isolation for local display operations.
- `Leanact.Patterns` proves single-flight submission, revisioned draft
  preservation, stale ticket rejection, and verbatim input preservation.
- `examples/todo/Todo/View.lean` proves view-to-update invariants linking the
  emitted `Wire` tree to domain state (such as disabled submit while pending).
- Proofs cover pure state transitions, emitted command lists, and `Wire` trees.
  Network delivery, server execution, DOM rendering, and IME behavior are
  verified by automated TypeScript/React tests and live browser checks.
