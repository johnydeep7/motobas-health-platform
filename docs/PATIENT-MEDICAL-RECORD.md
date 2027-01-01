# «الملف الطبي»: the patient's own medical file

The patient's file, written by the patient, read by a doctor only through a visit of his own. It sits beside
`docs/PATIENT-FILE.md` (the door to the visits) and `docs/PATIENT-ACCOUNTS.md` (the account behind it), and it answers
the one question the visit record cannot: what does a doctor need to know about this person before he treats them.

Nothing on the booking path reads this file. A patient who never opens an account is exactly where they were.

## The questions, and why these seven

The owner writes the list in the panel, so this is the starting list, not the limit. Each one was chosen because a
doctor asks it in the first minute of a visit and because a patient can answer it without a lab result:

| Question | Shape | Why it is asked |
|---|---|---|
| فصيلة الدم | one of nine choices, including «مش عارف» | Read before any procedure; «مش عارف» is a real answer and is drawn as one. |
| الحساسية | long text | The single field that can change a prescription. Drug, food or other, and what happened. |
| الأمراض المزمنة | long text | Pressure, diabetes, asthma, and since when: what the visit is often really about. |
| الأدوية الحالية | long text | What not to prescribe, and what explains a symptom. |
| العمليات السابقة | long text | Anaesthesia history, missing organs, implants. |
| تطعيمات الأطفال | long text | A paediatric visit starts here; an adult leaves it empty, which costs nothing. |
| ملاحظات تانية | long text | The space the six above do not cover. |

No field is required. There is no `isRequired` column, because a required medical question is a form a frightened
person abandons at the desk. An empty file is a valid file and reads as «مش مكتوب», never as an error.

## Who reads what

| Reader | Reads | Cannot |
|---|---|---|
| The patient | their own file, every field, and edits or clears any of it | read anybody else's |
| The doctor | the file of a patient who has **a confirmed visit with him**, from that visit's screen, for 30 days after it | read a file for a patient with no booking of his, open one from a request or a cancellation, or open it by phone number |
| Reception | nothing | there is no route in this feature that a desk session can call |
| Clinic owner / manager | nothing | the panel's patient list shows accounts and visits, not medical answers |
| Platform admin | the **questions** and how many patients answered each | read a single answer |

The visit has to be a real one. `medicalRecordAccess()` (`medical-record-access.ts`) is the only place the rule lives:
a booking in `CONFIRMED`, `CHECKED_IN` or `COMPLETED`, still inside `MEDICAL_RECORD_WINDOW_DAYS` (30) of its own time.
A request, a cancellation, a no-show, an expired or rejected request are refused with `MEDICAL_RECORD_VISIT_NOT_CONFIRMED`;
a visit past the window is refused with `MEDICAL_RECORD_WINDOW_CLOSED`. The doctor's list asks the same function and sends
the answer with each row (`medicalRecord: { open, reason, windowDays }`), so the button on the screen and the gate on the
API cannot disagree, and the page never counts the days itself. Every refused open writes one `MEDICAL_RECORD_READ_REFUSED`
audit row with the booking, the branch and the reason, and no answer.

The doctor's read is refused while the patient's number is unconfirmed, because an account can be opened with a number
its owner does not hold: an unconfirmed file belongs to whoever typed the number, and handing it to a doctor would put
a stranger's entries in front of somebody else's visit. The confirmation is the clinic's, given with the patient
standing in front of it — the same confirmation that opens the visit record.

Every doctor's read writes one audit row (`MEDICAL_RECORD_READ_BY_DOCTOR`) naming the booking and the branch, never a
value. A patient's save writes one row (`MEDICAL_RECORD_SAVED`) naming which questions changed, never a value. The
audit log is read in the panel, and a medical answer must not land there.

## Where it lives

| Piece | Path |
|---|---|
| Questions | `MedicalRecordField` (`medical_record_fields`), `prisma/schema.prisma` |
| Answers | `PatientMedicalRecordValue` (`patient_medical_record_values`), one row per patient per question |
| Rules | `apps/api/src/medical-record/medical-record.service.ts` |
| Patient API | `GET`/`PUT /api/v1/patient/medical-record` (`patient.controller.ts`) |
| Doctor API | `GET /api/v1/me/doctor/bookings/:bookingId/medical-record` (`doctor-me.controller.ts`) |
| Admin API | `/platform-admin/manage/medical-record` (`medical-record.controller.ts`) |
| Patient page | «ملفك الطبي» on `apps/web/app/my-record/page.tsx` |
| Doctor screen | the «الملف الطبي» button on each visit in `apps/web/app/staff/me/page.tsx` |
| Admin tab | «الملف الطبي» (`apps/web/app/admin/manage/tabs/MedicalRecordTab.tsx`) |
| The form itself | `apps/web/app/_components/MedicalRecordPanel.tsx`, drawn editable and read-only |

