import Todo.Model

/-!
The task manager as Hiccup, and what its wire tree guarantees about the state behind it.
-/

namespace Todo

open Leanact Leanact.Patterns

abbrev Node := VNode Msg

/-! ## Selection -/

def activeCount (items : List TodoItem) : Nat :=
  (items.filter fun item => !item.completed).length

def completedCount (items : List TodoItem) : Nat :=
  (items.filter fun item => item.completed).length

def matchesFilter (filter : Filter) (item : TodoItem) : Bool :=
  match filter with
  | .all => true
  | .active => !item.completed
  | .completed => item.completed

def matchesSearch (ids : Option (List Nat)) (item : TodoItem) : Bool :=
  match ids with
  | none => true
  | some ids => ids.contains item.id

def visibleItems (m : Model) : List TodoItem :=
  m.domain.items.filter fun item =>
    matchesFilter m.display.filter item && matchesSearch m.domain.matchingIds item

/-! ## Labels -/

def progressLabel (items : List TodoItem) : String :=
  if items.isEmpty then "No tasks"
  else if activeCount items == 0 then "All done"
  else natToString (completedCount items) ++ " of " ++ natToString items.length ++ " done"

def emptyLabel (m : Model) : String :=
  if m.domain.matchingIds.isSome then "No tasks match your search"
  else match m.display.filter with
    | .all => "Add a task to get started"
    | .active => "Nothing left to do"
    | .completed => "Completed tasks will show up here"

def boolText (value : Bool) : String :=
  if value then "true" else "false"

/-! ## Components -/

def pageHeader (items : List TodoItem) : Node :=
  hiccup! [header { className := "flex items-center justify-between gap-4" }
    [h1 { className := "text-3xl font-semibold tracking-tight text-stone-900" } "Tasks"]
    [foreign "StatusPill" {
      "label" := progressLabel items,
      "tone" := if !items.isEmpty && activeCount items == 0 then "done" else "open" }]]

def addForm (draft : RevisionedDraft) : Node :=
  hiccup! [form { className := "mt-6 flex gap-2", "data-testid" := "todo-form", onSubmit := .domain .submitDraft }
    [input {
      type := "text",
      className := "h-11 min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-3.5 text-base text-stone-900 placeholder:text-stone-500 focus:border-teal-700 focus:outline-2 focus:outline-teal-700/30",
      placeholder := "Add a task...",
      "aria-label" := "New task",
      "autoComplete" := "off",
      "data-testid" := "todo-input",
      value := draft.text,
      onInput := fun text => .domain (.editDraft text) }]
    [button {
      type := "submit",
      className := "inline-flex h-11 min-w-28 shrink-0 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-base font-medium text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:cursor-wait disabled:bg-teal-700/70",
      "data-testid" := "todo-submit",
      disabled := draft.pending.isSome }
      [foreign "Icon" {
        name := if draft.pending.isSome then "loader" else "plus",
        className := if draft.pending.isSome then "size-4 animate-spin" else "size-4" }]
      (Html.text (if draft.pending.isSome then "Adding..." else "Add"))]]

def addErrorMessage (addError : Bool) : Option Node :=
  if addError then
    some (hiccup! [p { role := "alert", className := "mt-2 text-sm text-red-700" }
      "The task could not be added. Please try again."])
  else none

def searchStatus (search : SearchState) : Option Node :=
  if (trim search.query).isEmpty then none
  else some (hiccup! [foreign "StatusPill" {
    "label" := search.result.getD "Searching...",
    "tone" := if search.result.isSome then "neutral" else "busy" }])

def searchClearButton (search : SearchState) : Option Node :=
  if search.query.isEmpty then none
  else some (hiccup! [button {
    type := "button",
    className := "inline-flex size-7 items-center justify-center rounded-md text-stone-500 hover:bg-stone-200 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-teal-700",
    "aria-label" := "Clear search",
    onClick := .domain (.setSearch "") }
    [foreign "Icon" { name := "x", className := "size-3.5" }]])

