import Leanact.Html

/-!
The monomorphic tree sent to the renderer.

Wiring a `VNode` replaces each event handler by its index in a table that stays inside Lean. The
renderer reports an event as a handler index and a `Payload`, and `VNode.resolve` turns that pair
back into the application's message.
-/

namespace Leanact

/-- An attribute as the renderer sees it. `handler` is an index into the handler table. -/
inductive WAttr where
  | prop (name : String) (value : String)
  | boolProp (name : String) (value : Bool)
  | key (value : String)
  | on (event : String) (handler : Nat)
  deriving Repr, DecidableEq

/-- A virtual DOM tree as the renderer sees it. -/
inductive Wire where
  | text (value : String)
  | elem (tag : String) (attrs : List WAttr) (children : List Wire)
  | fragment (children : List Wire)
  | foreign (name : String) (attrs : List WAttr) (children : List Wire)
  deriving Repr

/-! ## Equality -/

mutual

/-- Structural equality of wire trees. -/
def Wire.beq : Wire → Wire → Bool
  | .text a, .text b => a == b
  | .elem t as cs, .elem t' as' cs' => t == t' && as == as' && beqList cs cs'
  | .fragment cs, .fragment cs' => beqList cs cs'
  | .foreign n as cs, .foreign n' as' cs' => n == n' && as == as' && beqList cs cs'
  | _, _ => false
termination_by structural w => w

/-- Structural equality of sibling lists. -/
def Wire.beqList : List Wire → List Wire → Bool
  | [], [] => true
  | c :: cs, c' :: cs' => c.beq c' && beqList cs cs'
  | _, _ => false
termination_by structural cs => cs

end

mutual