### Why the answers are keyed by a string and not by the question's id

`patient_medical_record_values.field_key` stores the question's permanent key. A question the owner deletes or replaces
therefore cannot hand one patient's answer to another question, and deleting the question does not cascade into the
answers: they stay in the table with nothing drawing them. That is deliberate. Deleting what a person wrote about their
own health is not a side effect of tidying a form, and the panel says how many answers it left unread.

Hiding (`isActive = false`) is the ordinary way to retire a question: the answers stay and come back if he shows it
again.

## Switches

Two keys, both off by default, and both are needed:

- `PATIENT_ACCOUNT` — the account the file lives in. With it off there is no account, so there is no file.
- `PATIENT_MEDICAL_RECORD` — the file itself. With it off every route here answers 404, no question is drawn, and no
  health data is collected. Answers already written stay in the database and reappear if he turns it back on.

The second key exists because collecting health data is a separate decision from letting a patient read their visits:
the owner can open the account and keep the medical file closed, which is what the live site does today.

The doctor's side is **not** sold per clinic (it is absent from `SOLD_FEATURE_STAGE`), so the switch alone decides. If
he ever wants the file to belong to a package, it is one line in `apps/api/src/common/clinic-feature.ts` — a product
decision, not a code change.

## Retention and deletion

- An answer lives while the account lives. Clearing a field deletes that one row in the same save.
- Closing the account (`DELETE /patient/account`) deletes the file with it, through `onDelete: Cascade`. The visits
  stay with the clinics that recorded them, as before.
- A booking erased by the patient erases nothing here: the file belongs to the account, not to the booking. A doctor
  opening an erased booking is told there is nothing to read (`ERASED`) instead of seeing a file.
- The policy's own words for this are being written separately (see the next section); the code above is what they must
  describe.

## What the policy text must say, and who writes it

The privacy policy is written by the owner's own legal-text work, not by this change: `packages/contracts/src/texts.ts`
and `PrivacyView.tsx` are untouched here. The facts the text has to carry, so it matches what the code actually does:

- **What is collected:** the seven questions above (and any the owner adds), all optional, written by the patient.
- **Who reads it:** the patient; the doctor on a visit of his own, after a clinic confirmed the number; never reception,
  never a clinic owner or manager, never the platform admin (who writes the questions and sees counts only).
- **That reads are logged:** every doctor's read writes one audit row with the booking, the branch and the time, and no
  answer.
- **Retention:** while the account lives; a cleared answer is deleted in the same save.
- **Deletion:** closing the account deletes the file with it; the visits stay with the clinics that recorded them.
- **The switch:** the file ships closed and opens only from the panel, so a published sentence that says it is live is
  true only from the moment the owner opens it.

`docs/PATIENT-FILE.md` §«الملف الطبي» and this section are the two places a writer needs; nothing in the code has to
change for the wording.

## What is not built, on purpose

- **The mobile app.** The patient's file is on the web page only for now; the app reads the same API, so the screen is a
  small piece of work when he wants it.
- **The doctor writing into the file.** The doctor writes the visit note (`VISIT_LOG`) and the specialty form; the file
  is the patient's own account of their health. Mixing the two would put words in the patient's mouth.
- **Attachments in the file.** Prescriptions, labs and scans are per visit (`VISIT_ATTACHMENTS`), not per person.
- **Reading by phone number.** A doctor reaches a file through a booking or not at all.

## Tests

- `apps/api/test/patient-medical-record.integration.test.mjs` — both switches close everything; the patient writes and
  reads their own file; an empty answer clears one field; a choice outside the list and a date that is not a date are
  refused; a doctor reads the file of his own visit and not of another doctor's; an unconfirmed number hands the doctor
  nothing; a question the owner hides stops being asked and keeps its answers; deleting a question keeps the answers and
  reports how many; closing the account deletes the file; no route returns an answer to the panel.
- `apps/web/test/components/medical-record-panel.test.tsx` — the editable form saves and reports the refusal; the
  read-only view draws only the answers that exist.
