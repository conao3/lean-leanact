import Leanact

open Leanact Leanact.Patterns

namespace LeanactTest

/-! ## Harness -/

structure Case where
  name : String
  ok : Bool

def check (name : String) (ok : Bool) : Case := ⟨name, ok⟩

/-! ## Hiccup -/

inductive Msg where
  | inc
  | save
  | edit (value : String)
  | toggle (value : Bool)
  | keyPressed (key : String)
  | rated (stars : Nat)
  deriving Repr, DecidableEq

def decodeRating : Payload → Option Msg
  | .text "five" => some (.rated 5)
  | _ => none

def labelled (label : String) : VNode Msg :=
  hiccup! [button { className := "primary", "aria-label" := "Add", onClick := .inc }
    (Html.text label)]

def rows (names : List String) : List (VNode Msg) :=
  names.map fun name => hiccup! [li { key := name } (Html.text name)]

def page (names : List String) (error : Option String) : VNode Msg :=
  hiccup! [section { id := "todos", "data-testid" := "page" }
    [h1 "Todos"]
    [form { onSubmit := .save }
      [input { type := "text", value := "", onInput := .edit, onKeyDown := .keyPressed }]
      [input { type := "checkbox", checked := true, onCheck := .toggle }]
      (labelled "Add")]
    ?(error.map fun message => hiccup! [p { role := "alert" } (Html.text message)])
    [ul ..(rows names)]
    [fragment "a" [hr] "b"]
    [foreign "Rating" { "max" := "5", onClick := .rated 1 } [span "stars"]]]

def text (value : String) : Wire := .text value

def expectedPage : Wire :=
  .elem "section" [.prop "id" "todos", .prop "data-testid" "page"]
    [.elem "h1" [] [text "Todos"],
     .elem "form" [.on "submit" 0]
      [.elem "input" [.prop "type" "text", .prop "value" "", .on "input" 1, .on "keydown" 2] [],
       .elem "input" [.prop "type" "checkbox", .boolProp "checked" true, .on "check" 3] [],
       .elem "button" [.prop "className" "primary", .prop "aria-label" "Add", .on "click" 4]
        [text "Add"]],
     .elem "p" [.prop "role" "alert"] [text "offline"],
     .elem "ul" []
      [.elem "li" [.key "x"] [text "x"], .elem "li" [.key "y"] [text "y"]],
     .fragment [text "a", .elem "hr" [] [], text "b"],
     .foreign "Rating" [.prop "max" "5", .on "click" 5] [.elem "span" [] [text "stars"]]]

/-- Every tag of the notation, next to the string it must produce. -/
def tags : List (VNode Msg × String) := [
  (hiccup! [div], "div"), (hiccup! [span], "span"), (hiccup! [button], "button"),
  (hiccup! [form], "form"), (hiccup! [input], "input"), (hiccup! [textarea], "textarea"),
  (hiccup! [select], "select"), (hiccup! [option], "option"), (hiccup! [label], "label"),
  (hiccup! [ul], "ul"), (hiccup! [ol], "ol"), (hiccup! [li], "li"), (hiccup! [h1], "h1"),
  (hiccup! [h2], "h2"), (hiccup! [h3], "h3"), (hiccup! [p], "p"), (hiccup! [section], "section"),
  (hiccup! [header], "header"), (hiccup! [main], "main"), (hiccup! [footer], "footer"),
  (hiccup! [nav], "nav"), (hiccup! [article], "article"), (hiccup! [aside], "aside"),
  (hiccup! [a], "a"), (hiccup! [code], "code"), (hiccup! [pre], "pre"),
  (hiccup! [strong], "strong"), (hiccup! [small], "small"), (hiccup! [hr], "hr")]

