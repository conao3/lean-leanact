.PHONY: check
check: check-stack check-toolchain format-check keel test check-examples check-ts
	lake env lean -DwarningAsError=true scripts/Audit.lean

.PHONY: build
build:
	lake build --wfail Leanact leanact_test

.PHONY: build-examples
build-examples:
	lake -d examples/todo build --wfail

.PHONY: test
test:
	lake test

.PHONY: format-check
format-check:
	treefmt --ci

.PHONY: keel
keel: build build-examples
	leankeel --output text source check-source --config leankeel.toml --paths Leanact.lean Leanact TestMain.lean
	cd examples/todo && leankeel --output text source check-source --config ../../leankeel.toml --paths Todo.lean Todo

.PHONY: audit
audit:
	lake -d audit build --wfail

.PHONY: generate
generate: build-examples
	cd examples/todo && leanfran generate

.PHONY: check-examples
check-examples: generate
	git diff --exit-code -- examples/todo/web/src/_lean
	test -z "$$(git ls-files --others --exclude-standard -- examples/todo/web/src/_lean)"

.PHONY: install
install:
	vp install --frozen-lockfile

.PHONY: check-ts
check-ts: install
	vp check && vp test

.PHONY: build-web
build-web: install
	pnpm --dir examples/todo/web build

.PHONY: check-toolchain
check-toolchain:
	expected="$$(sed 's|^leanprover/lean4:v||' lean-toolchain)" && \
		actual="$$(lean --version | sed -n 's/^Lean (version \([^,)]*\).*/\1/p' | head -n 1)" && \
		test "$$actual" = "$$expected"
	cmp lean-toolchain audit/lean-toolchain
	cmp lean-toolchain examples/todo/lean-toolchain

.PHONY: check-stack
check-stack:
	git ls-files --error-unmatch AGENTS.md README.md LICENSE Makefile flake.nix flake.lock \
		lakefile.toml lake-manifest.json lean-toolchain leankeel.toml lefthook.yml \
		audit/lakefile.toml audit/lake-manifest.json audit/lean-toolchain \
		examples/todo/lakefile.toml examples/todo/lake-manifest.json examples/todo/lean-toolchain \
		examples/todo/leanfran.toml examples/todo/web/package.json \
		examples/todo/web/src/_lean/Todo/Api.ts examples/todo/web/dist/index.html \
		package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json vite.config.ts \
		.github/workflows/ci.yml .github/workflows/actions.lock >/dev/null
