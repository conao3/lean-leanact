import { defineConfig, type ViteUserConfig } from "vite-plus"

const config: ViteUserConfig = defineConfig({
  fmt: {
    semi: false,
    singleQuote: false,
    trailingComma: "all",
    sortPackageJson: false,
    ignorePatterns: [
      "lake-manifest.json",
      "**/lake-manifest.json",
      "examples/todo/web/src/_lean/**",
      "examples/todo/web/dist/**",
      "**/.leanfran/**",
      "**/leanfran.manifest.json",
      "**/leanfran.lock",
    ],
  },
  lint: {
    categories: { correctness: "error", suspicious: "warn" },
    ignorePatterns: [
      "node_modules",
      "dist",
      ".direnv",
      ".lake",
      "examples/todo/web/src/_lean",
      "examples/todo/web/dist",
    ],
    options: { typeAware: true, typeCheck: true },
  },
  test: {
    include: ["packages/*/test/**/*.test.{ts,tsx}", "examples/todo/web/test/**/*.test.{ts,tsx}"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    testTimeout: 30_000,
  },
  run: {
    tasks: {
      check: { command: "vp check && vp test", cache: { env: ["TSRS_BINARY"] } },
    },
  },
})

export default config
