import type { ForeignProps, ForeignRegistry } from "@conao3/leanact-react"
import { Check, Loader2, Plus, Search, Trash2, X } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

const icons: Readonly<Record<string, LucideIcon>> = {
  loader: Loader2,
  plus: Plus,
  search: Search,
  trash: Trash2,
  x: X,
}

function requiredText({ props }: ForeignProps, name: string): string {
  const value = props[name]
  if (typeof value !== "string") {
    throw new Error(`Expected the text property "${name}"`)
  }
  return value
}

function Icon({
  name,
  className,
}: {
  readonly name: string
  readonly className: string
}): ReactNode {
  const Glyph = icons[name]
  if (Glyph === undefined) {
    throw new Error(`Unknown icon "${name}"`)
  }
  return <Glyph aria-hidden className={className} data-icon={name} />
}

const pillTones: Readonly<Record<string, string>> = {
  busy: "bg-amber-100 text-amber-900",
  done: "bg-teal-100 text-teal-900",
  neutral: "bg-stone-200 text-stone-700",
  open: "bg-stone-200 text-stone-700",
}

function StatusPill({ label, tone }: { readonly label: string; readonly tone: string }): ReactNode {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium whitespace-nowrap ${pillTones[tone]}`}
      data-testid="status-pill"
    >
      {tone === "done" && <Check aria-hidden className="size-3.5" />}
      {tone === "busy" && <Loader2 aria-hidden className="size-3.5 animate-spin" />}
      {label}
    </span>
  )
}

export const foreign: ForeignRegistry = {
  Icon: (arg) => (
    <Icon className={requiredText(arg, "className")} name={requiredText(arg, "name")} />
  ),
  StatusPill: (arg) => (
    <StatusPill label={requiredText(arg, "label")} tone={requiredText(arg, "tone")} />
  ),
}
