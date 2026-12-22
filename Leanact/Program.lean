import Leanact.Wire

/-!
Pure Elm Architecture programs.
-/

namespace Leanact

/-- A pure application. `Cmd` describes effects for the host to run. -/
structure Program (Model Msg Cmd : Type) where
  init : Model
  update : Model → Msg → Model × List Cmd
  view : Model → VNode Msg

namespace Program

variable {Model Msg Cmd : Type}

def render (p : Program Model Msg Cmd) (m : Model) : Wire := (p.view m).toWire

/--
Handles one event. The handler index comes from the tree the user saw, so it is resolved against
the view of `rendered`, and the message is applied to `latest`.
-/
def dispatch (p : Program Model Msg Cmd) (rendered latest : Model) (handler : Nat)
    (payload : Payload) : Model × List Cmd :=
  match (p.view rendered).resolve handler payload with
  | some msg => p.update latest msg
  | none => (latest, [])

/-- `replay` with the commands emitted so far in reverse. -/
def replayAcc (p : Program Model Msg Cmd) : Model → List Msg → List Cmd → Model × List Cmd
  | m, [], acc => (m, acc.reverse)
  | m, msg :: msgs, acc =>
    let next := p.update m msg
    replayAcc p next.1 msgs (next.2.reverseAux acc)

/-- Applies messages in order and returns the commands in emission order. -/
def replay (p : Program Model Msg Cmd) (m : Model) (msgs : List Msg) : Model × List Cmd :=
  replayAcc p m msgs []

theorem replayAcc_eq (p : Program Model Msg Cmd) (m : Model) (msgs : List Msg)
    (acc : List Cmd) :
    p.replayAcc m msgs acc = ((p.replay m msgs).1, acc.reverse ++ (p.replay m msgs).2) := by
  induction msgs generalizing m acc with
  | nil => simp [replay, replayAcc]
  | cons msg msgs ih =>
    rw [replay, replayAcc, replayAcc, ih, ih _ (List.reverseAux _ [])]
    simp [List.reverseAux_eq]

@[simp] theorem replay_nil (p : Program Model Msg Cmd) (m : Model) : p.replay m [] = (m, []) :=
  rfl

theorem replay_cons (p : Program Model Msg Cmd) (m : Model) (msg : Msg) (msgs : List Msg) :
    p.replay m (msg :: msgs) =
      ((p.replay (p.update m msg).1 msgs).1,
        (p.update m msg).2 ++ (p.replay (p.update m msg).1 msgs).2) := by
  rw [replay, replayAcc, replayAcc_eq]
  simp [List.reverseAux_eq]

/-- Replaying a log in two parts gives the same model and commands as replaying it at once. -/
theorem replay_append (p : Program Model Msg Cmd) (m : Model) (xs ys : List Msg) :
    p.replay m (xs ++ ys) =
      ((p.replay (p.replay m xs).1 ys).1,
        (p.replay m xs).2 ++ (p.replay (p.replay m xs).1 ys).2) := by
  induction xs generalizing m with
  | nil => simp
  | cons msg xs ih => simp [replay_cons, ih]

/-- An index outside the rendered handler table changes nothing. -/
theorem dispatch_invalid_handler_noop (p : Program Model Msg Cmd) (rendered latest : Model)
    (handler : Nat) (payload : Payload) (out : handler ≥ (p.view rendered).wire.2.size) :
    p.dispatch rendered latest handler payload = (latest, []) := by
  simp [dispatch, resolve_out_of_bounds _ _ _ out]

/-- An event means what the rendered view says and applies to the latest model. -/
theorem dispatch_uses_rendered_view_and_updates_latest (p : Program Model Msg Cmd)
    (rendered latest : Model) (handler : Nat) (payload : Payload) (msg : Msg)
    (resolved : (p.view rendered).handlers[handler]?.bind (·.run payload) = some msg) :
    p.dispatch rendered latest handler payload = p.update latest msg := by
  rw [← resolve_eq_handlers] at resolved
  simp [dispatch, resolved]

/-- Every dispatch is the replay of at most one message. -/
theorem dispatch_eq_replay (p : Program Model Msg Cmd) (rendered latest : Model)
    (handler : Nat) (payload : Payload) :
    p.dispatch rendered latest handler payload =
      p.replay latest ((p.view rendered).resolve handler payload).toList := by
  unfold dispatch
  cases (p.view rendered).resolve handler payload <;> simp [replay_cons]

end Program

/-! ## Local display state -/

/-- A message for either the local display state or the domain state. -/
inductive LocalEvent (LocalOp DomainMsg : Type) where
  | localOp (op : LocalOp)
  | domain (msg : DomainMsg)
  deriving Repr, DecidableEq

/-- A model split into local display state and domain state. -/
structure SplitModel (Local Domain : Type) where
  display : Local
  domain : Domain
  deriving Repr, DecidableEq

variable {Local Domain LocalOp DomainMsg Cmd : Type}

/-- Routes an event to the state it belongs to. Only domain messages can emit commands. -/
def splitUpdate (updateLocal : Local → LocalOp → Local)
    (updateDomain : Domain → DomainMsg → Domain × List Cmd) (m : SplitModel Local Domain) :
    LocalEvent LocalOp DomainMsg → SplitModel Local Domain × List Cmd
  | .localOp op => ({ m with display := updateLocal m.display op }, [])
  | .domain msg =>
    let next := updateDomain m.domain msg
    ({ m with domain := next.1 }, next.2)

theorem localOp_preserves_domain (updateLocal : Local → LocalOp → Local)
    (updateDomain : Domain → DomainMsg → Domain × List Cmd) (m : SplitModel Local Domain)
    (op : LocalOp) :
    (splitUpdate updateLocal updateDomain m (.localOp op)).1.domain = m.domain ∧
      (splitUpdate updateLocal updateDomain m (.localOp op)).2 = [] :=
  ⟨rfl, rfl⟩

theorem domainMsg_preserves_display (updateLocal : Local → LocalOp → Local)
    (updateDomain : Domain → DomainMsg → Domain × List Cmd) (m : SplitModel Local Domain)
    (msg : DomainMsg) :
    (splitUpdate updateLocal updateDomain m (.domain msg)).1.display = m.display :=
  rfl

end Leanact