/-- Attribute helpers, next to the attribute the renderer must receive. -/
def attrs : List (Attr Msg × WAttr) := [
  (H.className "x", .prop "className" "x"), (H.id "x", .prop "id" "x"),
  (H.htmlFor "x", .prop "htmlFor" "x"), (H.type "x", .prop "type" "x"),
  (H.value "x", .prop "value" "x"), (H.placeholder "x", .prop "placeholder" "x"),
  (H.name "x", .prop "name" "x"), (H.role "x", .prop "role" "x"),
  (H.title "x", .prop "title" "x"), (H.href "x", .prop "href" "x"),
  (H.tabIndex 0, .prop "tabIndex" "0"), (H.tabIndex (-1), .prop "tabIndex" "-1"),
  (H.disabled true, .boolProp "disabled" true), (H.checked false, .boolProp "checked" false),
  (H.readOnly true, .boolProp "readOnly" true), (H.autoFocus true, .boolProp "autoFocus" true),
  (H.required true, .boolProp "required" true),
  (H.ariaHidden true, .boolProp "aria-hidden" true), (H.key "x", .key "x"),
  (H.prop "lang" "ja", .prop "lang" "ja"), (H.boolProp "hidden" true, .boolProp "hidden" true),
  (H.onClick .inc, .on "click" 0), (H.onSubmit .save, .on "submit" 0),
  (H.onInput .edit, .on "input" 0), (H.onCheck .toggle, .on "check" 0),
  (H.onKeyDown .keyPressed, .on "keydown" 0), (H.onCustom "rate" decodeRating, .on "rate" 0)]

/-- Tag names stay ordinary identifiers in a module that imports the notation. -/
def tagNamesAsIdentifiers (div p span : Nat) : Nat :=
  let a := div + p
  let li := span
  let code := fun (main : Nat) => main * 2
  let fragment := 1
  let foreign := 2
  let header := (p, span).1
  code (a + li) + fragment + foreign + header

structure Tags where
  label : Nat
  input : Nat

def optionalChild (node : Option (VNode Msg)) : VNode Msg := hiccup! [div "x" ?(node) "y"]

def spliceMiddle (nodes : List (VNode Msg)) : VNode Msg := hiccup! [div "x" ..(nodes) "y"]

def hiccupCases : List Case := [
  check "page expands to the expected tree" ((page ["x", "y"] (some "offline")).toWire == expectedPage),
  check "page without an error omits the alert"
    (!(page [] none).toWire.anyElem fun tag _ => tag == "p"),
  check "every tag expands to its own name"
    (tags.all fun (node, name) => node.toWire == .elem name [] []),
  check "every attribute helper wires to its property"
    (attrs.all fun (attr, wired) => (Html.div [attr] []).toWire == .elem "div" [wired] []),
  check "section uses the reserved word as a tag"
    ((hiccup! [section "s"] : VNode Msg).toWire == .elem "section" [] [text "s"]),
  check "a trailing comma is allowed in attributes"
    ((hiccup! [div { id := "d", }] : VNode Msg).toWire == .elem "div" [.prop "id" "d"] []),
  check "optional child present"
    ((optionalChild (some (Html.text "m"))).toWire == .elem "div" [] [text "x", text "m", text "y"]),
  check "optional child absent"
    ((optionalChild none).toWire == .elem "div" [] [text "x", text "y"]),
  check "splice keeps the order around it"
    ((spliceMiddle [Html.text "1", Html.text "2"]).toWire ==
      .elem "div" [] [text "x", text "1", text "2", text "y"]),
  check "top-level fragment and foreign"
    ((hiccup! [fragment "a"] : VNode Msg).toWire == .fragment [text "a"] &&
      (hiccup! [foreign "Chart"] : VNode Msg).toWire == .foreign "Chart" [] []),
  check "combinators build the same tree as the notation"
    ((Html.section [H.id "s"] [Html.input [H.type "text"], Html.hr [], Html.main [] []] :
        VNode Msg).toWire ==
      (hiccup! [section { id := "s" } [input { type := "text" }] [hr] [main]] : VNode Msg).toWire),
  check "tag names are ordinary identifiers"
    (tagNamesAsIdentifiers 1 2 3 == 17 && ({ label := 1, input := 2 } : Tags).input == 2)]

/-! ## Wire -/

def pageTree : VNode Msg := page ["x", "y"] (some "offline")

