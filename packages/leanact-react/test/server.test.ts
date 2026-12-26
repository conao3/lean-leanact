import { expect, test } from "vite-plus/test"
import { createLeanactStore } from "../src/index.ts"
import type { WireNode } from "../src/index.ts"
import { renderLeanactToString } from "../src/server.ts"

function render(wire: WireNode): string {
  const store = createLeanactStore({
    init: () => 0,
    view: () => wire,
    dispatch: () => [0, []],
  })
  return renderLeanactToString({ store })
}

const attack = '"\'><img src=x onerror="bad()">&lt;日本語'
const escaped = "&quot;&#x27;&gt;&lt;img src=x onerror=&quot;bad()&quot;&gt;&amp;lt;日本語"

test("React matches the Lean escape fixture in text and attributes", () => {
  const html = render({
    ctor: "elem",
    tag: "button",
    attrs: [
      { ctor: "key", value: "private" },
      { ctor: "prop", name: "title", value: attack },
      { ctor: "on", event: "click", handler: 7n },
    ],
    children: [
      { ctor: "text", value: attack },
      { ctor: "fragment", children: [{ ctor: "text", value: "0" }] },
    ],
  })
  expect(html).toBe(`<button title="${escaped}">${escaped}<!-- -->0</button>`)
})

test.each(["script", "STYLE", "iframe", "noscript"])("rejects nested %s", (tag) => {
  expect(() =>
    render({
      ctor: "fragment",
      children: [{ ctor: "elem", tag, attrs: [], children: [{ ctor: "text", value: attack }] }],
    }),
  ).toThrow("unsupported SSR element")
})

test.each(["onClick", "ONERROR", "srcDoc", "dangerouslySetInnerHTML"])(
  "rejects %s string props",
  (name) => {
    expect(() =>
      render({
        ctor: "elem",
        tag: "custom-widget",
        attrs: [{ ctor: "prop", name, value: attack }],
        children: [],
      }),
    ).toThrow("unsupported SSR property")
  },
)
