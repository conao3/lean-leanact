import Leanact

/-!
State, messages and transitions of the task manager.
-/

namespace Todo

open Leanact Leanact.Patterns

inductive Filter where
  | all
  | active
  | completed
  deriving Repr, DecidableEq

structure DisplayState where
  filter : Filter
  deriving Repr, DecidableEq

structure TodoItem where
  id : Nat
  title : String
  completed : Bool
  deriving Repr, DecidableEq

/-- `matchingIds` holds the tasks found by the last accepted search, or `none` without a query. -/
structure DomainState where
  items : List TodoItem
  nextItemId : Nat
  draft : RevisionedDraft
  addError : Bool
  search : SearchState
  matchingIds : Option (List Nat)
  deriving Repr, DecidableEq

abbrev Model := SplitModel DisplayState DomainState

inductive LocalOp where
  | setFilter (filter : Filter)
  deriving Repr, DecidableEq

inductive DomainMsg where
  | editDraft (text : String)
  | submitDraft
  | addSucceeded (reqId : Nat) (title : String)
  | addFailed (reqId : Nat)
  | toggleTodo (id : Nat)
  | deleteTodo (id : Nat)
  | clearCompleted
  | setSearch (query : String)
  | searchResolved (ticket : Ticket) (ids : List Nat)
  deriving Repr, DecidableEq

abbrev Msg := LocalEvent LocalOp DomainMsg

inductive Cmd where
  | postTodo (reqId : Nat) (title : String)
  | runSearch (ticket : Ticket) (query : String)
  | focusInput
  deriving Repr, DecidableEq

def init : Model where
  display := { filter := .all }
  domain := {
    items := [
      { id := 1, title := "Book train tickets to Kyoto", completed := false },
      { id := 2, title := "Send the monthly invoice", completed := true },
      { id := 3, title := "Pick up bread and coffee", completed := false }]
    nextItemId := 4
    draft := {}
    addError := false
    search := {}
    matchingIds := none }

/-! ## Text -/

/-- Whitespace that a title may not start or end with, including the ideographic space. -/
def isBlankChar (c : Char) : Bool :=
  c.isWhitespace || c == '\u3000'

def dropBlank : List Char → List Char
  | [] => []
  | c :: cs => if isBlankChar c then dropBlank cs else c :: cs

def trim (text : String) : String :=
  String.ofList (dropBlank (dropBlank text.toList).reverse).reverse

def matchSummary (count : Nat) : String :=
  if count == 1 then "1 match" else natToString count ++ " matches"

/-! ## Transitions -/

/-- Changes the query under a new ticket, so responses to earlier searches become stale. -/
def startSearch (d : DomainState) (query : String) : DomainState × List Cmd :=
  let search := LatestSearch.setQuery d.search query
  let needle := trim query
  if needle.isEmpty then
    ({ d with search := search, matchingIds := none }, [])
  else
    ({ d with search := search }, [.runSearch search.current needle])

/-- Replaces the tasks and repeats the current search, which was answered for the old ones. -/
def replaceItems (d : DomainState) (items : List TodoItem) : DomainState × List Cmd :=
  startSearch { d with items := items } d.search.query

def toggle (id : Nat) (item : TodoItem) : TodoItem :=
  if item.id == id then { item with completed := !item.completed } else item

def submitDraft (d : DomainState) : DomainState × List Cmd :=
  match d.draft.submit with
  | (_, none) => (d, [])
  | (draft, some request) =>
    let title := trim d.draft.text
    if title.isEmpty then (d, [.focusInput])
    else ({ d with draft := draft, addError := false }, [.postTodo request.id title])

def appendItem (d : DomainState) (title : String) : DomainState × List Cmd :=
  let item := { id := d.nextItemId, title := title, completed := false }
  replaceItems { d with nextItemId := d.nextItemId + 1 } (d.items ++ [item])

def isPendingAdd (d : DomainState) (reqId : Nat) : Bool :=
  d.draft.pending.map Request.id == some reqId

def addSucceeded (d : DomainState) (reqId : Nat) (title : String) : DomainState × List Cmd :=
  if isPendingAdd d reqId then
    let appended := appendItem { d with draft := d.draft.succeed reqId } title
    (appended.1, .focusInput :: appended.2)
  else (d, [])

def addFailed (d : DomainState) (reqId : Nat) : DomainState × List Cmd :=
  if isPendingAdd d reqId then
    ({ d with draft := d.draft.fail reqId, addError := true }, [.focusInput])
  else (d, [])

