import Leanact.Html

/-!
Hiccup notation for `VNode`.

```
hiccup! [button { className := "primary", "aria-label" := "Add", onClick := .add } "Add"]
```

A child is a string literal, a nested `[tag ...]` node, `(node)` for a `VNode` expression,
`..(nodes)` for a `List (VNode _)`, or `?(node)` for an `Option (VNode _)`.
Tag names are not reserved, so `div`, `p` and the rest stay usable as identifiers.
-/

namespace Leanact.Hiccup

variable {Ev : Type}

/-- Splices a list of nodes in front of the remaining children. -/
def splice (nodes rest : List (VNode Ev)) : List (VNode Ev) := nodes ++ rest

/-- Puts an optional node in front of the remaining children. -/
def optional (node : Option (VNode Ev)) (rest : List (VNode Ev)) : List (VNode Ev) :=
  match node with
  | some node => node :: rest
  | none => rest

@[simp] theorem splice_eq (nodes rest : List (VNode Ev)) : splice nodes rest = nodes ++ rest := rfl

@[simp] theorem optional_some (node : VNode Ev) (rest : List (VNode Ev)) :
    optional (some node) rest = node :: rest := rfl

@[simp] theorem optional_none (rest : List (VNode Ev)) : optional none rest = rest := rfl

end Leanact.Hiccup

declare_syntax_cat leanactTag (behavior := both)
syntax &"div" : leanactTag
syntax &"span" : leanactTag
syntax &"button" : leanactTag
syntax &"form" : leanactTag
syntax &"input" : leanactTag
syntax &"textarea" : leanactTag
syntax &"select" : leanactTag
syntax &"option" : leanactTag
syntax &"label" : leanactTag
syntax &"ul" : leanactTag
syntax &"ol" : leanactTag
syntax &"li" : leanactTag
syntax &"h1" : leanactTag
syntax &"h2" : leanactTag
syntax &"h3" : leanactTag
syntax &"p" : leanactTag
syntax &"header" : leanactTag
syntax &"main" : leanactTag
syntax &"footer" : leanactTag
syntax &"nav" : leanactTag
syntax &"article" : leanactTag
syntax &"aside" : leanactTag
syntax &"a" : leanactTag
syntax &"code" : leanactTag
syntax &"pre" : leanactTag
syntax &"strong" : leanactTag
syntax &"small" : leanactTag
syntax &"hr" : leanactTag
syntax "section" : leanactTag

declare_syntax_cat leanactAttr
syntax (ident <|> str) " := " term : leanactAttr

declare_syntax_cat leanactNode (behavior := both)
declare_syntax_cat leanactChild

syntax str : leanactChild
syntax leanactNode : leanactChild
syntax "(" term ")" : leanactChild
syntax ".." "(" term ")" : leanactChild
syntax "?" "(" term ")" : leanactChild

syntax leanactAttrs := "{" leanactAttr,*,? "}"

syntax "[" leanactTag (leanactAttrs)? leanactChild* "]" : leanactNode
syntax "[" &"foreign" str (leanactAttrs)? leanactChild* "]" : leanactNode
syntax "[" &"fragment" leanactChild* "]" : leanactNode

/-- Builds one `VNode` from Hiccup notation. -/
syntax (name := hiccup) "hiccup! " leanactNode : term

namespace Leanact.Hiccup

open Lean

def expandAttr (attr : TSyntax `leanactAttr) : MacroM Term := do
  match attr with
  | `(leanactAttr| $name:ident := $value) =>
    let helper := mkIdentFrom name (`_root_.Leanact.H ++ name.getId.eraseMacroScopes)
    `($helper $value)
  | `(leanactAttr| $name:str := $value) => `(_root_.Leanact.Attr.prop $name $value)
  | _ => Macro.throwUnsupported

def expandAttrs : Option (TSyntax ``leanactAttrs) → MacroM Term
  | none => `([])
  | some attrs => do
    match attrs with
    | `(leanactAttrs| { $attrs,* }) =>
      let attrs ← attrs.getElems.mapM expandAttr
      `([$attrs,*])
    | _ => Macro.throwUnsupported

def expandChild (child : TSyntax `leanactChild) (rest : Term) : MacroM Term := do
  match child with
  | `(leanactChild| $value:str) => `(_root_.List.cons (_root_.Leanact.VNode.text $value) $rest)
  | `(leanactChild| $node:leanactNode) => `(_root_.List.cons (hiccup! $node) $rest)
  | `(leanactChild| ($node)) => `(_root_.List.cons $node $rest)
  | `(leanactChild| ..($nodes)) => `(_root_.Leanact.Hiccup.splice $nodes $rest)
  | `(leanactChild| ?($node)) => `(_root_.Leanact.Hiccup.optional $node $rest)
  | _ => Macro.throwUnsupported

def expandChildren (children : Array (TSyntax `leanactChild)) : MacroM Term := do
  children.foldrM expandChild (← `([]))

macro_rules
  | `(hiccup! [$tag:leanactTag $[$attrs]? $children*]) => do
    let .atom _ name := tag.raw[0] | Macro.throwUnsupported
    `(_root_.Leanact.VNode.elem $(quote name) $(← expandAttrs attrs) $(← expandChildren children))
  | `(hiccup! [foreign $name $[$attrs]? $children*]) => do
    `(_root_.Leanact.VNode.foreign $name $(← expandAttrs attrs) $(← expandChildren children))
  | `(hiccup! [fragment $children*]) => do
    `(_root_.Leanact.VNode.fragment $(← expandChildren children))

end Leanact.Hiccup
