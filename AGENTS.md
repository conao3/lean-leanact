# leanact development

Keep the Lean version in `lean-toolchain`, `audit/lean-toolchain`, and the Nix
shell in sync (`make check-toolchain` verifies `lean --version` against
`lean-toolchain`). The `Leanact` library depends only on Lean 4 core (`Init` /
`Std`). Keep demo applications out of this repository; interactive web demos
live in [conao3/sample](https://github.com/conao3/sample).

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
- `scripts/Audit.lean`: transitive axiom audit across all `Leanact` library
  declarations.

## Checks

- Run `nix fmt` after editing `flake.nix`.
- Run `nix develop -c make check` before committing. CI and Lefthook run the
  same target.
- Run `nix develop -c make audit` separately after editing library functions or
  proofs. CI runs it as its own job.
- Run `nix build` and `nix run .` to build and execute `leanact_test` in
  isolation.
- Regenerate workflow locks with `gh actions-lock --no-interactive` and verify
  with `gh actions-lock --verify`.

## Guarantees and boundaries

- `Leanact.Wire` proves that emitted handler indices equal `0 .. size - 1`
  (`wire_handlers_eq_range`, `wire_handlers_in_bounds`, `resolve_out_of_bounds`)
  and that wiring preserves node structure while staying stack-safe on wide
  sibling lists.
- `Leanact.Program` proves event replay composition (`replay_append`), invalid
  handler stability (`dispatch_invalid_handler_noop`), and domain isolation for
  local display operations (`localOp_preserves_domain`).
- `Leanact.Patterns` proves single-flight submission (`SingleFlight`),
  revisioned draft preservation (`RevisionedDraft`), and stale search ticket
  rejection (`LatestSearch`).
- Proofs cover pure state transitions, emitted command lists, and `Wire` trees.
  React DOM reconciliation, focus behavior, and browser IME composition are
  covered by `packages/leanact-react/test/` and downstream applications.