def searchBox (search : SearchState) : Node :=
  hiccup! [div { className := "relative mt-5 flex items-center" }
    [foreign "Icon" { name := "search", className := "pointer-events-none absolute left-3 size-4 text-stone-500" }]
    [input {
      type := "search",
      className := "h-10 w-full rounded-lg border border-stone-200 bg-stone-100/80 pr-40 pl-9 text-sm text-stone-900 placeholder:text-stone-500 focus:border-teal-700 focus:bg-white focus:outline-2 focus:outline-teal-700/30 [&::-webkit-search-cancel-button]:hidden",
      placeholder := "Filter by keyword...",
      "aria-label" := "Search tasks",
      "data-testid" := "search-input",
      value := search.query,
      onInput := fun query => .domain (.setSearch query) }]
    [div { className := "absolute right-2 flex items-center gap-1.5", role := "status" }
      ?(searchStatus search)
      ?(searchClearButton search)]]

def filterTab (current filter : Filter) (label : String) (count : Nat) : Node :=
  hiccup! [button {
    type := "button",
    className := if current = filter
      then "inline-flex h-9 items-center gap-1.5 rounded-md bg-white px-3 text-base font-medium text-stone-900 shadow-sm focus-visible:outline-2 focus-visible:outline-teal-700"
      else "inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-base text-stone-600 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-teal-700",
    "aria-pressed" := boolText (current = filter),
    onClick := .localOp (.setFilter filter) }
    (Html.text label)
    [span { className := "text-sm text-stone-600 tabular-nums" } (Html.text (natToString count))]]

def clearButton (items : List TodoItem) : Option Node :=
  if completedCount items == 0 then none
  else some (hiccup! [button {
    type := "button",
    className := "h-9 rounded-md px-2 text-base text-stone-600 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-teal-700",
    onClick := .domain .clearCompleted } "Clear completed"])

def filterBar (current : Filter) (items : List TodoItem) : Node :=
  hiccup! [div { className := "mt-4 flex flex-wrap items-center justify-between gap-2" }
    [div { className := "flex rounded-lg bg-stone-200/70 p-1", role := "group", "aria-label" := "Filter tasks" }
      (filterTab current .all "All" items.length)
      (filterTab current .active "Active" (activeCount items))
      (filterTab current .completed "Completed" (completedCount items))]
    ?(clearButton items)]

def itemRow (item : TodoItem) : Node :=
  hiccup! [li {
    key := natToString item.id,
    className := "flex items-center gap-3 px-4 py-2.5",
    "data-testid" := "todo-item" }
    [label { className := "flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1" }
      [input {
        type := "checkbox",
        className := "size-5 shrink-0 cursor-pointer accent-teal-700",
        checked := item.completed,
        onCheck := fun _ => .domain (.toggleTodo item.id) }]
      [span {
        className := if item.completed
          then "min-w-0 wrap-anywhere text-stone-500 line-through"
          else "min-w-0 wrap-anywhere text-stone-900" }
        (Html.text item.title)]]
    [button {
      type := "button",
      className := "inline-flex size-9 shrink-0 items-center justify-center rounded-md text-stone-500 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-teal-700",
      "aria-label" := "Delete " ++ item.title,
      onClick := .domain (.deleteTodo item.id) }
      [foreign "Icon" { name := "trash", className := "size-4" }]]]

def itemRows (items : List TodoItem) : List Node :=
  items.map fun item => itemRow item

def itemList (items : List TodoItem) (emptyText : String) : Node :=
  if items.isEmpty then
    hiccup! [p { className := "mt-4 rounded-xl border border-dashed border-stone-300 px-4 py-12 text-center text-stone-600" }
      (Html.text emptyText)]
  else
    hiccup! [ul { className := "mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white" }
      ..(itemRows items)]

