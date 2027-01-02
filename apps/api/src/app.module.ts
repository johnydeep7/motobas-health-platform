import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { AutomationModule } from './automation/automation.module';
import { JobHeartbeatModule } from './common/job-heartbeat';
import { AnalyticsModule } from './analytics/analytics.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { BookingModule } from './booking/booking.module';
import { BookingCodesModule } from './booking-codes/booking-codes.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';
import { DirectoryModule } from './directory/directory.module';
import { HealthModule } from './health/health.module';
import { MessagingModule } from './messaging/messaging.module';
import { PaymentsModule } from './payments/payments.module';
import { PrismaModule } from './prisma/prisma.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { SchedulingModule } from './scheduling/scheduling.module';
import { StaffInboxModule } from './inbox/staff-inbox.module';
import { InboundModule } from './inbound/inbound.module';
import { SiteContactModule } from './site-contact/site-contact.module';
import { SeoPagesModule } from './seo-pages/seo-pages.module';
import { SiteNavModule } from './site-nav/site-nav.module';
import { SiteAppearanceModule } from './site-appearance/site-appearance.module';
import { ReportSettingsModule } from './report-settings/report-settings.module';
import { LegalSettingsModule } from './legal-settings/legal-settings.module';
import { PlanSettingsModule } from './plan-settings/plan-settings.module';
import { SiteTextsModule } from './site-texts/site-texts.module';
import { PlatformRulesModule } from './platform-rules/platform-rules.module';
import { PlanStagesModule } from './plan-stages/plan-stages.module';
import { HomepageModule } from './homepage/homepage.module';
import { PatientPushModule } from './patient-push/patient-push.module';
import { PatientModule } from './patient/patient.module';
import { GrowthModule } from './growth/growth.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { ClinicModulesModule } from './clinic-modules/clinic-modules.module';
import { VisitFollowUpsModule } from './visit-follow-ups/visit-follow-ups.module';
import { VisitAttachmentsModule } from './visit-attachments/visit-attachments.module';
import { SpecialtyFormsModule } from './specialty-forms/specialty-forms.module';
import { LabsModule } from './labs/labs.module';
import { PrescriptionsModule } from './prescriptions/prescriptions.module';
import { PharmacyModule } from './pharmacy/pharmacy.module';
import { RetentionModule } from './retention/retention.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { ClinicExportModule } from './clinic-export/clinic-export.module';
import { EmailVerificationModule } from './email-verification/email-verification.module';
import { MedicalRecordModule } from './medical-record/medical-record.module';

@Module({
  imports: [
    JobHeartbeatModule,
    PrismaModule,
    AnnouncementsModule,
    PaymentsModule,
    AnalyticsModule,
    MessagingModule,
    AuthModule,
    HealthModule,
    DirectoryModule,
    BookingModule,
    BookingCodesModule,
    WhatsappModule,
    OrganizationsModule,
    PlatformAdminModule,
    SchedulingModule,
    AutomationModule,
    StaffInboxModule,
    InboundModule,
    SiteContactModule,
    SeoPagesModule,
    SiteNavModule,
    SiteAppearanceModule,
    ReportSettingsModule,
    PlanSettingsModule,
    LegalSettingsModule,
    SiteTextsModule,
    PlanStagesModule,
    PlatformRulesModule,
    HomepageModule,
    PatientPushModule,
    PatientModule,
    GrowthModule,
    SubmissionsModule,
    WaitlistModule,
    ClinicModulesModule,
    VisitFollowUpsModule,
    VisitAttachmentsModule,
    SpecialtyFormsModule,
    LabsModule,
    PrescriptionsModule,
    PharmacyModule,
    RetentionModule,
    SubscriptionsModule,
    ClinicExportModule,
    EmailVerificationModule,
    MedicalRecordModule,
  ],
})
export class AppModule {}
