# Observable PMO refresh and current decisions

Owner requirements: Refresh facts and Refresh PR tracking must visibly do work; Roadmap Status offers Completed, Roadmap and All; remove the all-module jump-link paragraph from consumer Roadmap views where present; the Overview human-decision section must reflect current approved plan and PR state.

Refresh actions show immediate accessible loading feedback, disable/coalesce their own duplicate requests, and finish with a visible success/checked time or a useful failure. Feedback is visible from the route where the action was requested. A manual forced PR refresh must not silently join a cached/background GET without eventually performing a forced sync. An unavailable/static host remains explicit and never labels stale facts current. Preserve editor drafts, diagram state, filters and scroll.

Long GitHub PR discovery must run outside the HTTP event loop, with bounded execution and one in-flight sync per repository, so facts and other PMO routes remain responsive. Keep local-origin checks, existing credentials and redaction. Do not send messages or alter GitHub PRs during refresh.

Refresh facts works from Overview, Roadmap, Git and a step brief, not only a step route, and updates the current public plan/catalog context used for summaries when locally available. It must distinguish local checkout facts from verified canonical/PR-approved plan state; no unmerged branch plan is promoted as approved. PR refresh applies the newest verified approved plan before rebuilding the decision index. Background or stale responses cannot overwrite a newer context.

Offer Completed, Roadmap and All in that order (values complete, roadmap and all). Default to Roadmap. All shows every status. Keep consumer workstream/module filters. Remove the obsolete all-module jump section rather than removing module detail navigation elsewhere.

Use one current decision model for Overview and Decisions: open blocking questions, open decision-kind steps and unresolved open plan/scope PRs are human decisions; completed steps and verified merged/withdrawn items disappear. Show the check time and unavailable/stale discovery explicitly. Do not treat implementation PRs as new scope decisions or infer answers from missing data.

Verify pure lifecycle tests (pending, success, failure, forced-while-background, stale response), HTTP responsiveness during a deferred sync, current decision changes after approved-plan refresh, exact Roadmap choices/no jump row, and real browser clicks/navigation. Existing auth/local-origin guards and unrelated module/step views remain intact. This changes existing PMO controls, not a new workflow or configuration; no new keys or deployment is required.
