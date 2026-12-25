import Leanassay
import Leanact

/-!
Mutation checks for the executable functions of `Leanact`. The theorems are listed explicitly so
that each check skips the search of the environment for theorems about its function.
-/

open Leanact Leanact.Patterns

set_option assay.failOnHole true

#assay SingleFlight.start using
  SingleFlight.start_idle SingleFlight.start_while_pending_noop SingleFlight.no_second_start
  SingleFlight.restart_uses_fresh_id

#assay SingleFlight.finish using
  SingleFlight.finish_stale_ignored SingleFlight.finish_matching_clears

#assay RevisionedDraft.edit using
  RevisionedDraft.edit_preserves_text RevisionedDraft.edit_increments_revision
  RevisionedDraft.submit_edit_succeed_keeps_text

#assay RevisionedDraft.submit using
  RevisionedDraft.submit_idle RevisionedDraft.submit_while_pending_noop
  RevisionedDraft.submit_edit_succeed_keeps_text

#assay RevisionedDraft.succeed using
  RevisionedDraft.succeed_clears_when_unedited RevisionedDraft.succeed_keeps_edited_draft
  RevisionedDraft.succeed_stale_ignored RevisionedDraft.submit_edit_succeed_keeps_text

#assay RevisionedDraft.fail using
  RevisionedDraft.fail_matching_clears_preserves_text RevisionedDraft.fail_stale_ignored

#assay LatestSearch.setQuery using
  LatestSearch.setQuery_preserves_exact_query LatestSearch.setQuery_clears_result
  LatestSearch.setQuery_advances_ticket LatestSearch.setQuery_invalidates_prior_ticket

#assay LatestSearch.receive using
  LatestSearch.receive_stale_ignored LatestSearch.receive_current_updates
  LatestSearch.setQuery_invalidates_prior_ticket LatestSearch.remount_invalidates_prior_ticket

#assay LatestSearch.remount using
  LatestSearch.remount_starts_next_lifetime LatestSearch.remount_invalidates_prior_ticket

#assay natToString using natToString_eq_toString natToString_nonempty

#assay intToString using intToString_eq_toString

#assay Wire.allHandlersInBounds using Wire.allHandlersInBounds_iff
