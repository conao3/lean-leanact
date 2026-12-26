# Stage 1 audit

Base 02d706e3ad39c0d77c54c8d10569dfd265835d82. Evidence only. See audit.json for the reproduction steps and Stage 2 checks.

- A1. A listener that renews its subscription can keep the store in a synchronous loop. A bounded probe reached four calls on one update.
- A2. An explicit key can equal the positional fallback. Both sibling keys were `leanact:0`.
- A3. Foreign prop and event dictionaries silently lose the name `__proto__`. Both were empty in the probe.
- A4. Eight decimal inputs repeat within one Lean check. No whole test is proposed for deletion.

A1 through A3 were exercised directly against the TypeScript source with Node 26.12.0. A4 follows from the half-open range. The Lean helper, wire, program, pattern and SSR modules and React sources and tests were reviewed. No confirmed dead public declarations or vacuous whole tests. Similar store and DOM tests exercise different layers. The zero-delay timer in store.test.ts:217 exercises asynchronous feedback with a real timer. No unnecessary waits or victim sleeps flagged.

The surface file lists public Lean source declarations and TypeScript declaration output (TypeScript 5.9.3, declaration-only with noCheck). The project checker passed. A separate full tsc 5.9.3 invocation reported TS2769 on render.ts:129 for the dynamic tag createElement overload. This extra compiler is outside the pinned check and the diagnostic is excluded from the count.
