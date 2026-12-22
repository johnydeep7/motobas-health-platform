-- «حساب المريض»: an optional account that reads every visit made with one phone number, at every clinic.
--
-- The row is the proof, not the password. A patient opens the account with a name, a number and a password, and it
-- shows nothing at all until a clinic confirms, with the patient standing at its desk, that the number is theirs. So a
-- stranger who registers somebody else's number learns nothing about them: the record is empty until the owner of the
-- number walks into a clinic and proves it.
CREATE TABLE "patient_accounts" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "consent_version" VARCHAR(40) NOT NULL,
    "consent_text_ar" VARCHAR(2000) NOT NULL,
    "consented_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "verified_by_user_id" UUID,
    "verified_branch_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "patient_accounts_pkey" PRIMARY KEY ("id")
);

-- One account per number and one account per login: a second account on the same number would be a second way to read
-- the same record, and the clinic's confirmation is about the number, not about a particular sign-in.
CREATE UNIQUE INDEX "patient_accounts_user_id_key" ON "patient_accounts"("user_id");
CREATE UNIQUE INDEX "patient_accounts_phone_key" ON "patient_accounts"("phone");

-- The account goes with its login: deleting the account deletes the person's way in, and the visits stay where the
-- clinics recorded them, which is what the erasure page already promises about a booking.
ALTER TABLE "patient_accounts" ADD CONSTRAINT "patient_accounts_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The switch ships OFF, the way every feature on this platform ships: the row exists so the panel lists it, and it is
-- his click that opens the feature on the live site. Nothing on the site changes until he turns it on, and nothing here
-- enables a feature that is still being built.
INSERT INTO "feature_switches" ("key", "label_ar", "description_ar", "is_enabled", "updated_at")
VALUES (
    'PATIENT_ACCOUNT',
    'حساب المريض وملف زياراته',
    'المريض يعمل حساب اختياري برقمه وكلمة مرور، والعيادة تأكد الرقم وهو قدامها أول زيارة. بعد التأكيد يشوف ملف واحد فيه كل زياراته في كل العيادات: التاريخ والعيادة والدكتور والخدمة والسعر وملاحظة الدكتور. قبل التأكيد الحساب موجود والملف فاضي، فمفيش حد يقدر يشوف زيارات رقم مش بتاعه. كل عيادة تفضل شايفة زياراتها هي بس. لو مقفول، الحجز من غير حساب زي ما هو بالظبط.',
    false,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO NOTHING;
