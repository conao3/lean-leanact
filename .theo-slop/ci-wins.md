# CI execution time

One measured opportunity in .github/workflows/ci.yml. Queue time excluded.

The check job runs make check inside nix develop and then nix build --no-link. Make's keel prerequisite builds Leanact and leanact_test and the test target runs lake test. The default derivation in flake.nix compiles and tests the same targets in a separate source tree. The isolated package check has value. Keep it and consider a trusted Nix binary cache for the default derivation, keyed by the existing Nix inputs. A hit can skip the second compilation and test on unchanged Lean inputs, including TypeScript-only changes.

On this VM, timed with Bash time around the following pair in a fresh directory containing the flake source selection, then repeated in place with the Lake outputs present.

```bash
lake build --wfail Leanact leanact_test && lake test
```

Both passed 61/61. Cold execution took 3.440 s and local reuse took 0.435 s, a **3.005 s** reduction for local build reuse. The full cold step represents 3.440 s of gross work per potential package cache hit before transfer and lookup costs. This is a VM proxy, not a measured Actions cache hit. Nix was unavailable. A miss saves zero compilation seconds. Compare actual transfer cost before enabling caching.

PR cancellation, concurrency grouping and 60/30 minute job limits already exist. No forced single-job flag or explicit workflow cache. No separate estimate for dependency downloads or the distinct mutation audit. No workflow or action lock edits required.