def custom : VNode Msg := Html.foreign "Rating" [H.onCustom "rate" decodeRating] []

def wideList (n : Nat) : VNode Msg :=
  Html.ul [] ((List.range n).map fun i => Html.li [H.key (natToString i), H.onClick (.rated i)] [])

def wideCase (n : Nat) : Case :=
  let list := wideList n
  let wired := list.wire
  let count := match wired.1 with
    | .elem _ _ children => children.length
    | _ => 0
  check s!"a list of {n} rows keeps every row and handler"
    (count == n && wired.2.size == n && wired.1.allHandlersInBounds n &&
      !wired.1.allHandlersInBounds (n - 1) &&
      wired.1.collectHandlers == List.range n &&
      wired.1.hasEvent "click" && !wired.1.hasEvent "submit" &&
      !(wired.1.anyElem fun tag _ => tag == "p") &&
      wired.1 == list.toWire &&
      list.resolve (n - 1) .unit == some (.rated (n - 1)) && list.resolve n .unit == none)

def wireCases : List Case := [
  check "handlers are numbered in document order"
    (pageTree.toWire.collectHandlers == [0, 1, 2, 3, 4, 5] && pageTree.wire.2.size == 6),
  check "click and submit resolve from a unit payload"
    (pageTree.resolve 4 .unit == some .inc && pageTree.resolve 0 .unit == some .save),
  check "input and keydown resolve from a text payload"
    (pageTree.resolve 1 (.text "にほn") == some (.edit "にほn") &&
      pageTree.resolve 2 (.text "Enter") == some (.keyPressed "Enter")),
  check "check resolves from a bool payload"
    (pageTree.resolve 3 (.bool false) == some (.toggle false)),
  check "a payload of the wrong shape resolves to nothing"
    (pageTree.resolve 4 (.text "x") == none && pageTree.resolve 1 .unit == none &&
      pageTree.resolve 1 (.bool true) == none && pageTree.resolve 3 (.text "true") == none),
  check "an unknown handler resolves to nothing" (pageTree.resolve 6 .unit == none),
  check "a custom event decodes its own payload"
    (custom.toWire == .foreign "Rating" [.on "rate" 0] [] &&
      custom.resolve 0 (.text "five") == some (.rated 5) &&
      custom.resolve 0 (.text "six") == none && custom.resolve 0 .unit == none),
  check "text has no handlers"
    ((Html.text "t" : VNode Msg).toWire == text "t" &&
      (Html.text "t" : VNode Msg).toWire.collectHandlers == []),
  check "equality distinguishes trees"
    (expectedPage != text "" && text "a" != text "b" &&
      Wire.fragment [text "a"] != Wire.fragment [text "a", text "a"] &&
      Wire.elem "p" [] [] != Wire.foreign "p" [] [] &&
      Wire.elem "p" [.key "1"] [] != Wire.elem "p" [.key "2"] []),
  check "inspection finds elements, properties and events"
    (expectedPage.anyElem (fun tag attrs => tag == "button" && WAttr.hasProp attrs "aria-label" "Add") &&
      expectedPage.anyElem (fun _ attrs => WAttr.hasBoolProp attrs "checked" true) &&
      !expectedPage.anyElem (fun _ attrs => WAttr.hasBoolProp attrs "disabled" true) &&
      expectedPage.hasEvent "check" && !expectedPage.hasEvent "rate" && custom.toWire.hasEvent "rate"),
  wideCase 5000,
  wideCase 200000]

/-! ## Program -/

structure Counter where
  count : Nat := 0
  locked : Bool := false
  deriving Repr, DecidableEq

inductive CounterMsg where
  | add (n : Nat)
  | lock
  deriving Repr, DecidableEq

def counter : Program Counter CounterMsg String where
  init := {}
  update m
    | .add n => ({ m with count := m.count + n }, ["add " ++ natToString n, "saved"])
    | .lock => ({ m with locked := true }, [])
  view m :=
    if m.locked then hiccup! [p "locked"]
    else hiccup! [div [button { onClick := .add (m.count + 1) } "Add"] [button { onClick := .lock } "Lock"]]

