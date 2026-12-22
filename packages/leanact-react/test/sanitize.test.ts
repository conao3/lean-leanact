import { describe, expect, test } from "vite-plus/test"
import { sanitizeLeanString } from "../src/sanitize.ts"

describe("sanitizeLeanString", () => {
  test("returns well-formed strings unchanged (same reference)", () => {
    const value = "hello こんにちは 🍣Legacy"
    expect(sanitizeLeanString(value)).toBe(value)
  })

  test("replaces a lone high surrogate with U+FFFD", () => {
    expect(sanitizeLeanString("\ud83d")).toBe("\uFFFD")
  })

  test("replaces a lone low surrogate with U+FFFD", () => {
    expect(sanitizeLeanString("\ude00")).toBe("\uFFFD")
  })

  test("keeps valid surrogate pairs (emoji) intact", () => {
    const sanitized = sanitizeLeanString("a👍b")
    expect(sanitized).toBe("a👍b")
    expect(sanitized.length).toBe(4)
  })

  test("sanitizes mixed well-formed and lone-surrogate content", () => {
    expect(sanitizeLeanString("x\ud83dy\ude00z")).toBe("x\uFFFDy\uFFFDz")
  })

  test("handles the empty string", () => {
    expect(sanitizeLeanString("")).toBe("")
  })
})
