import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { FeaturesService } from '../growth/features.service';
import { normalizePhone } from '../booking/phone';
import { passwordProblem, generateStrongPassword } from '../auth/password-policy';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { priceForPatient, priceIsUnverified } from '../common/patient-price';
import { ERASED_NAME } from '../booking/booking.service';

/**
 * «حساب المريض»: an optional account that reads every visit made with one phone number, at every clinic.
 *
 * The rule the whole file exists to keep:
 *
 *  - A patient reads every visit filed under their number, at every clinic, because it is their own record.
 *  - A clinic reads only what it wrote. Nothing here hands a clinic another clinic's visit or note; the desk's two
 *    endpoints below confirm a number and answer whether it is confirmed, and that is all they answer.
 *  - An account reads nothing until a clinic confirmed the number with the patient in front of it. Registering with
 *    somebody else's number therefore shows an empty file, not theirs.
 *
 * The number is the key the visits are already filed under (bookings store it normalized), so nothing has to be
 * merged or back-filled: the record is a read of the bookings that exist.
 */
export const PATIENT_CONSENT_VERSION = 'patient-account-2027-01-02';
export const PATIENT_CONSENT_AR =
  'بحساب المريض في «ميعاد» بوافق إن كل زيارة اتعملت برقم موبايلي تظهر في ملف واحد عندي، وسجل الزيارات ده أنا بس اللي بشوفه كامل، وكل عيادة بتشوف زياراتها هي بس. وملفي الطبي بتاعي أنا: بشوفه وأعدّله وأمسحه في أي وقت، وبيشوفه الدكتور اللي ليه زيارة مؤكدة معايا وبعد ما العيادة تأكد رقمي، وبيتقفل بعد ٣٠ يوم من الزيارة. وأنا أقدر أمسح حسابي في أي وقت، وملفي الطبي بيتمسح معاه.';

type VerifyTarget = { organizationId: string; branchId: string };

