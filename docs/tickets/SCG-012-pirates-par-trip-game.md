# SCG-012 — Pirate's Par trip game (Sea Island)

Owner requested a new game for the Sea Island trip, 2026-12-04 weekend: 3 days, 16 players, 4 teams of 4 with a new lineup each day, $3,200 total.

Rules as built: every player plays own ball. Daily team net = team gross minus the sum of the players' trip handicaps; 1st $500, 2nd $100, tied teams pool the prizes for the places they occupy. Scratch skins: lowest gross wins a hole outright only at par or better; the $266.67 daily pot splits evenly across skins won; a no-skin day rolls its pot to the next day and the final day refunds it. Each player inherits their team's net every day; lowest 3-day total wins $300/$200/$100 on `/trips`. Trip money is excluded from Sunday season stats, rebuilds and delete/reopen reversals.

Days settle in order: finishing requires every earlier trip day in the app to be final and a unique day number; an earlier day cannot be reopened or deleted once a later day is final.

Validation: 9 Pirate's Par unit tests; 3 Playwright tests on a database-free fixture (sheet lineup and team handicaps 43/46/46/46, save busy/success/failure states, standings with a three-way tie, 390px no page overflow). Independent Codex review: first pass 6 findings (3 fixed, 3 declined with owner-facing reasons); second pass accepted the dispositions and raised 2 more (generic leaderboard header fixed; reopen-versus-finish race on two different days accepted as residual risk).

Production: owner approved shipping on 2026-12-03. Code-only gated deploy, then one targeted `Format` insert for `pirates_par` (no seed, schema sync or other data changes). Sea Island courses and player Devin are added separately.

2026-12-04: Added donated daily net skins ($125/day, not part of the buy-in). All players; full trip-handicap strokes by hole handicap rank; lowest net wins outright, no carryover; pot splits across skins won; a day with no net skins pays nothing. Paid on top of the day's team and scratch-skins payouts. Sea Island Seaside, Retreat and Plantation courses, Will Jenkins and Jeffrey Anonick were added to production; hole handicap ranks for Seaside and Plantation come from Hole19 and should be checked against the printed card because they now affect net skins money.
