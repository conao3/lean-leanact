/-!
Virtual DOM nodes whose event handlers are pure functions into the application's message type.
-/

namespace Leanact

/-- Decimal digits of a natural number. -/
def natToString (n : Nat) : String :=
  String.ofList (Nat.toDigits 10 n)

/-- `natToString` agrees with the standard library's decimal formatting. -/
theorem natToString_eq_toString (n : Nat) : natToString n = toString n :=
  Nat.toString_eq_ofList_toDigits.symm

theorem natToString_zero : natToString 0 = "0" := by
  rw [natToString, Nat.toDigits_zero]

theorem natToString_nonempty (n : Nat) : natToString n ≠ "" := by
  intro h
  have := congrArg String.toList h
  simp [natToString, Nat.toDigits_ne_nil] at this

/-- Decimal digits of an integer, with a leading minus sign for negative values. -/
def intToString : Int → String
  | .ofNat n => natToString n
  | .negSucc n => "-" ++ natToString (n + 1)

/-- `intToString` agrees with the standard library's decimal formatting. -/
theorem intToString_eq_toString (n : Int) : intToString n = toString n := by
  cases n <;> simp only [intToString, natToString_eq_toString] <;> rfl

/-- The data a DOM event carries across the renderer boundary. -/
inductive Payload where
  | unit
  | text (value : String)
  | bool (value : Bool)
  deriving Repr, DecidableEq

/-- An attribute of an element whose events produce values of type `Ev`. -/
inductive Attr (Ev : Type) where
  | prop (name : String) (value : String)
  | boolProp (name : String) (value : Bool)
  | key (value : String)
  | onClick (ev : Ev)
  | onSubmit (ev : Ev)
  | onInput (build : String → Ev)
  | onCheck (build : Bool → Ev)
  | onKeyDown (build : String → Ev)
  | onCustom (event : String) (decode : Payload → Option Ev)

/-- A virtual DOM node whose events produce values of type `Ev`. -/
inductive VNode (Ev : Type) where
  | text (value : String)
  | elem (tag : String) (attrs : List (Attr Ev)) (children : List (VNode Ev))
  | fragment (children : List (VNode Ev))
  | foreign (name : String) (attrs : List (Attr Ev)) (children : List (VNode Ev))

/-!
Attribute helpers. `hiccup!` expands an attribute `name := value` to `Leanact.H.name value`, so
every one-argument function in this namespace is usable as a Hiccup attribute.
-/
namespace H

variable {Ev : Type}

def prop (name value : String) : Attr Ev := .prop name value
def boolProp (name : String) (value : Bool) : Attr Ev := .boolProp name value

def className (value : String) : Attr Ev := .prop "className" value
def id (value : String) : Attr Ev := .prop "id" value
def htmlFor (value : String) : Attr Ev := .prop "htmlFor" value
def type (value : String) : Attr Ev := .prop "type" value
def value (value : String) : Attr Ev := .prop "value" value
def placeholder (value : String) : Attr Ev := .prop "placeholder" value
def name (value : String) : Attr Ev := .prop "name" value
def role (value : String) : Attr Ev := .prop "role" value
def title (value : String) : Attr Ev := .prop "title" value
def href (value : String) : Attr Ev := .prop "href" value
def tabIndex (value : Int) : Attr Ev := .prop "tabIndex" (intToString value)

def disabled (value : Bool) : Attr Ev := .boolProp "disabled" value
def checked (value : Bool) : Attr Ev := .boolProp "checked" value
def readOnly (value : Bool) : Attr Ev := .boolProp "readOnly" value
def autoFocus (value : Bool) : Attr Ev := .boolProp "autoFocus" value
def required (value : Bool) : Attr Ev := .boolProp "required" value
def ariaHidden (value : Bool) : Attr Ev := .boolProp "aria-hidden" value

def key (value : String) : Attr Ev := .key value
def onClick (ev : Ev) : Attr Ev := .onClick ev
def onSubmit (ev : Ev) : Attr Ev := .onSubmit ev
def onInput (build : String → Ev) : Attr Ev := .onInput build
def onCheck (build : Bool → Ev) : Attr Ev := .onCheck build
def onKeyDown (build : String → Ev) : Attr Ev := .onKeyDown build
def onCustom (event : String) (decode : Payload → Option Ev) : Attr Ev := .onCustom event decode

end H

/-! Element constructors. -/
namespace Html

variable {Ev : Type}

def text (value : String) : VNode Ev := .text value

def el (tag : String) (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev :=
  .elem tag attrs children

def fragment (children : List (VNode Ev)) : VNode Ev := .fragment children

/-- A component implemented by the host and registered with the renderer under `name`. -/
def foreign (name : String) (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev :=
  .foreign name attrs children

def div (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "div" attrs children
def span (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "span" attrs children
def button (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "button" attrs children
def form (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "form" attrs children
def textarea (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "textarea" attrs children
def select (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "select" attrs children
def option (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "option" attrs children
def label (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "label" attrs children
def ul (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "ul" attrs children
def ol (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "ol" attrs children
def li (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "li" attrs children
def h1 (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "h1" attrs children
def h2 (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "h2" attrs children
def h3 (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "h3" attrs children
def p (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "p" attrs children
def «section» (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "section" attrs children
def header (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "header" attrs children
def main (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "main" attrs children
def footer (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "footer" attrs children
def nav (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "nav" attrs children
def article (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "article" attrs children
def aside (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "aside" attrs children
def a (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "a" attrs children
def code (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "code" attrs children
def pre (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "pre" attrs children
def strong (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "strong" attrs children
def small (attrs : List (Attr Ev)) (children : List (VNode Ev)) : VNode Ev := el "small" attrs children

/-- `input` is a void element, so it takes no children. -/
def input (attrs : List (Attr Ev)) : VNode Ev := el "input" attrs []

/-- `hr` is a void element, so it takes no children. -/
def hr (attrs : List (Attr Ev)) : VNode Ev := el "hr" attrs []

end Html

end Leanact