def view (m : Model) : Node :=
  hiccup! [main { className := "mx-auto w-full max-w-2xl px-4 py-10 sm:py-16" }
    (pageHeader m.domain.items)
    (addForm m.domain.draft)
    ?(addErrorMessage m.domain.addError)
    (searchBox m.domain.search)
    (filterBar m.display.filter m.domain.items)
    (itemList (visibleItems m) (emptyLabel m))]

def program : Program Model Msg Cmd where
  init := init
  update := update
  view := view

/-! ## Guarantees -/

/-- The attributes of the button that submits the add form, in the given enabled state. -/
def isSubmitButton (disabled : Bool) (tag : String) (attrs : List WAttr) : Bool :=
  tag == "button" && WAttr.hasProp attrs "type" "submit" &&
    WAttr.hasBoolProp attrs "disabled" disabled

/-- The attributes of a form that reports its submission to `handler`. -/
def isSubmitForm (handler : Nat) (tag : String) (attrs : List WAttr) : Bool :=
  tag == "form" && attrs.contains (.on "submit" handler)

/-- No element of the wire tree of `node` satisfies `p`, wherever its handlers start. -/
def Lacks (p : String → List WAttr → Bool) (node : Node) : Prop :=
  ∀ table, (wireNode node table).1.anyElem p = false

theorem anyElemList_lacks {p : String → List WAttr → Bool} (nodes : List Node)
    (h : ∀ node ∈ nodes, Lacks p node) (table : Array (Handler Msg)) :
    Wire.anyElemList p (wireChildren nodes [] table).1 = false := by
  induction nodes generalizing table with
  | nil => rfl
  | cons node nodes ih =>
    rw [wireChildren_cons, Wire.anyElemList, h node List.mem_cons_self,
      ih fun other mem => h other (List.mem_cons_of_mem _ mem)]
    rfl

section Lacks

variable (disabled : Bool) (handler : Nat)

theorem pageHeader_lacks_button (items : List TodoItem) :
    Lacks (isSubmitButton disabled) (pageHeader items) := fun _ => rfl

theorem pageHeader_lacks_form (items : List TodoItem) :
    Lacks (isSubmitForm handler) (pageHeader items) := fun _ => rfl

theorem searchBox_lacks_button (search : SearchState) :
    Lacks (isSubmitButton disabled) (searchBox search) := by
  intro table
  unfold searchBox searchStatus searchClearButton
  repeat' split
  all_goals rfl

theorem searchBox_lacks_form (search : SearchState) :
    Lacks (isSubmitForm handler) (searchBox search) := by
  intro table
  unfold searchBox searchStatus searchClearButton
  repeat' split
  all_goals rfl

theorem filterBar_lacks_button (current : Filter) (items : List TodoItem) :
    Lacks (isSubmitButton disabled) (filterBar current items) := by
  intro table
  unfold filterBar clearButton
  split <;> rfl

theorem filterBar_lacks_form (current : Filter) (items : List TodoItem) :
    Lacks (isSubmitForm handler) (filterBar current items) := by
  intro table
  unfold filterBar clearButton
  split <;> rfl

theorem itemList_lacks {p : String → List WAttr → Bool}
    (row : ∀ item, Lacks p (itemRow item)) (ul : ∀ attrs, p "ul" attrs = false)
    (paragraph : ∀ attrs, p "p" attrs = false) (items : List TodoItem) (emptyText : String) :
    Lacks p (itemList items emptyText) := by
  intro table
  unfold itemList
  split
  · simp [wireNode, wireChildren, Html.text, Wire.anyElem, Wire.anyElemList, paragraph]
  · simp only [wireNode, Wire.anyElem, ul, Bool.false_or, Hiccup.splice_eq, List.append_nil]
    apply anyElemList_lacks
    intro node mem
    obtain ⟨item, _, rfl⟩ := List.mem_map.mp mem
    exact row item

