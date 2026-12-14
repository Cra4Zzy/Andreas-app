# Recorded online theory examinations

## Questions, submission and result

- New forklift exams use 30 server-selected questions; other courses use 20. Existing attempts retain their original question count, including earlier 20-question forklift exams.
- Active, authenticated learners submit only their answers. The backend selects and snapshots the questions, scores against the private snapshot and stores one immutable submission per attempt.
- New submissions pass automatically at **60% of all questions in that attempt**: 12 of 20 or 18 of 30 correct answers. Unanswered questions stay in the denominator and count as incorrect. The server compares integer counts without rounding a displayed percentage.
- The saved result contains `score`, `total`, `review` (`passed` or `failed`) and the submission/assessment timestamps. Automatic assessment leaves `reviewed_by` empty; it does not identify the participant as a human reviewer.
- Repeating a submission returns the existing result. The automatic-grading change does not recalculate historical submissions, including earlier pending results or staff assessments. Existing authorized staff corrections remain separately audited and do not change the recorded score.

## Learning and qualifications

- The 80% learning-readiness message is guidance for preparation. It is separate from the 60% exam pass threshold and adds no new exam-access gate.
- Adaptive practice results remain separate from recorded theory exams. An automatic theory pass does not create a practical qualification, a training-pass completion or a certificate.
- Results remain scoped to the participant and school through RLS. Direct client inserts and updates are denied; deleting an account cascades its exam attempts.
- The existing daily limit, active-access checks and obligation to finish an open attempt remain unchanged. Reloading resumes the same question selection; no timer was added.
- Learning questions and answers remain available for study. This is not a proctored exam. The school remains responsible for approving its content, translations, exam conditions and practical qualifications.

## Database deployment and verification

`backend/automatic-theory-exam-review.sql` replaces only the live `abbate_private.exam_submit(uuid,jsonb)` implementation. It retains the ownership/access checks, private answer snapshot, transaction and row locks, input validation and early return for already submitted attempts. It changes no tables, policies or public RPC signatures.

Apply the SQL through a new recorded database migration before relying on automatic results in the frontend. The ALL-INKL website deployment runs tests/builds and uploads public assets; it does not apply Supabase migrations. Do not edit or replay earlier schema dumps over an existing production database.

`tests/automatic-theory-exam-review.test.cjs` runs the real SQL in PGlite. It checks both pass boundaries, unanswered questions, older 20-question forklift attempts, persisted statuses, immutable retries, unchanged historical assessments, access restrictions and the absence of automatic qualifications or fabricated staff audit entries.