@Injectable()
export class PatientService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
    private readonly auth: AuthService,
    private readonly rules: PlatformRulesService,
  ) {}

  /**
   * Every entry point asks the switch first. A key with no row reads as off, so a fresh database answers "closed" and
   * no patient endpoint can be reached until the owner's panel says otherwise.
   */
  private async requireEnabled(): Promise<void> {
    if (!(await this.features.isOn('PATIENT_ACCOUNT')))
      throw new NotFoundException({ code: 'PATIENT_ACCOUNTS_OFF', message: 'Patient accounts are not enabled' });
  }

  /** What the page needs before anybody signs in: whether the feature is open, and the words being agreed to. */
  async publicStatus() {
    return {
      enabled: await this.features.isOn('PATIENT_ACCOUNT'),
      consentVersion: PATIENT_CONSENT_VERSION,
      consentTextAr: PATIENT_CONSENT_AR,
    };
  }

  /**
   * Opening an account. Nothing is proven here: the row records who asked, which number they claim, and the notice
   * they agreed to. The number is not trusted until a clinic confirms it.
   */
  async register(input: { fullName?: string; phone?: string; password?: string; consentAccepted?: boolean }) {
    await this.requireEnabled();
    if (input.consentAccepted !== true) throw new BadRequestException('لازم توافق على الإقرار قبل ما تعمل الحساب.');
    const fullName = (input.fullName ?? '').trim().slice(0, 120);
    if (fullName.length < 2) throw new BadRequestException('اكتب اسمك زي ما هو في الحجز.');
    let phone: string;
    try {
      phone = normalizePhone((input.phone ?? '').trim());
    } catch {
      throw new BadRequestException('اكتب رقم موبايل صحيح، مثال 01012345678.');
    }
    const problem = passwordProblem(input.password ?? '', { displayName: fullName }, (await this.rules.get()).passwordMinLength);
    if (problem) throw new BadRequestException(problem);
    // One login per number, whoever it belongs to. A staff account on the same number is refused the same way: the
    // phone column is unique on users, so the second account would be a second way into the same number's record.
    const taken = await this.prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (taken) throw new ConflictException('فيه حساب بالرقم ده بالفعل. لو هو بتاعك، ادخل بيه. لو مش بتاعك، استخدم رقمك.');
    const passwordHash = await argon2.hash(input.password!);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { phone, displayName: fullName, passwordHash, status: 'ACTIVE' }, select: { id: true } });
        const account = await tx.patientAccount.create({
          data: {
            userId: user.id,
            phone,
            fullName,
            consentVersion: PATIENT_CONSENT_VERSION,
            consentTextAr: PATIENT_CONSENT_AR,
            consentedAt: new Date(),
          },
          select: { id: true },
        });
        return { userId: user.id, accountId: account.id };
      });
      return created;
    } catch (error) {
      // Two registrations of one number at the same instant: the unique index decides, and the loser is told plainly.
      if ((error as { code?: string }).code === 'P2002') throw new ConflictException('فيه حساب بالرقم ده بالفعل.');
      throw error;
    }
  }

  /**
   * Signing in. The password check is the platform's own (same hashing, same brute-force throttle); this adds the one
   * condition that makes it a patient sign-in: the account behind it has to be a patient account.
   */
  async login(phoneInput: string, password: string, address: string) {
    await this.requireEnabled();
    let phone: string;
    try {
      phone = normalizePhone((phoneInput ?? '').trim());
    } catch {
      throw new BadRequestException('اكتب رقم موبايل صحيح.');
    }
    const session = await this.auth.login(phone, password, false, address);
    const account = await this.prisma.patientAccount.findUnique({ where: { userId: session.user.id }, select: { id: true } });
    if (!account) {
      await this.auth.revokeSession(session.token);
      throw new ForbiddenException('الحساب ده مش حساب مريض. لو بتاع عيادة، ادخل من صفحة فريق العمل.');
    }
    return session;
  }

  /**
   * The signed-in patient's own account: who they are, whether a clinic has confirmed the number yet, and what has been
   * done to the account since they last looked. Every reset a clinic did is reported here on the next sign-in — which
   * clinic, and when — because a reset the patient never hears about is exactly how a takeover stays quiet.
   */
  async me(userId: string) {
    await this.requireEnabled();
    const account = await this.prisma.patientAccount.findUnique({
      where: { userId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        verifiedAt: true,
        verifiedBranchId: true,
        createdAt: true,
        consentVersion: true,
        tempPasswordIssuedAt: true,
        tempPasswordIssuedBranchId: true,
        tempPasswordIssuedOrganizationId: true,
        resetsSeenAt: true,
        user: { select: { passwordChangeRequired: true } },
      },
    });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    const temporary = account.user.passwordChangeRequired;
    const passwordResets = await this.unseenResets(account.id, account.resetsSeenAt);
    return {
      fullName: account.fullName,
      phone: account.phone,
      verified: !!account.verifiedAt,
      verifiedAt: account.verifiedAt,
      verifiedClinic: account.verifiedAt ? await this.clinicName(account.verifiedBranchId) : null,
      createdAt: account.createdAt,
      consentVersion: account.consentVersion,
      // True while the account runs on a temporary password a clinic handed over: the page asks for its own first.
      passwordChangeRequired: temporary,
      temporaryPassword: temporary,
      temporaryIssuedBy: temporary ? await this.temporaryIssuer(account) : null,
      passwordResets,
    };
  }

  /**
   * The resets done since the patient last signed in, newest first, each naming the clinic and the time. They are shown
   * once: reading them marks them seen, so the next sign-in does not repeat what this one already said.
   */
  private async unseenResets(accountId: string, seenAt: Date | null) {
    const rows = await this.prisma.auditLog.findMany({
      where: { action: 'PATIENT_ACCOUNT_PASSWORD_RESET', entityId: accountId, ...(seenAt ? { createdAt: { gt: seenAt } } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { createdAt: true, metadata: true },
    });
    if (rows.length === 0) return [];
    const resets = await Promise.all(
      rows.map(async (row) => {
        const meta = (row.metadata ?? {}) as { branchId?: string | null; organizationId?: string | null };
        const clinic = meta.branchId ? await this.clinicName(meta.branchId) : null;
        return {
          at: row.createdAt.toISOString(),
          clinicName: clinic?.branchName ?? null,
          // A reset the panel did carries no clinic: it is the platform's own way back in, and it says so.
          facilityName: clinic?.facilityName ?? null,
        };
      }),
    );
    await this.prisma.patientAccount.update({ where: { id: accountId }, data: { resetsSeenAt: new Date() } });
    return resets;
  }

  /** The clinic whose temporary password the account is running on, for the patient to read on the page. */
  private async temporaryIssuer(account: {
    tempPasswordIssuedAt: Date | null;
    tempPasswordIssuedBranchId: string | null;
    tempPasswordIssuedOrganizationId: string | null;
  }) {
    if (!account.tempPasswordIssuedAt) return null;
    const branch = account.tempPasswordIssuedBranchId
      ? await this.prisma.branch.findUnique({
          where: { id: account.tempPasswordIssuedBranchId },
          select: { name: true, organization: { select: { name: true } } },
        })
      : null;
    return {
      facilityName: branch?.organization.name ?? null,
      branchName: branch?.name ?? null,
      issuedAt: account.tempPasswordIssuedAt.toISOString(),
    };
  }

  /**
   * The record itself: every visit filed under the confirmed number, at every clinic, newest first.
   *
   * The name on each visit is the name that was written on that booking, not the account holder's, so a booking made
   * for a relative reads as that relative's visit instead of pretending to be the account holder's own.
   */
  async record(userId: string) {
    await this.requireEnabled();
    const account = await this.prisma.patientAccount.findUnique({
      where: { userId },
      select: {
        phone: true,
        verifiedAt: true,
        verifiedBranchId: true,
        tempPasswordIssuedAt: true,
        tempPasswordIssuedBranchId: true,
        tempPasswordIssuedOrganizationId: true,
        user: { select: { passwordChangeRequired: true } },
      },
    });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    if (!account.verifiedAt) {
      return {
        verified: false,
        verifiedAt: null,
        verifiedClinic: null,
        temporaryPassword: false,
        temporaryIssuedBy: null,
        count: 0,
        clinics: 0,
        firstVisitAt: null,
        lastVisitAt: null,
        visits: [],
      };
    }
    // A temporary password the desk handed over is a password the desk knows. While the account runs on it, the record
    // is the visits of the clinic that issued it and nothing else — which is exactly what that clinic already sees. The
    // cross-clinic file opens when the patient chooses a password of their own, and only then.
    const temporary = account.user.passwordChangeRequired;
    const issuingOrganizationId = temporary ? account.tempPasswordIssuedOrganizationId : null;
    if (temporary && !issuingOrganizationId) {
      return {
        verified: true,
        verifiedAt: account.verifiedAt,
        verifiedClinic: await this.clinicName(account.verifiedBranchId),
        temporaryPassword: true,
        temporaryIssuedBy: await this.temporaryIssuer(account),
        count: 0,
        clinics: 0,
        firstVisitAt: null,
        lastVisitAt: null,
        visits: [],
      };
    }
    const rows = await this.prisma.booking.findMany({
      where: {
        patientPhoneSnapshot: account.phone,
        patientNameSnapshot: { not: ERASED_NAME },
        ...(issuingOrganizationId ? { branchService: { branch: { organizationId: issuingOrganizationId } } } : {}),
      },
      take: 300,
      select: {
        publicReference: true,
        patientNameSnapshot: true,
        status: true,
        mode: true,
        createdAt: true,
        confirmedStartAt: true,
        preferredStartAt: true,
        branchService: {
          select: {
            price: true,
            priceVerifiedAt: true,
            currency: true,
            medicalService: { select: { nameAr: true } },
            branch: { select: { name: true, organization: { select: { id: true, name: true } } } },
          },
        },
        doctor: { select: { fullName: true } },
        visitNote: { select: { bodyAr: true, updatedAt: true, diagnosisTag: { select: { nameAr: true } } } },
      },
    });
    const visits = rows
      .map((row) => ({
        publicReference: row.publicReference,
        patientName: row.patientNameSnapshot,
        status: row.status,
        mode: row.mode,
        at: (row.confirmedStartAt ?? row.preferredStartAt ?? row.createdAt).toISOString(),
        createdAt: row.createdAt.toISOString(),
        facilityId: row.branchService.branch.organization.id,
        facilityName: row.branchService.branch.organization.name,
        clinicName: row.branchService.branch.name,
        serviceName: row.branchService.medicalService.nameAr,
        doctorName: row.doctor?.fullName ?? null,
        price: priceForPatient(row.branchService),
        priceUnverified: priceIsUnverified(row.branchService),
        currency: row.branchService.currency,
        // A note is written only about a visit that happened; a booking still ahead has none.
        note: row.visitNote
          ? {
              body: row.visitNote.bodyAr,
              updatedAt: row.visitNote.updatedAt.toISOString(),
              diagnosisTag: row.visitNote.diagnosisTag?.nameAr ?? null,
            }
          : null,
      }))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const facilities = new Set(visits.map((v) => v.facilityId));
    return {
      verified: true,
      verifiedAt: account.verifiedAt,
      verifiedClinic: await this.clinicName(account.verifiedBranchId),
      // True while this file is the issuing clinic's alone, so the page can say so instead of looking like the whole one.
      temporaryPassword: temporary,
      temporaryIssuedBy: temporary ? await this.temporaryIssuer(account) : null,
      count: visits.length,
      clinics: facilities.size,
      firstVisitAt: visits.length ? visits[visits.length - 1].at : null,
      lastVisitAt: visits.length ? visits[0].at : null,
      visits,
    };
  }

  /**
   * Closing the account. The login goes and the visits stay: they are the clinics' record of appointments that really
   * happened, and the erasure page is the separate, explicit way to wipe a person's details off them.
   */
  async deleteOwnAccount(userId: string) {
    await this.requireEnabled();
    const account = await this.prisma.patientAccount.findUnique({ where: { userId }, select: { id: true } });
    if (!account) throw new NotFoundException({ code: 'PATIENT_NOT_FOUND', message: 'Patient account not found' });
    const staff = await this.prisma.organizationMembership.count({ where: { userId, status: 'ACTIVE' } });
    if (staff > 0) throw new ConflictException('الحساب ده مربوط بشغل في عيادة، فمينفعش يتمسح من هنا.');
    await this.prisma.$transaction(async (tx) => {
      await tx.authSession.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      // The medical file goes with the account, explicitly as well as by the foreign key: closing an account is the
      // moment a person takes their health data back, and it must not depend on a cascade a later migration could drop.
      await tx.patientMedicalRecordValue.deleteMany({ where: { accountId: account.id } });
      await tx.patientAccount.delete({ where: { id: account.id } });
      await tx.user.delete({ where: { id: userId } });
    });
    return { deleted: true };
  }

  // ---------- The clinic's side: confirming a number ----------

  /**
   * What the desk sees for one number: does an account exist, and is it confirmed. `canConfirm` is true only when
   * this branch actually has a visit filed under that number, which is the fact the desk is looking at.
   */
  async lookupForClinic(target: VerifyTarget, phoneInput: string) {
    await this.requireEnabled();
    let phone: string;
    try {
      phone = normalizePhone((phoneInput ?? '').trim());
    } catch {
      throw new BadRequestException('اكتب رقم موبايل صحيح.');
    }
    const account = await this.prisma.patientAccount.findUnique({ where: { phone }, select: { fullName: true, verifiedAt: true } });
    const served = await this.prisma.booking.count({
      where: { patientPhoneSnapshot: phone, branchId: target.branchId, patientNameSnapshot: { not: ERASED_NAME } },
    });
    if (!account) return { exists: false, canConfirm: false, verified: false, name: null };
    return { exists: true, canConfirm: served > 0, verified: !!account.verifiedAt, name: account.fullName };
  }

  /**
   * The desk confirms that the number on this visit belongs to the person standing in front of it.
   *
   * The visit is the proof: the desk picks a booking at its own branch, and the server reads the number off that
   * booking rather than taking one typed in, so the confirmation cannot land on a different person by a typo. A clinic
   * with no visit under the number cannot confirm it at all, which is what stops one clinic from confirming numbers it
   * never served.
   */
  async verifyForClinic(actorUserId: string, target: VerifyTarget, input: { bookingId?: string; phone?: string }) {
    await this.requireEnabled();
    let phone: string | null = null;
    if (input.bookingId) {
      const booking = await this.prisma.booking.findFirst({
        where: { id: input.bookingId, branchId: target.branchId, branchService: { branch: { organizationId: target.organizationId } } },
        select: { patientPhoneSnapshot: true, patientNameSnapshot: true },
      });
      if (!booking) throw new NotFoundException('الحجز ده مش في الفرع ده.');
      if (booking.patientNameSnapshot === ERASED_NAME) throw new ConflictException('الحجز ده اتمسحت منه بيانات المريض.');
      phone = booking.patientPhoneSnapshot;
    } else if (input.phone) {
      try {
        phone = normalizePhone(input.phone.trim());
      } catch {
        throw new BadRequestException('اكتب رقم موبايل صحيح.');
      }
    } else {
      throw new BadRequestException('اختار الحجز اللي المريض واقف عليه.');
    }
    const account = await this.prisma.patientAccount.findUnique({
      where: { phone },
      select: { id: true, fullName: true, verifiedAt: true },
    });
    if (!account) throw new NotFoundException('الرقم ده مفيش عليه حساب مريض. لو المريض عمل حساب، اتأكد إنه كتب نفس الرقم.');
    const served = await this.prisma.booking.count({
      where: { patientPhoneSnapshot: phone, branchId: target.branchId, patientNameSnapshot: { not: ERASED_NAME } },
    });
    if (served === 0) throw new ForbiddenException('الرقم ده مالوش زيارة في الفرع ده، فمينفعش يتأكد من هنا.');
    if (account.verifiedAt) return { verified: true, alreadyVerified: true, name: account.fullName };
    await this.prisma.$transaction(async (tx) => {
      await tx.patientAccount.update({
        where: { id: account.id },
        data: { verifiedAt: new Date(), verifiedByUserId: actorUserId, verifiedBranchId: target.branchId },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'PATIENT_ACCOUNT_VERIFIED',
          entityType: 'PatientAccount',
          entityId: account.id,
          metadata: { branchId: target.branchId, organizationId: target.organizationId, phoneTail: phone!.slice(-3) },
        },
      });
    });
    return { verified: true, alreadyVerified: false, name: account.fullName };
  }

  /**
   * Taking a confirmation back: the desk confirmed the wrong person, or the number changed hands. Only the clinic
   * whose own branch gave the confirmation can undo it, so one clinic can never revoke another's.
   */
  async unverifyForClinic(actorUserId: string, target: VerifyTarget, input: { phone?: string }) {
    await this.requireEnabled();
    let phone: string;
    try {
      phone = normalizePhone((input.phone ?? '').trim());
    } catch {
      throw new BadRequestException('اكتب رقم موبايل صحيح.');
    }
    const account = await this.prisma.patientAccount.findUnique({
      where: { phone },
      select: { id: true, verifiedAt: true, verifiedBranchId: true },
    });
    if (!account) throw new NotFoundException('الرقم ده مفيش عليه حساب مريض.');
    if (!account.verifiedAt) return { verified: false, alreadyUnverified: true };
    const branch = account.verifiedBranchId
      ? await this.prisma.branch.findUnique({ where: { id: account.verifiedBranchId }, select: { organizationId: true } })
      : null;
    if (!branch || branch.organizationId !== target.organizationId) throw new ForbiddenException('التأكيد ده مش من عيادتك، فمينفعش تلغيه.');
    await this.prisma.$transaction(async (tx) => {
      await tx.patientAccount.update({
        where: { id: account.id },
        data: { verifiedAt: null, verifiedByUserId: null, verifiedBranchId: null },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'PATIENT_ACCOUNT_UNVERIFIED',
          entityType: 'PatientAccount',
          entityId: account.id,
          metadata: { branchId: target.branchId, organizationId: target.organizationId, phoneTail: phone.slice(-3) },
        },
      });
    });
    return { verified: false, alreadyUnverified: false };
  }

  /**
   * «الرقم اتأكد» + «نسيت كلمة المرور»: the desk hands the patient a fresh temporary password, because there is no SMS or
   * email channel on this stack and an account nobody can recover is a support burden on the clinic.
   *
   * The same rule as the confirmation applies: the desk can only do this for a number this branch actually served, and
   * the patient is standing in front of it. The temporary password is generated here, returned once for the desk to hand
   * over, and never stored or shown again. The patient must choose their own on the next sign-in, which is also what
   * makes a takeover visible: their old password stops working immediately and every open session ends.
   */
  async resetPasswordForClinic(actorUserId: string, target: VerifyTarget, input: { bookingId?: string; phone?: string }) {
    await this.requireEnabled();
    let phone: string | null = null;
    if (input.bookingId) {
      const booking = await this.prisma.booking.findFirst({
        where: { id: input.bookingId, branchId: target.branchId, branchService: { branch: { organizationId: target.organizationId } } },
        select: { patientPhoneSnapshot: true, patientNameSnapshot: true },
      });
      if (!booking) throw new NotFoundException('الحجز ده مش في الفرع ده.');
      if (booking.patientNameSnapshot === ERASED_NAME) throw new ConflictException('الحجز ده اتمسحت منه بيانات المريض.');
      phone = booking.patientPhoneSnapshot;
    } else if (input.phone) {
      try {
        phone = normalizePhone(input.phone.trim());
      } catch {
        throw new BadRequestException('اكتب رقم موبايل صحيح.');
      }
    } else {
      throw new BadRequestException('اختار الحجز اللي المريض واقف عليه.');
    }
    const account = await this.prisma.patientAccount.findUnique({ where: { phone }, select: { id: true, userId: true, fullName: true } });
    if (!account) throw new NotFoundException('الرقم ده مفيش عليه حساب مريض.');
    const served = await this.prisma.booking.count({
      where: { patientPhoneSnapshot: phone, branchId: target.branchId, patientNameSnapshot: { not: ERASED_NAME } },
    });
    if (served === 0) throw new ForbiddenException('الرقم ده مالوش زيارة في الفرع ده، فمينفعش يتعمل من هنا.');
    const password = generateStrongPassword();
    const passwordHash = await argon2.hash(password);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: account.userId }, data: { passwordHash, passwordChangeRequired: true } });
      // The account remembers which clinic handed this password over. It is the desk's password as much as the
      // patient's, so it opens this clinic's visits only, until the patient replaces it with one of their own.
      await tx.patientAccount.update({
        where: { id: account.id },
        data: {
          tempPasswordIssuedAt: now,
          tempPasswordIssuedByUserId: actorUserId,
          tempPasswordIssuedBranchId: target.branchId,
          tempPasswordIssuedOrganizationId: target.organizationId,
        },
      });
      // A reset is also the answer to "somebody else is in my account": every open session ends with it.
      await tx.authSession.updateMany({ where: { userId: account.userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.refreshToken.updateMany({ where: { userId: account.userId, revokedAt: null }, data: { revokedAt: now } });
      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'PATIENT_ACCOUNT_PASSWORD_RESET',
          entityType: 'PatientAccount',
          entityId: account.id,
          metadata: {
            branchId: target.branchId,
            organizationId: target.organizationId,
            phoneTail: phone!.slice(-3),
            temporaryScope: 'ISSUING_CLINIC_ONLY',
          },
        },
      });
    });
    return {
      name: account.fullName,
      password,
      passwordChangeRequired: true,
      // What the desk may tell the patient: this password opens their visits at this clinic, and their own password
      // opens the rest.
      temporaryScope: await this.clinicName(target.branchId),
    };
  }

  /** «الفرع الرئيسي - عيادة د. مني»: the clinic a confirmation came from, for the patient to read. */
  private async clinicName(branchId: string | null) {
    if (!branchId) return null;
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { name: true, organization: { select: { name: true } } },
    });
    if (!branch) return null;
    return { branchName: branch.name, facilityName: branch.organization.name };
  }
}
