-- «وحدات العيادة»: a clinic's kind, and the two modules that kind makes available to it.
-- Both modules start closed for every clinic, and the kind starts empty, so nothing changes anywhere until the owner
-- sets a kind and opens a module for that clinic.
CREATE TYPE "ClinicKind" AS ENUM ('DENTAL', 'PHYSIO');
CREATE TYPE "DentalCaseStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "PhysioPlanStatus" AS ENUM ('ACTIVE', 'DONE', 'STOPPED');

ALTER TABLE "organizations" ADD COLUMN "clinic_kind" "ClinicKind";
ALTER TABLE "organizations" ADD COLUMN "module_dental" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "organizations" ADD COLUMN "module_physio" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "dental_materials" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name_ar" VARCHAR(160) NOT NULL,
    "unit_ar" VARCHAR(40) NOT NULL DEFAULT 'علبة',
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "min_quantity" INTEGER NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(10,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "dental_materials_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "dental_materials_organization_id_is_active_idx" ON "dental_materials"("organization_id", "is_active");
ALTER TABLE "dental_materials" ADD CONSTRAINT "dental_materials_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "dental_procedure_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name_ar" VARCHAR(160) NOT NULL,
    "default_price" DECIMAL(10,2),
    "material_cost" DECIMAL(10,2),
    "notes_ar" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "dental_procedure_templates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "dental_procedure_templates_organization_id_is_active_idx" ON "dental_procedure_templates"("organization_id", "is_active");
ALTER TABLE "dental_procedure_templates" ADD CONSTRAINT "dental_procedure_templates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "dental_cases" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "booking_id" UUID,
    "template_id" UUID,
    "procedure_ar" VARCHAR(160) NOT NULL,
    "patient_label" VARCHAR(120),
    "price" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "material_cost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "lab_cost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "other_cost" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "status" "DentalCaseStatus" NOT NULL DEFAULT 'OPEN',
    "notes_ar" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "dental_cases_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "dental_cases_organization_id_created_at_idx" ON "dental_cases"("organization_id", "created_at");
CREATE INDEX "dental_cases_branch_id_created_at_idx" ON "dental_cases"("branch_id", "created_at");
ALTER TABLE "dental_cases" ADD CONSTRAINT "dental_cases_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "dental_cases" ADD CONSTRAINT "dental_cases_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "dental_procedure_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "physio_packages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name_ar" VARCHAR(160) NOT NULL,
    "sessions_count" INTEGER NOT NULL,
    "price" DECIMAL(10,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "physio_packages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "physio_packages_organization_id_is_active_idx" ON "physio_packages"("organization_id", "is_active");
ALTER TABLE "physio_packages" ADD CONSTRAINT "physio_packages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "physio_plans" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "package_id" UUID,
    "booking_id" UUID,
    "patient_label" VARCHAR(120) NOT NULL,
    "diagnosis_ar" VARCHAR(200),
    "total_sessions" INTEGER NOT NULL,
    "price" DECIMAL(10,2),
    "status" "PhysioPlanStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes_ar" VARCHAR(800),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "physio_plans_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "physio_plans_organization_id_status_created_at_idx" ON "physio_plans"("organization_id", "status", "created_at");
CREATE INDEX "physio_plans_branch_id_created_at_idx" ON "physio_plans"("branch_id", "created_at");
ALTER TABLE "physio_plans" ADD CONSTRAINT "physio_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "physio_plans" ADD CONSTRAINT "physio_plans_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "physio_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "physio_sessions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "scheduled_at" TIMESTAMPTZ(3),
    "attended_at" TIMESTAMPTZ(3),
    "note_ar" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "physio_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "physio_sessions_plan_id_number_key" ON "physio_sessions"("plan_id", "number");
ALTER TABLE "physio_sessions" ADD CONSTRAINT "physio_sessions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "physio_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