def splitStep : SplitModel Bool Nat → LocalEvent Unit Nat → SplitModel Bool Nat × List String :=
  splitUpdate (fun isOpen _ => !isOpen) (fun total n => (total + n, ["add"]))

def submitButton (pending : Bool) (label : String) : VNode Msg :=
  hiccup! [form { onSubmit := .save } [button { disabled := pending } (Html.text label)]]

/-- Properties of a view reduce to properties of the wire tree without unfolding the notation. -/
theorem submitButton_disabled_iff_pending (pending : Bool) (label : String) :
    ((submitButton pending label).toWire.anyElem fun tag attrs =>
      tag == "button" && WAttr.hasBoolProp attrs "disabled" true) = pending := by
  cases pending <;> rfl

def programCases : List Case := [
  check "render wires the view" (counter.render ⟨0, true⟩ == .elem "p" [] [text "locked"]),
  check "the message comes from the rendered view and applies to the latest model"
    (counter.dispatch ⟨1, false⟩ ⟨10, false⟩ 0 .unit == (⟨12, false⟩, ["add 2", "saved"])),
  check "an event of a view that is no longer current still resolves"
    (counter.dispatch ⟨0, false⟩ ⟨5, true⟩ 0 .unit == (⟨6, true⟩, ["add 1", "saved"])),
  check "a handler missing from the rendered view changes nothing"
    (counter.dispatch ⟨0, true⟩ ⟨5, false⟩ 0 .unit == (⟨5, false⟩, []) &&
      counter.dispatch ⟨0, false⟩ ⟨5, false⟩ 2 .unit == (⟨5, false⟩, [])),
  check "a payload of the wrong shape changes nothing"
    (counter.dispatch ⟨0, false⟩ ⟨5, false⟩ 0 (.text "x") == (⟨5, false⟩, [])),
  check "replay emits commands in order"
    (counter.replay counter.init [.add 1, .lock, .add 2] ==
      (⟨3, true⟩, ["add 1", "saved", "add 2", "saved"])),
  check "replay handles a long log"
    ((counter.replay counter.init (List.replicate 200000 (.add 1))).1.count == 200000),
  check "a local operation leaves the domain alone"
    (splitStep ⟨false, 3⟩ (.localOp ()) == (⟨true, 3⟩, [])),
  check "a domain message leaves the display alone"
    (splitStep ⟨false, 3⟩ (.domain 4) == (⟨false, 7⟩, ["add"]))]

/-! ## Patterns -/

def singleFlightCases : List Case :=
  let first := ({} : SingleFlight).start
  let retried := (first.1.finish 0).1.start
  [check "a request starts when idle" (first == (⟨1, some 0⟩, some 0)),
   check "a second start is refused" (first.1.start == (first.1, none)),
   check "a stale finish is ignored" (first.1.finish 7 == (first.1, false)),
   check "a finish while idle is ignored" (({} : SingleFlight).finish 0 == ({}, false)),
   check "a matching finish clears" (first.1.finish 0 == (⟨1, none⟩, true)),
   check "a duplicate response cannot finish the next request"
    (retried.2 == some 1 && retried.1.finish 0 == (retried.1, false))]

def draftCases : List Case :=
  let typed := (({} : RevisionedDraft).edit "に").edit "にほn"
  let sent := typed.submit
  let edited := sent.1.edit "にほん"
  [check "an edit keeps the exact text"
    (typed.text == "にほn" && typed.revision == 2 && (typed.edit "  x\n").text == "  x\n"),
   check "submit records the revision"
    (sent.2 == some ⟨0, 2⟩ && sent.1.pending == some ⟨0, 2⟩ && sent.1.text == "にほn"),
   check "submit while pending does nothing" (sent.1.submit == (sent.1, none)),
   check "success clears an unedited draft"
    ((sent.1.succeed 0).text == "" && (sent.1.succeed 0).pending == none),
   check "success keeps an edited draft"
    ((edited.succeed 0).text == "にほん" && (edited.succeed 0).pending == none),
   check "a stale success is ignored" (sent.1.succeed 1 == sent.1 && typed.succeed 0 == typed),
   check "failure keeps the text"
    ((sent.1.fail 0).text == "にほn" && (sent.1.fail 0).pending == none),
   check "a stale failure is ignored" (sent.1.fail 1 == sent.1 && typed.fail 0 == typed),
   check "a retry uses a new id" ((sent.1.fail 0).submit.2 == some ⟨1, 2⟩)]