theorem Wire.beq_iff : (a b : Wire) → (a.beq b = true ↔ a = b)
  | .text _, b => by cases b <;> simp [Wire.beq]
  | .elem _ _ cs, b => by
    cases b <;> simp [Wire.beq, and_assoc]
    rename_i cs'
    simp [Wire.beqList_iff cs cs']
  | .fragment cs, b => by
    cases b <;> simp [Wire.beq]
    rename_i cs'
    exact Wire.beqList_iff cs cs'
  | .foreign _ _ cs, b => by
    cases b <;> simp [Wire.beq, and_assoc]
    rename_i cs'
    simp [Wire.beqList_iff cs cs']

theorem Wire.beqList_iff : (as bs : List Wire) → (Wire.beqList as bs = true ↔ as = bs)
  | [], bs => by cases bs <;> simp [Wire.beqList]
  | a :: as, bs => by
    cases bs with
    | nil => simp [Wire.beqList]
    | cons b bs => simp [Wire.beqList, Wire.beq_iff a b, Wire.beqList_iff as bs]

end

instance : BEq Wire := ⟨Wire.beq⟩

instance : LawfulBEq Wire where
  eq_of_beq h := (Wire.beq_iff _ _).mp h
  rfl := (Wire.beq_iff _ _).mpr rfl

instance : DecidableEq Wire := fun a b => decidable_of_iff (a.beq b = true) (Wire.beq_iff a b)

/-! ## Inspection -/

/-- Prepends the handler indices of `attrs` to `acc` in reverse order. -/
def WAttr.collectHandlers : List WAttr → List Nat → List Nat
  | [], acc => acc
  | .on _ handler :: attrs, acc => collectHandlers attrs (handler :: acc)
  | _ :: attrs, acc => collectHandlers attrs acc

mutual

/-- Prepends the handler indices of a tree to `acc` in reverse document order. -/
def Wire.collectRev : Wire → List Nat → List Nat
  | .text _, acc => acc
  | .elem _ attrs cs, acc => collectRevList cs (WAttr.collectHandlers attrs acc)
  | .fragment cs, acc => collectRevList cs acc
  | .foreign _ attrs cs, acc => collectRevList cs (WAttr.collectHandlers attrs acc)
termination_by structural w => w

/-- Prepends the handler indices of siblings to `acc` in reverse document order. -/
def Wire.collectRevList : List Wire → List Nat → List Nat
  | [], acc => acc
  | c :: cs, acc => collectRevList cs (c.collectRev acc)
termination_by structural cs => cs

end

/-- Every handler index in the tree, in document order. -/
def Wire.collectHandlers (w : Wire) : List Nat := (w.collectRev []).reverse

mutual

/-- Whether some element of the tree satisfies `p`, given its tag and attributes. -/
def Wire.anyElem (p : String → List WAttr → Bool) : Wire → Bool
  | .text _ => false
  | .elem tag attrs cs => p tag attrs || anyElemList p cs
  | .fragment cs => anyElemList p cs
  | .foreign _ _ cs => anyElemList p cs
termination_by structural w => w

def Wire.anyElemList (p : String → List WAttr → Bool) : List Wire → Bool
  | [] => false
  | c :: cs => c.anyElem p || anyElemList p cs
termination_by structural cs => cs

end

/-- Whether the attributes listen for `event`. -/
def WAttr.listens (attrs : List WAttr) (event : String) : Bool :=
  attrs.any fun
    | .on e _ => e == event
    | _ => false

/-- Whether the attributes set the string property `name` to `value`. -/
def WAttr.hasProp (attrs : List WAttr) (name value : String) : Bool :=
  attrs.contains (.prop name value)

/-- Whether the attributes set the boolean property `name` to `value`. -/
def WAttr.hasBoolProp (attrs : List WAttr) (name : String) (value : Bool) : Bool :=
  attrs.contains (.boolProp name value)

mutual

/-- Whether some element or foreign component of the tree listens for `event`. -/
def Wire.hasEvent : Wire → String → Bool
  | .text _, _ => false
  | .elem _ attrs cs, event => WAttr.listens attrs event || hasEventList cs event
  | .fragment cs, event => hasEventList cs event
  | .foreign _ attrs cs, event => WAttr.listens attrs event || hasEventList cs event
termination_by structural w => w

def Wire.hasEventList : List Wire → String → Bool
  | [], _ => false
  | c :: cs, event => c.hasEvent event || hasEventList cs event
termination_by structural cs => cs

end

/-- Whether every handler index in the tree is below `bound`. -/
def Wire.allHandlersInBounds (bound : Nat) (w : Wire) : Bool :=
  w.collectHandlers.all (· < bound)

theorem Wire.allHandlersInBounds_iff (bound : Nat) (w : Wire) :
    w.allHandlersInBounds bound = true ↔ ∀ h ∈ w.collectHandlers, h < bound := by
  simp [Wire.allHandlersInBounds]

/-! ## Wiring -/

/-- How the payload of one event becomes a message. -/
inductive Handler (Ev : Type) where
  | unit (ev : Ev)
  | text (build : String → Ev)
  | bool (build : Bool → Ev)
  | custom (decode : Payload → Option Ev)

variable {Ev : Type}

/-- The message for `payload`, or `none` when the payload has the wrong shape. -/
def Handler.run : Handler Ev → Payload → Option Ev
  | .unit ev, .unit => some ev
  | .text build, .text value => some (build value)
  | .bool build, .bool value => some (build value)
  | .custom decode, payload => decode payload
  | _, _ => none

/-- Appends `handler` to the table and refers to it by its index. -/
def Handler.register (table : Array (Handler Ev)) (event : String) (handler : Handler Ev) :
    WAttr × Array (Handler Ev) :=
  (.on event table.size, table.push handler)

/-- Wires one attribute, appending its handler to `table` when it listens for an event. -/
def Attr.wire (table : Array (Handler Ev)) : Attr Ev → WAttr × Array (Handler Ev)
  | .prop name value => (.prop name value, table)
  | .boolProp name value => (.boolProp name value, table)
  | .key value => (.key value, table)
  | .onClick ev => Handler.register table "click" (.unit ev)
  | .onSubmit ev => Handler.register table "submit" (.unit ev)
  | .onInput build => Handler.register table "input" (.text build)
  | .onCheck build => Handler.register table "check" (.bool build)
  | .onKeyDown build => Handler.register table "keydown" (.text build)
  | .onCustom event decode => Handler.register table event (.custom decode)

/-- Wires attributes in order. `acc` holds the attributes already wired, in reverse. -/
def wireAttrs : List (Attr Ev) → List WAttr → Array (Handler Ev) →
    List WAttr × Array (Handler Ev)
  | [], acc, table => (acc.reverse, table)
  | attr :: attrs, acc, table =>
    let wired := attr.wire table
    wireAttrs attrs (wired.1 :: acc) wired.2

mutual

/-- Wires a tree in document order, appending its handlers to `table`. -/
def wireNode : VNode Ev → Array (Handler Ev) → Wire × Array (Handler Ev)
  | .text value, table => (.text value, table)
  | .elem tag attrs children, table =>
    let wiredAttrs := wireAttrs attrs [] table
    let wiredChildren := wireChildren children [] wiredAttrs.2
    (.elem tag wiredAttrs.1 wiredChildren.1, wiredChildren.2)
  | .fragment children, table =>
    let wiredChildren := wireChildren children [] table
    (.fragment wiredChildren.1, wiredChildren.2)
  | .foreign name attrs children, table =>
    let wiredAttrs := wireAttrs attrs [] table
    let wiredChildren := wireChildren children [] wiredAttrs.2
    (.foreign name wiredAttrs.1 wiredChildren.1, wiredChildren.2)
termination_by structural v => v

/--
Wires siblings in order. `acc` holds the siblings already wired, in reverse. The recursion on
siblings is a tail call, so the stack depth depends on the nesting of the tree and not on its width.
-/
def wireChildren : List (VNode Ev) → List Wire → Array (Handler Ev) →
    List Wire × Array (Handler Ev)
  | [], acc, table => (acc.reverse, table)
  | child :: children, acc, table =>
    let wired := wireNode child table
    wireChildren children (wired.1 :: acc) wired.2
termination_by structural children => children

end

/-- The wire tree of a node and the table its handler indices refer to. -/
def VNode.wire (v : VNode Ev) : Wire × Array (Handler Ev) := wireNode v #[]

/-- The wire tree of a node. -/
def VNode.toWire (v : VNode Ev) : Wire := v.wire.1

/-- The message produced by an event on `v`, if `handler` is in the table and accepts `payload`. -/
def VNode.resolve (v : VNode Ev) (handler : Nat) (payload : Payload) : Option Ev :=
  match v.wire.2[handler]? with
  | some handler => handler.run payload
  | none => none

/-! ## Handlers in document order -/

/-- The handler of an attribute that listens for an event. -/
def Attr.handler? : Attr Ev → Option (Handler Ev)
  | .prop _ _ | .boolProp _ _ | .key _ => none
  | .onClick ev | .onSubmit ev => some (.unit ev)
  | .onInput build | .onKeyDown build => some (.text build)
  | .onCheck build => some (.bool build)
  | .onCustom _ decode => some (.custom decode)

mutual

/-- The handlers of a tree in document order, the specification of the handler table. -/
def VNode.handlers : VNode Ev → List (Handler Ev)
  | .text _ => []
  | .elem _ attrs children => attrs.filterMap Attr.handler? ++ handlersList children
  | .fragment children => handlersList children
  | .foreign _ attrs children => attrs.filterMap Attr.handler? ++ handlersList children
termination_by structural v => v

def VNode.handlersList : List (VNode Ev) → List (Handler Ev)
  | [] => []
  | child :: children => child.handlers ++ handlersList children
termination_by structural children => children

end

theorem Attr.wire_table (table : Array (Handler Ev)) (attr : Attr Ev) :
    (attr.wire table).2.toList = table.toList ++ attr.handler?.toList := by
  cases attr <;> simp [Attr.wire, Attr.handler?, Handler.register]

theorem wireAttrs_acc (attrs : List (Attr Ev)) (acc : List WAttr) (table : Array (Handler Ev)) :
    wireAttrs attrs acc table =
      (acc.reverse ++ (wireAttrs attrs [] table).1, (wireAttrs attrs [] table).2) := by
  induction attrs generalizing acc table with
  | nil => simp [wireAttrs]
  | cons attr attrs ih =>
    rw [wireAttrs, wireAttrs, ih, ih [_]]
    simp

theorem wireAttrs_cons (attr : Attr Ev) (attrs : List (Attr Ev)) (table : Array (Handler Ev)) :
    wireAttrs (attr :: attrs) [] table =
      ((attr.wire table).1 :: (wireAttrs attrs [] (attr.wire table).2).1,
        (wireAttrs attrs [] (attr.wire table).2).2) := by
  rw [wireAttrs, wireAttrs_acc]
  simp

theorem wireChildren_acc (children : List (VNode Ev)) (acc : List Wire)
    (table : Array (Handler Ev)) :
    wireChildren children acc table =
      (acc.reverse ++ (wireChildren children [] table).1, (wireChildren children [] table).2) := by
  induction children generalizing acc table with
  | nil => simp [wireChildren]
  | cons child children ih =>
    rw [wireChildren, wireChildren, ih, ih [_]]
    simp

theorem wireChildren_cons (child : VNode Ev) (children : List (VNode Ev))
    (table : Array (Handler Ev)) :
    wireChildren (child :: children) [] table =
      ((wireNode child table).1 :: (wireChildren children [] (wireNode child table).2).1,
        (wireChildren children [] (wireNode child table).2).2) := by
  rw [wireChildren, wireChildren_acc]
  simp

theorem wireAttrs_length (attrs : List (Attr Ev)) (table : Array (Handler Ev)) :
    (wireAttrs attrs [] table).1.length = attrs.length := by
  induction attrs generalizing table with
  | nil => simp [wireAttrs]
  | cons attr attrs ih => simp [wireAttrs_cons, ih]

theorem wireChildren_length (children : List (VNode Ev)) (table : Array (Handler Ev)) :
    (wireChildren children [] table).1.length = children.length := by
  induction children generalizing table with
  | nil => simp [wireChildren]
  | cons child children ih => simp [wireChildren_cons, ih]

theorem wireAttrs_table (attrs : List (Attr Ev)) (table : Array (Handler Ev)) :
    (wireAttrs attrs [] table).2.toList = table.toList ++ attrs.filterMap Attr.handler? := by
  induction attrs generalizing table with
  | nil => simp [wireAttrs]
  | cons attr attrs ih =>
    rw [wireAttrs_cons]
    simp only [ih, Attr.wire_table, List.filterMap_cons]
    cases attr.handler? <;> simp

mutual

theorem wireNode_table : (v : VNode Ev) → (table : Array (Handler Ev)) →
    (wireNode v table).2.toList = table.toList ++ v.handlers
  | .text _, table => by simp [wireNode, VNode.handlers]
  | .elem _ attrs children, table => by
    simp [wireNode, VNode.handlers, wireChildren_table children, wireAttrs_table]
  | .fragment children, table => by
    simp [wireNode, VNode.handlers, wireChildren_table children]
  | .foreign _ attrs children, table => by
    simp [wireNode, VNode.handlers, wireChildren_table children, wireAttrs_table]

theorem wireChildren_table : (children : List (VNode Ev)) → (table : Array (Handler Ev)) →
    (wireChildren children [] table).2.toList = table.toList ++ VNode.handlersList children
  | [], table => by simp [wireChildren, VNode.handlersList]
  | child :: children, table => by
    simp [wireChildren_cons, VNode.handlersList, wireChildren_table children,
      wireNode_table child]

end

/-- The handler table lists the handlers of the tree in document order. -/
theorem wire_table (v : VNode Ev) : v.wire.2.toList = v.handlers := by
  simp [VNode.wire, wireNode_table]

theorem wire_table_size (v : VNode Ev) : v.wire.2.size = v.handlers.length := by
  rw [← wire_table, Array.length_toList]

/-! ## Emitted handler indices -/

theorem wireAttrs_indices (attrs : List (Attr Ev)) (table : Array (Handler Ev))
    (acc : List Nat) :
    WAttr.collectHandlers (wireAttrs attrs [] table).1 acc =
      (List.range' table.size (attrs.filterMap Attr.handler?).length).reverse ++ acc := by
  induction attrs generalizing table acc with
  | nil => simp [wireAttrs, WAttr.collectHandlers]
  | cons attr attrs ih =>
    rw [wireAttrs_cons]
    cases attr <;>
      simp [Attr.wire, Attr.handler?, Handler.register, WAttr.collectHandlers, ih,
        List.range'_succ, List.filterMap_cons]

mutual

theorem wireNode_indices : (v : VNode Ev) → (table : Array (Handler Ev)) → (acc : List Nat) →
    (wireNode v table).1.collectRev acc =
      (List.range' table.size v.handlers.length).reverse ++ acc
  | .text _, table, acc => by simp [wireNode, VNode.handlers, Wire.collectRev]
  | .elem _ attrs children, table, acc => by
    simp only [wireNode, VNode.handlers, Wire.collectRev, wireAttrs_indices,
      wireChildren_indices children, List.length_append, ← Array.length_toList, wireAttrs_table]
    rw [← List.append_assoc, ← List.reverse_append, List.range'_append_1]
  | .fragment children, table, acc => by
    simp [wireNode, VNode.handlers, Wire.collectRev, wireChildren_indices children]
  | .foreign _ attrs children, table, acc => by
    simp only [wireNode, VNode.handlers, Wire.collectRev, wireAttrs_indices,
      wireChildren_indices children, List.length_append, ← Array.length_toList, wireAttrs_table]
    rw [← List.append_assoc, ← List.reverse_append, List.range'_append_1]

theorem wireChildren_indices : (children : List (VNode Ev)) → (table : Array (Handler Ev)) →
    (acc : List Nat) →
    Wire.collectRevList (wireChildren children [] table).1 acc =
      (List.range' table.size (VNode.handlersList children).length).reverse ++ acc
  | [], table, acc => by simp [wireChildren, VNode.handlersList, Wire.collectRevList]
  | child :: children, table, acc => by
    simp only [wireChildren_cons, VNode.handlersList, Wire.collectRevList,
      wireNode_indices child, wireChildren_indices children, List.length_append,
      ← Array.length_toList, wireNode_table child]
    rw [← List.append_assoc, ← List.reverse_append, List.range'_append_1]

end

/-- The indices emitted in document order are exactly `0, 1, …, size - 1`. -/
theorem wire_handlers_eq_range (v : VNode Ev) :
    v.toWire.collectHandlers = List.range v.wire.2.size := by
  simp [Wire.collectHandlers, VNode.toWire, VNode.wire, wireNode_indices, List.range_eq_range',
    ← wire_table_size]

/-- Every emitted handler index refers to an entry of the handler table. -/
theorem wire_handlers_in_bounds (v : VNode Ev) :
    ∀ h ∈ v.toWire.collectHandlers, h < v.wire.2.size := by
  simp [wire_handlers_eq_range]

theorem wire_allHandlersInBounds (v : VNode Ev) :
    v.toWire.allHandlersInBounds v.wire.2.size = true :=
  (Wire.allHandlersInBounds_iff _ _).mpr (wire_handlers_in_bounds v)

/-- Emitted handler indices strictly increase in document order. -/
theorem wire_handlers_strictly_increasing (v : VNode Ev) :
    v.toWire.collectHandlers.Pairwise (· < ·) := by
  rw [wire_handlers_eq_range]
  exact List.pairwise_lt_range

/-- No two event attributes share a handler index. -/
theorem wire_handlers_nodup (v : VNode Ev) : v.toWire.collectHandlers.Nodup := by
  rw [wire_handlers_eq_range]
  exact List.nodup_range

/-! ## Resolving events -/

/-- An index resolves to the handler at that position in document order. -/
theorem resolve_eq_handlers (v : VNode Ev) (h : Nat) (p : Payload) :
    v.resolve h p = v.handlers[h]?.bind (·.run p) := by
  rw [VNode.resolve, ← wire_table, Array.getElem?_toList]
  cases v.wire.2[h]? <;> rfl

theorem resolve_out_of_bounds (v : VNode Ev) (h : Nat) (p : Payload)
    (out : h ≥ v.wire.2.size) : v.resolve h p = none := by
  simp [VNode.resolve, Array.getElem?_eq_none out]

/-! ## Preserved structure -/

theorem wire_preserves_tag (tag : String) (attrs : List (Attr Ev)) (cs : List (VNode Ev)) :
    ∃ attrs' children, (VNode.elem tag attrs cs).toWire = .elem tag attrs' children ∧
      attrs'.length = attrs.length ∧ children.length = cs.length :=
  ⟨_, _, rfl, wireAttrs_length _ _, wireChildren_length _ _⟩

theorem wire_text (s : String) :
    (VNode.text s : VNode Ev).toWire = .text s ∧ (VNode.text s : VNode Ev).wire.2.size = 0 :=
  ⟨rfl, rfl⟩

end Leanact
