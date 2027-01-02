# Legal and compliance checklist (not legal advice)

This is an engineering checklist to bring to an Egyptian lawyer before real patients use the platform. It is not legal advice and none of it has been reviewed by a lawyer. Statements about laws below are the engineer's understanding and must be confirmed.

## Laws and bodies to ask about
- Personal Data Protection Law No. 151 of 2020 and its executive regulations: health data is sensitive personal data. Ask about: registration/licence with the Personal Data Protection Centre, appointing a data protection officer, cross-border transfer rules (hosting abroad), breach notification duties.
- Rules for online health services and advertising of medical services (Ministry of Health and Population, medical syndicate). Ask whether a directory/booking platform needs a licence, and whether listing doctors needs syndicate licence verification.
- Consumer protection and e-commerce rules (terms, cancellation, complaints).
- Telecom/messaging rules for WhatsApp and SMS (sender registration, templates, opt-in).
- Company registration and tax for the operator.

## What the product already does
- Collects the minimum for a booking: name and mobile number. No national ID, no medical history.
- Phone ownership is verified by OTP before booking.
- Staff access is role-scoped per organization and branch; doctors only see bookings for their own services.
- Audit log and booking event history for status changes and administrator decisions.
- Manage-booking tokens are stored hashed and expire; sessions and refresh tokens are stored hashed and revocable.
- Messages and push notifications never contain medical details; push never contains patient names or numbers.
- HTTPS-only in the provided deployment, HttpOnly cookies, CSRF protection, rate limits.

## Gaps that need a decision or work before launch
| Item | Why | Owner |
|---|---|---|
| Privacy policy and terms of use in Arabic | Required for consent; must say what is collected, why, retention, who sees it | Lawyer + you |
| Consent capture at booking | The schema has a `ConsentRecord` table, but the booking screens do not show a consent text or record consent yet | Build after policy text exists |
| Data retention and deletion | Define how long bookings and phone numbers are kept; add a deletion/anonymization job and a request process (access, correction, deletion) | Built: the published policy states 24 months and `RetentionJobs` deletes on that period (`docs/OPERATIONS.md`), with the delete switch off until the owner opens it; the request process is the erase, `/delete-account` and the email route (`docs/store-submission.md`). A lawyer still has to confirm the period |
| Data processing agreements | With the hosting provider, the WhatsApp/SMS provider, Expo (push) | You |
| Hosting location | If the server is outside Egypt, ask about transfer rules | Lawyer |
| Provider verification process | Written procedure for checking clinic licences and doctor syndicate cards before pressing "verify" | You |
| Clinic contracts | Responsibility for appointment accuracy, no-show handling, complaints | Lawyer |
| Medical disclaimer | The directory is not medical advice and does not provide emergency care; show emergency numbers | Lawyer + content |
| Incident response plan | Who is told, in what time, if data leaks | You |
| Security review | Independent penetration test before launch | Third party |
| App store requirements | Apple/Google ask for a privacy policy URL, data safety form, account deletion flow for apps with accounts | You |

## Operational reminders
- Restrict who has the platform-admin login; use a long unique passphrase.
- Keep backups encrypted and off the server; restore-test them.
- Do not paste patient data into support chats or tickets.
