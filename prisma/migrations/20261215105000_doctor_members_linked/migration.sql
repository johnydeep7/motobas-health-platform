-- Every existing doctor member lands linked, not only the ones added after this change.
--
-- The team screen now makes a doctor profile when it adds a doctor, but clinics already have doctors on staff whose
-- accounts were made before that: they sign in and find an empty platform, because no profile is behind the account.
-- This gives each active DOCTOR membership without a profile one, linked to the branch the member was added for (or to
-- every branch of the clinic when the membership covers the whole clinic). Nothing is invented beyond the name the
-- account already shows; the doctor fills in the rest from his own page, and the platform admin can edit it.
INSERT INTO "doctor_profiles" ("id", "user_id", "full_name", "default_appointment_minutes", "verification", "income_basis")
SELECT gen_random_uuid(), u."id", left(u."display_name", 160), 20, 'UNVERIFIED', 'PER_VISIT'
FROM "users" u
WHERE EXISTS (
  SELECT 1 FROM "organization_memberships" m
  WHERE m."user_id" = u."id" AND m."role" = 'DOCTOR' AND m."status" = 'ACTIVE'
)
AND NOT EXISTS (SELECT 1 FROM "doctor_profiles" d WHERE d."user_id" = u."id");

INSERT INTO "doctor_organization_links" ("id", "doctor_id", "branch_id", "is_active")
SELECT gen_random_uuid(), d."id", b."id", true
FROM "doctor_profiles" d
JOIN "organization_memberships" m ON m."user_id" = d."user_id" AND m."role" = 'DOCTOR' AND m."status" = 'ACTIVE'
JOIN "branches" b ON b."organization_id" = m."organization_id" AND (m."branch_id" IS NULL OR b."id" = m."branch_id")
WHERE NOT EXISTS (
  SELECT 1 FROM "doctor_organization_links" l WHERE l."doctor_id" = d."id" AND l."branch_id" = b."id"
);
