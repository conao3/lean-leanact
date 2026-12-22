.PHONY: check
check: check-stack check-toolchain format-check keel test check-ts
	lake env lean -DwarningAsError=true scripts/Audit.lean

.PHONY: build
build:
	lake build --wfail Leanact leanact_test

.PHONY: test
test:
	lake test

.PHONY: format-check
format-check:
	treefmt --ci

.PHONY: keel
keel: build
	leankeel --output text source check-source --config leankeel.toml --paths Leanact.lean Leanact TestMain.lean

.PHONY: audit
audit:
	lake -d audit build --wfail

.PHONY: install
install:
	vp install --frozen-lockfile

.PHONY: check-ts
check-ts: install
	vp check && vp test

.PHONY: check-toolchain
check-toolchain:
	expected="$$(sed 's|^leanprover/lean4:v||' lean-toolchain)" && \
		actual="$$(lean --version | sed -n 's/^Lean (version \([^,)]*\).*/\1/p' | head -n 1)" && \
		test "$$actual" = "$$expected"
	cmp lean-toolchain audit/lean-toolchain

.PHONY: check-stack
check-stack:
	git ls-files --error-unmatch AGENTS.md README.md LICENSE Makefile flake.nix flake.lock \
		lakefile.toml lake-manifest.json lean-toolchain leankeel.toml lefthook.yml \
		audit/lakefile.toml audit/lake-manifest.json audit/lean-toolchain \
		packages/leanact-react/package.json package.json pnpm-lock.yaml pnpm-workspace.yaml \
		tsconfig.base.json vite.config.ts \
		.github/workflows/ci.yml .github/workflows/actions.lock >/dev/null
