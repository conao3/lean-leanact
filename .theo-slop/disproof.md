# Independent disproof at 14cfce126f85c023879a5fe6ed66c531ac835b72

Of four audit findings, three bugs survived and one test edit was rejected. No vetoes. Including the two supplementary proposals gives four survivors and two rejections.

The pin differs from the baseline only in Stage 1 files. Reviewed api-surface.before.txt against affected declarations and callers. No API, test or implementation changes. In temporary copies, vp check and 75 React tests passed on Node 26.12.0. Focused probes used Node 24.22.3 and locked React 19.3.1. Lean 4.35.0 built with --wfail, passed 61 tests and audited 1070 declarations. Nix was unavailable for the full make check.

## Victim-Sleep Veto

No sleep removal proposed. Protect store.test.ts:217 and its waitFor. The timer delivers the command result after the initial loading assertion and notification. Synchronous substitution would eliminate the intermediate observation.

### A1 (survived) Store notification can fail to terminate

packages/leanact-react/src/store.ts:58-74,109-142

One send changed state from 0 to 1 and emitted one command. A listener that removed and re-added itself until its fourth call logged 1, 2, 3, 4, cmd. The live Set iterator visits each insertion. Without the cap notify never returns to the command drain. No nested send was needed.

store.test.ts:145 and :389 cover ordinary unsubscribe and nested send. useLeanact passes subscribe to useSyncExternalStore. Bound notification to the current transition, honor pending removals and retain nested sends, error handling and command order. Do not change live command iteration.

### A2 (survived) A positional key can take a keyed row's DOM identity

packages/leanact-react/src/render.ts:34-55,241-267,299-308

Rendered fragment [unkeyed A, keyed B] and reversed it with React DOM flushSync. With wire key 0 (string), B retained its li. With leanact:0, both initial keys were leanact:0, React warned and the new first li was not the original B. H.key and Attr.wire accept arbitrary strings.

edge-cases.test.tsx:38 covers 0 and render.test.tsx:551 covers keyed reorders. Isolate generated and explicit sibling identities across elements, TextField, fragments and foreign wrappers. Preserve root keys and caller fallbackKey (render.test.tsx:37-54), stable keys across reorders, foreign hook state and SSR/hydration parity.

### A3 (survived) Foreign dictionaries lose a valid string name

packages/leanact-react/src/render.ts:272-303

Inside a mounted registered Box, Object.hasOwn was false for both __proto__ entries and neither value matched ok or 7n. The constructor control passed both ownership and value checks. Ordinary object assignment invokes the inherited setter for these primitives. Registry membership checks only protect component lookup.

H.prop and H.onCustom pass names through Attr.wire. ForeignProps exposes string records consumed by Stepper in foreign.test.tsx:63-80. Define own enumerable data entries while preserving ordinary object behavior, boolean values, last-write semantics, emit and children. Test inside Box.

### A4 (disproved) Repeated decimal examples do not justify a test edit

TestMain.lean:303-308

Intersecting the literal list with range 300 gives 0, 1, 9, 10, 11, 99, 100 and 101. The 310 entries have the same 302 distinct values as the range plus 4096 and 18446744073709551616. The overlap is real. It removes only eight pure comparisons on success and no test case.

Keep the visible decimal boundaries and both number checks. Leanact/Html.lean:8-16 also proves agreement. The Stage 1 median of 290.753 ms measures the whole lake test process, with no paired evidence of meaningful speedup. Reject as low-signal churn.

## Supplementary proposals

### 10wh (survived) Native HTML escaping

Leanact/Ssr.lean:13-43,81,104-109

Recompiled the 10wh.md harness with Lean 4.35.0 and leanc -O3. Repeated each block 30,000 times, discarded one warmup pair and alternated AB and BA for 12 measured pairs. All outputs matched. The table uses geometric mean A/B and the lower endpoint of the same paired 95% log interval as Stage 1.

| Block | Output bytes | Speedup | Lower 95% endpoint |
|---|---:|---:|---:|
| Stage 1 mixed | 930000 | 12.57x | 10.19x |
| abcdefghi | 270000 | 7.82x | 7.50x |
| 日本語🍀 | 390000 | 4.16x | 4.01x |
| Five escapable characters in Stage 1 order | 750000 | 16.18x | 15.31x |

In a temporary copy of Ssr.lean, Lean checked direct s = escapeHtml s for every String using String.foldl_eq_foldl_toList and induction on the character list with a generalized accumulator. Each step appends exactly encode c to the accumulator's character list. Only standard axioms were reported. Keep the public definition and its reduction behavior for downstream proofs, using a proved compiler rewrite for native execution. Preserve escapeHtml_safe, attribute_safe, text_safe and TestMain.lean:326-329. Results apply only to long inputs in the escape function. No whole-render or short-string speedup is claimed.

### ci-wins (disproved) No verified CI cache saving

.github/workflows/ci.yml:25-26, Makefile:2-19, flake.nix:70-96

Both steps build and test Lean. The isolated derivation uses a filtered source tree and installs the executable. Reusing local Lake outputs (3.440 vs 0.435 seconds in Stage 1) does not measure substituting this derivation on Actions. No cache hit rate, transfer cost or job delta was measured.

Keep both checks and the separate mutation job. No workflow or lock change.