def searchCases : List Case :=
  let first := LatestSearch.setQuery {} "a"
  let second := LatestSearch.setQuery first "ab "
  let answered := LatestSearch.receive second second.current "found"
  let remounted := LatestSearch.remount second
  [check "a query is kept verbatim" (second.query == "ab "),
   check "the current response is shown" (answered.result == some "found"),
   check "a stale response is ignored"
    (LatestSearch.receive second first.current "old" == second),
   check "a new query clears the previous result"
    ((LatestSearch.setQuery answered "abc").result == none),
   check "a response from before a remount is ignored"
    (LatestSearch.receive remounted second.current "old" == remounted),
   check "tickets of different mounts differ for the same query count"
    ((LatestSearch.setQuery (LatestSearch.remount {}) "a").current != first.current)]

/-! ## Numbers -/

def numberCases : List Case := [
  check "natToString agrees with toString"
    (([0, 1, 9, 10, 11, 99, 100, 101, 4096, 18446744073709551616] ++ List.range 300).all
      fun n => natToString n == toString n),
  check "intToString agrees with toString"
    ([-1, 0, 1, -10, 42, -18446744073709551616].all fun (n : Int) => intToString n == toString n)]

/-! ## Server rendering -/

def renders (wire : Wire) (html : String) : Bool :=
  match Ssr.renderToString wire with
  | .ok actual => actual == html
  | .error _ => false

def rejected (wire : Wire) : Bool :=
  match Ssr.renderToString wire with
  | .error _ => true
  | .ok _ => false

def ssrCases : List Case :=
  let attack := "\"'><img src=x onerror=\"bad()\">&lt;日本語"
  let escaped := "&quot;&#x27;&gt;&lt;img src=x onerror=&quot;bad()&quot;&gt;&amp;lt;日本語"
  [check "React SSR fixture" (renders
    (.elem "button" [.key "private", .prop "title" attack, .on "click" 7]
      [.text attack, .fragment [.text "0"]])
    ("<button title=\"" ++ escaped ++ "\">" ++ escaped ++ "<!-- -->0</button>")),
   check "entities are data" (Ssr.escapeHtml "&amp;&#39;" == "&amp;amp;&amp;#39;"),
   check "empty fragments preserve text boundaries" (renders
    (.fragment [.text "a", .text "", .fragment [], .text "b", .elem "hr" [] [], .text "c"])
    "a<!-- -->b<hr/>c"),
   check "boolean and aliased attributes" (renders
    (.elem "input" [.prop "className" "a", .boolProp "disabled" true,
      .boolProp "required" false, .boolProp "aria-hidden" false] [])
    "<input class=\"a\" disabled=\"\" aria-hidden=\"false\"/>"),
   check "reject unsafe markup" ([
    Wire.elem "script" [] [.text attack], .elem "div><script" [] [],
    .elem "div" [.prop "data-x onmouseover" attack] [],
    .elem "div" [.prop "onclick" attack] [], .elem "br" [] [.text "x"],
    .foreign "Badge" [] []].all rejected)]

def cases : List Case :=
  hiccupCases ++ wireCases ++ programCases ++ singleFlightCases ++ draftCases ++ searchCases ++
    numberCases ++ ssrCases

end LeanactTest

def main : IO UInt32 := do
  let failed := LeanactTest.cases.filter (!·.ok)
  for case in failed do
    IO.eprintln s!"FAIL {case.name}"
  IO.println s!"{LeanactTest.cases.length - failed.length}/{LeanactTest.cases.length} tests passed"
  return if failed.isEmpty then 0 else 1
