/-!
Reusable UI state machines.
-/

namespace Leanact.Patterns

/-! ## At most one request in flight -/

/-- Allows one request at a time. Every request gets a fresh id. -/
structure SingleFlight where
  nextId : Nat := 0
  pending : Option Nat := none
  deriving Repr, DecidableEq

namespace SingleFlight

/-- Starts a request and returns its id, or `none` while another request is pending. -/
def start (s : SingleFlight) : SingleFlight × Option Nat :=
  match s.pending with
  | some _ => (s, none)
  | none => ({ nextId := s.nextId + 1, pending := some s.nextId }, some s.nextId)

/-- Ends the request `id`. Returns whether `id` was the pending request. -/
def finish (s : SingleFlight) (id : Nat) : SingleFlight × Bool :=
  match s.pending with
  | some current => if current = id then ({ s with pending := none }, true) else (s, false)
  | none => (s, false)

theorem start_idle (nextId : Nat) :
    start ⟨nextId, none⟩ = (⟨nextId + 1, some nextId⟩, some nextId) := rfl

theorem start_while_pending_noop (nextId id : Nat) :
    start ⟨nextId, some id⟩ = (⟨nextId, some id⟩, none) := rfl

/-- A second start before the first request finishes changes nothing. -/
theorem no_second_start (s : SingleFlight) : s.start.1.start = (s.start.1, none) := by
  rcases s with ⟨nextId, _ | id⟩ <;> rfl

theorem finish_stale_ignored (s : SingleFlight) (id : Nat) (stale : s.pending ≠ some id) :
    s.finish id = (s, false) := by
  rcases s with ⟨nextId, _ | current⟩
  · rfl
  · have : current ≠ id := by simpa using stale
    simp [finish, this]

theorem finish_matching_clears (nextId id : Nat) :
    finish ⟨nextId, some id⟩ id = (⟨nextId, none⟩, true) := by
  simp [finish]

/-- After a request finishes, the next one gets a different id, so a late duplicate response to
the finished request is stale. -/
theorem restart_uses_fresh_id (nextId : Nat) :
    let first := start ⟨nextId, none⟩
    let second := (first.1.finish nextId).1.start
    second.2 = some (nextId + 1) ∧ second.1.finish nextId = (second.1, false) := by
  simp [start, finish]

end SingleFlight

/-! ## Drafts that survive a slow submission -/

/-- A submission of the draft as it was at `revision`. -/
structure Request where
  id : Nat
  revision : Nat
  deriving Repr, DecidableEq

/-- A text draft. `revision` counts the edits, so a response can tell whether the text it was
submitted with is still current. -/
structure RevisionedDraft where
  text : String := ""
  revision : Nat := 0
  pending : Option Request := none
  nextId : Nat := 0
  deriving Repr, DecidableEq

namespace RevisionedDraft

/-- Replaces the text verbatim, which keeps partial IME composition intact. -/
def edit (s : RevisionedDraft) (text : String) : RevisionedDraft :=
  { s with text := text, revision := s.revision + 1 }

/-- Submits the current revision, or returns `none` while a submission is pending. -/
def submit (s : RevisionedDraft) : RevisionedDraft × Option Request :=
  match s.pending with
  | some _ => (s, none)
  | none =>
    let request := { id := s.nextId, revision := s.revision }
    ({ s with pending := some request, nextId := s.nextId + 1 }, some request)

/-- Records that submission `id` succeeded. The text is cleared unless it was edited since. -/
def succeed (s : RevisionedDraft) (id : Nat) : RevisionedDraft :=
  match s.pending with
  | some request =>
    if request.id = id then
      if request.revision = s.revision then { s with text := "", pending := none }
      else { s with pending := none }
    else s
  | none => s

/-- Records that submission `id` failed. The text is kept for another attempt. -/
def fail (s : RevisionedDraft) (id : Nat) : RevisionedDraft :=
  match s.pending with
  | some request => if request.id = id then { s with pending := none } else s
  | none => s

theorem edit_preserves_text (s : RevisionedDraft) (text : String) : (s.edit text).text = text :=
  rfl

theorem edit_increments_revision (s : RevisionedDraft) (text : String) :
    (s.edit text).revision = s.revision + 1 := rfl

/-- Editing leaves the pending submission alone. -/
theorem edit_preserves_pending (s : RevisionedDraft) (text : String) :
    (s.edit text).pending = s.pending ∧ (s.edit text).nextId = s.nextId := ⟨rfl, rfl⟩

theorem submit_idle (text : String) (revision nextId : Nat) :
    submit ⟨text, revision, none, nextId⟩ =
      (⟨text, revision, some ⟨nextId, revision⟩, nextId + 1⟩, some ⟨nextId, revision⟩) := rfl