theorem itemList_lacks_button (items : List TodoItem) (emptyText : String) :
    Lacks (isSubmitButton disabled) (itemList items emptyText) :=
  itemList_lacks (fun _ _ => rfl) (fun _ => rfl) (fun _ => rfl) items emptyText

theorem itemList_lacks_form (items : List TodoItem) (emptyText : String) :
    Lacks (isSubmitForm handler) (itemList items emptyText) :=
  itemList_lacks (fun _ _ => rfl) (fun _ => rfl) (fun _ => rfl) items emptyText

end Lacks

/-- Only the add form decides whether the page has an element satisfying `p`. -/
theorem view_anyElem {p : String → List WAttr → Bool} (m : Model)
    (main : ∀ attrs, p "main" attrs = false) (paragraph : ∀ attrs, p "p" attrs = false)
    (header : Lacks p (pageHeader m.domain.items)) (search : Lacks p (searchBox m.domain.search))
    (filters : Lacks p (filterBar m.display.filter m.domain.items))
    (list : Lacks p (itemList (visibleItems m) (emptyLabel m))) :
    (view m).toWire.anyElem p = (wireNode (addForm m.domain.draft) #[]).1.anyElem p := by
  have start : (wireNode (pageHeader m.domain.items) #[]).2 = #[] := rfl
  unfold view addErrorMessage
  split <;>
    simp [VNode.toWire, VNode.wire, wireNode, wireAttrs, Attr.wire, H.className, H.role,
      wireChildren, Wire.anyElem, Wire.anyElemList, main, paragraph, start,
      header _, search _, filters _, list _]

/-- The submit button exists, and it is disabled exactly while an add request is pending. -/
theorem view_submit_button (m : Model) (disabled : Bool) :
    (view m).toWire.anyElem (isSubmitButton disabled) =
      (m.domain.draft.pending.isSome == disabled) := by
  rw [view_anyElem m (fun _ => rfl) (fun _ => rfl) (pageHeader_lacks_button _ _)
    (searchBox_lacks_button _ _) (filterBar_lacks_button _ _ _) (itemList_lacks_button _ _ _)]
  unfold addForm
  cases m.domain.draft.pending.isSome <;> cases disabled <;> rfl

theorem view_submit_disabled_iff_pending (m : Model) :
    (view m).toWire.anyElem (isSubmitButton true) = true ↔
      m.domain.draft.pending.isSome = true := by
  simp [view_submit_button]

theorem view_handlers_in_bounds (m : Model) :
    (view m).toWire.allHandlersInBounds (view m).wire.2.size = true :=
  wire_allHandlersInBounds (view m)

/-- The page has one submit handler, the first of its handler table. -/
theorem view_submit_form (m : Model) (handler : Nat) :
    (view m).toWire.anyElem (isSubmitForm handler) = (handler == 0) := by
  rw [view_anyElem m (fun _ => rfl) (fun _ => rfl) (pageHeader_lacks_form _ _)
    (searchBox_lacks_form _ _) (filterBar_lacks_form _ _ _) (itemList_lacks_form _ _ _)]
  cases handler <;> rfl

theorem view_submit_resolves (m : Model) :
    (view m).resolve 0 .unit = some (.domain .submitDraft) := by
  rw [resolve_eq_handlers]
  rfl

/-- Submitting any form the page has shown does nothing while an add request is pending, even
when that page was rendered before the request started. -/
theorem dispatch_submit_while_pending_noop (rendered latest : Model) (handler : Nat)
    (emitted : (view rendered).toWire.anyElem (isSubmitForm handler) = true)
    (pending : latest.domain.draft.pending.isSome = true) :
    program.dispatch rendered latest handler .unit = (latest, []) := by
  rw [view_submit_form, beq_iff_eq] at emitted
  subst emitted
  simp only [Program.dispatch, program, view_submit_resolves]
  exact no_second_submit latest pending

end Todo