def searchResolved (d : DomainState) (ticket : Ticket) (ids : List Nat) :
    DomainState × List Cmd :=
  if ticket = d.search.current then
    let search := LatestSearch.receive d.search ticket (matchSummary ids.length)
    ({ d with search := search, matchingIds := some ids }, [])
  else (d, [])

def updateLocal (_ : DisplayState) : LocalOp → DisplayState
  | .setFilter filter => { filter := filter }

def updateDomain (d : DomainState) : DomainMsg → DomainState × List Cmd
  | .editDraft text => ({ d with draft := d.draft.edit text, addError := false }, [])
  | .submitDraft => submitDraft d
  | .addSucceeded reqId title => addSucceeded d reqId title
  | .addFailed reqId => addFailed d reqId
  | .toggleTodo id => ({ d with items := d.items.map (toggle id) }, [])
  | .deleteTodo id => replaceItems d (d.items.filter fun item => item.id != id)
  | .clearCompleted => replaceItems d (d.items.filter fun item => !item.completed)
  | .setSearch query => startSearch d query
  | .searchResolved ticket ids => searchResolved d ticket ids

def update (m : Model) (msg : Msg) : Model × List Cmd :=
  splitUpdate updateLocal updateDomain m msg

/-! ## Guarantees -/

/-- Submitting while an add request is pending changes nothing and sends nothing. -/
theorem no_second_submit (m : Model) (pending : m.domain.draft.pending.isSome = true) :
    update m (.domain .submitDraft) = (m, []) := by
  obtain ⟨request, h⟩ := Option.isSome_iff_exists.mp pending
  simp [update, splitUpdate, updateDomain, submitDraft, RevisionedDraft.submit, h]

/-- An edit stores the text exactly as the browser reported it. -/
theorem edit_preserves_exact_text (m : Model) (text : String) :
    (update m (.domain (.editDraft text))).1.domain.draft.text = text := rfl

theorem startSearch_draft (d : DomainState) (query : String) :
    (startSearch d query).1.draft = d.draft := by
  simp only [startSearch]
  split <;> rfl

/-- Text typed after a submit survives the success of that submit. -/
theorem keep_edited_draft (m : Model) (typed title : String)
    (idle : m.domain.draft.pending = none) :
    let submitted := (update m (.domain .submitDraft)).1
    let edited := (update submitted (.domain (.editDraft typed))).1
    let answered := (update edited (.domain (.addSucceeded m.domain.draft.nextId title))).1
    answered.domain.draft.text = typed ∧ answered.domain.draft.pending = none := by
  by_cases blank : (trim m.domain.draft.text).isEmpty = true
  · simp [update, splitUpdate, updateDomain, submitDraft, addSucceeded, isPendingAdd,
      RevisionedDraft.submit, RevisionedDraft.edit, idle, blank]
  · simp [update, splitUpdate, updateDomain, submitDraft, addSucceeded, isPendingAdd, appendItem,
      replaceItems, startSearch_draft, RevisionedDraft.submit, RevisionedDraft.edit,
      RevisionedDraft.succeed, idle, blank]

/-- A response to any search but the current one changes nothing. -/
theorem stale_search_ignored (m : Model) (ticket : Ticket) (ids : List Nat)
    (stale : ticket ≠ m.domain.search.current) :
    update m (.domain (.searchResolved ticket ids)) = (m, []) := by
  simp [update, splitUpdate, updateDomain, searchResolved, stale]

/-- Switching the filter leaves the tasks, the draft and the search alone. -/
theorem local_filter_isolated (m : Model) (filter : Filter) :
    (update m (.localOp (.setFilter filter))).1.domain = m.domain ∧
      (update m (.localOp (.setFilter filter))).2 = [] :=
  localOp_preserves_domain updateLocal updateDomain m (.setFilter filter)

/-- A blank draft never starts a request. -/
theorem blank_submit_stays_idle (m : Model) (idle : m.domain.draft.pending = none)
    (blank : (trim m.domain.draft.text).isEmpty = true) :
    update m (.domain .submitDraft) = (m, [.focusInput]) := by
  simp [update, splitUpdate, updateDomain, submitDraft, RevisionedDraft.submit, idle, blank]

/-- A response to any add request but the pending one adds no task. -/
theorem stale_add_ignored (m : Model) (reqId : Nat) (title : String)
    (stale : m.domain.draft.pending.map Request.id ≠ some reqId) :
    update m (.domain (.addSucceeded reqId title)) = (m, []) := by
  simp [update, splitUpdate, updateDomain, addSucceeded, isPendingAdd, stale]

end Todo