theorem submit_while_pending_noop (text : String) (revision nextId : Nat) (request : Request) :
    submit ⟨text, revision, some request, nextId⟩ =
      (⟨text, revision, some request, nextId⟩, none) := rfl

theorem succeed_clears_when_unedited (text : String) (revision id nextId : Nat) :
    succeed ⟨text, revision, some ⟨id, revision⟩, nextId⟩ id = ⟨"", revision, none, nextId⟩ := by
  simp [succeed]

theorem succeed_keeps_edited_draft (text : String) (revision submitted id nextId : Nat)
    (edited : submitted ≠ revision) :
    succeed ⟨text, revision, some ⟨id, submitted⟩, nextId⟩ id =
      ⟨text, revision, none, nextId⟩ := by
  simp [succeed, edited]

theorem succeed_stale_ignored (s : RevisionedDraft) (id : Nat)
    (stale : s.pending.map Request.id ≠ some id) : s.succeed id = s := by
  rcases s with ⟨text, revision, _ | request, nextId⟩
  · rfl
  · have : request.id ≠ id := by simpa using stale
    simp [succeed, this]

theorem fail_matching_clears_preserves_text (text : String) (revision submitted id nextId : Nat) :
    fail ⟨text, revision, some ⟨id, submitted⟩, nextId⟩ id = ⟨text, revision, none, nextId⟩ := by
  simp [fail]

theorem fail_stale_ignored (s : RevisionedDraft) (id : Nat)
    (stale : s.pending.map Request.id ≠ some id) : s.fail id = s := by
  rcases s with ⟨text, revision, _ | request, nextId⟩
  · rfl
  · have : request.id ≠ id := by simpa using stale
    simp [fail, this]

/-- Text typed while a submission is in flight survives its success. -/
theorem submit_edit_succeed_keeps_text (text typed : String) (revision nextId : Nat) :
    succeed ((submit ⟨text, revision, none, nextId⟩).1.edit typed) nextId =
      ⟨typed, revision + 1, none, nextId + 1⟩ := by
  simp [submit, edit, succeed]

end RevisionedDraft

/-! ## Only the latest search counts -/

/-- Identifies one request: `lifetime` counts mounts and `seqNo` counts queries since the mount. -/
structure Ticket where
  lifetime : Nat
  seqNo : Nat
  deriving Repr, DecidableEq

/-- A search box and the result for its current query. -/
structure SearchState where
  current : Ticket := ⟨0, 0⟩
  query : String := ""
  result : Option String := none
  deriving Repr, DecidableEq

namespace LatestSearch

/-- Changes the query and issues a new ticket, available as `current` of the returned state. -/
def setQuery (s : SearchState) (query : String) : SearchState :=
  { current := { s.current with seqNo := s.current.seqNo + 1 }, query := query, result := none }

/-- Accepts a response only when it carries the current ticket. -/
def receive (s : SearchState) (ticket : Ticket) (result : String) : SearchState :=
  if ticket = s.current then { s with result := some result } else s

/-- Resets the search for a new mount and invalidates every ticket issued before. -/
def remount (s : SearchState) : SearchState :=
  { current := ⟨s.current.lifetime + 1, 0⟩, query := "", result := none }

theorem setQuery_preserves_exact_query (s : SearchState) (query : String) :
    (setQuery s query).query = query := rfl

theorem setQuery_clears_result (s : SearchState) (query : String) :
    (setQuery s query).result = none := rfl

theorem setQuery_advances_ticket (s : SearchState) (query : String) :
    (setQuery s query).current = ⟨s.current.lifetime, s.current.seqNo + 1⟩ := rfl

theorem receive_stale_ignored (s : SearchState) (ticket : Ticket) (result : String)
    (stale : ticket ≠ s.current) : receive s ticket result = s := by
  simp [receive, stale]

theorem receive_current_updates (s : SearchState) (result : String) :
    receive s s.current result = { s with result := some result } := by
  simp [receive]

theorem remount_starts_next_lifetime (s : SearchState) :
    remount s = ⟨⟨s.current.lifetime + 1, 0⟩, "", none⟩ := rfl

/-- A response to an earlier query of the same mount is ignored. -/
theorem setQuery_invalidates_prior_ticket (s : SearchState) (query : String) (ticket : Ticket)
    (result : String) (prior : ticket.seqNo ≤ s.current.seqNo) :
    receive (setQuery s query) ticket result = setQuery s query := by
  apply receive_stale_ignored
  rintro rfl
  exact Nat.not_succ_le_self _ prior

/-- A response to any query of an earlier mount is ignored. -/
theorem remount_invalidates_prior_ticket (s : SearchState) (ticket : Ticket) (result : String)
    (prior : ticket.lifetime ≤ s.current.lifetime) :
    receive (remount s) ticket result = remount s := by
  apply receive_stale_ignored
  rintro rfl
  exact Nat.not_succ_le_self _ prior

end LatestSearch

end Leanact.Patterns
