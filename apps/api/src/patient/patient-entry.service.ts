import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { PATIENT_CONSENT_AR, PATIENT_CONSENT_VERSION } from './patient.service';
import { FeaturesService } from '../growth/features.service';
import { normalizePhone } from '../booking/phone';
import { PatientMailerService } from '../messaging/patient-mailer.service';
import { GoogleIdentityService } from './google-identity.service';

/**
 * «ملفك عند ميعاد»: the patient's way into their own file.
 *
 * The shape the owner settled on 23 December, and the reason for each part:
 *
 *  - One phone number and «كمّل». A device already verified for that number goes straight in, with no second step.
 *  - Any other device sees one screen with three ways in — «أكد بجوجل», «كود على الإيميل», «كود من العيادة» — and that
 *    screen is identical whether or not the number has a file. It never says «مفيش حساب بالرقم ده», because that would
 *    turn the page into a way to test which numbers are patients.
 *  - A clinic code is the only path that can open a number for the first time. Google and email prove an address; only a
 *    human at a clinic who can see the patient proves a phone number. Letting Google open a number would let anybody who
 *    knows a patient's number read their visits and their doctor's notes.
 *  - Google and email are therefore linked **from inside the file**, after the clinic has opened it, and from then on they
 *    open it on any new device.
 *  - Every path that does not open the file lands on the same neutral answer, so the screen cannot be used to learn who
 *    has a file.
 */
const CODE_TTL_MINUTES = 15;
const EMAIL_CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
/** Long enough that a patient's own phone does not have to be verified again every month, short enough to expire. */
const DEVICE_DAYS = 400;

export type EntryMethod = 'GOOGLE' | 'EMAIL' | 'CLINIC';
/** What every path that does not open the file answers. One object, so no path can answer differently by accident. */
const NEUTRAL = {
  opened: false,
  methods: ['GOOGLE', 'EMAIL', 'CLINIC'] as EntryMethod[],
  messageAr: 'لو الرقم ده ليه ملف عند ميعاد، هيتفتح بعد ما نتأكد إنه بتاعك. أول مرة بيتأكد الرقم من العيادة في زيارتك.',
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class PatientEntryService {
  private readonly logger = new Logger(PatientEntryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
    private readonly auth: AuthService,
    private readonly mailer: PatientMailerService,
    private readonly google: GoogleIdentityService,
  ) {}

  private async requireEnabled(): Promise<void> {
    if (!(await this.features.isOn('PATIENT_ACCOUNT'))) throw new NotFoundException('ملف المريض مقفول دلوقتي.');
  }

  /** Everything the page needs before the patient types anything. */
  async status() {
    return {
      enabled: await this.features.isOn('PATIENT_ACCOUNT'),
      googleClientId: this.google.clientId,
      googleEnabled: this.google.enabled,
      emailEnabled: this.mailer.enabled,
      // The notice the person agrees to, from the same constant the agreement is stored with.
      consentVersion: PATIENT_CONSENT_VERSION,
      consentTextAr: PATIENT_CONSENT_AR,
    };
  }

  /**
   * The first step: one number. A device that has already been verified for it goes straight in; anything else gets the
   * one screen. Both answers are built here so the screen can never be told which case it is looking at.
   */
  async entry(phoneInput: string, deviceToken: string | null) {
    await this.requireEnabled();
    const phone = this.phone(phoneInput);
    if (deviceToken) {
      const device = await this.deviceByToken(deviceToken);
      if (device && device.account.phone === phone) {
        await this.prisma.patientDevice.update({ where: { id: device.id }, data: { lastSeenAt: new Date() } });
        const session = await this.auth.sessionForUser(device.account.userId);
        return { opened: true, via: 'DEVICE' as const, phone, ...session };
      }
    }
    return { ...NEUTRAL, phone };
  }

  /**
   * «أكد بجوجل» at the entry screen. The Google account must already be linked to a file for this number — linking is
   * done from inside the file — so an unknown Google account opens nothing and is answered exactly like everything else.
   */
  async entryWithGoogle(phoneInput: string, credential: string, userAgent: string | null) {
    await this.requireEnabled();
    const phone = this.phone(phoneInput);
    const identity = await this.googleIdentity(credential);
    if (!identity) return NEUTRAL;
    const linked = await this.prisma.patientIdentity.findUnique({
      where: { kind_value: { kind: 'GOOGLE', value: identity.subject } },
      select: { id: true, accountId: true, account: { select: { phone: true, verifiedAt: true, userId: true } } },
    });
    if (!linked || linked.account.phone !== phone || !linked.account.verifiedAt) return NEUTRAL;
    await this.prisma.patientIdentity.update({ where: { id: linked.id }, data: { lastUsedAt: new Date() } });
    const session = await this.auth.sessionForUser(linked.account.userId);
    const device = await this.trustDevice(linked.accountId, 'GOOGLE', userAgent);
    return { opened: true, via: 'GOOGLE' as const, phone, deviceToken: device.token, ...session };
  }

  /**
   * «كود على الإيميل»: the code goes to the address the patient linked from inside their file. The answer never says
   * whether an address was found, so the same call is made for a number with a file and a number without one.
   */
  async emailCodeStart(phoneInput: string) {
    await this.requireEnabled();
    const phone = this.phone(phoneInput);
    const ack = { sent: true, messageAr: 'لو فيه إيميل مربوط بالرقم ده، هيوصلك كود من ٦ أرقام دلوقتي.' };
    if (!this.mailer.enabled) return ack;
    const account = await this.prisma.patientAccount.findUnique({
      where: { phone },
      select: { id: true, verifiedAt: true, identities: { where: { kind: 'EMAIL' }, select: { email: true }, take: 1 } },
    });
    const email = account?.identities[0]?.email;
    if (!account || !account.verifiedAt || !email) return ack;
    const code = this.sixDigits();
    await this.prisma.patientCode.create({
      data: {
        kind: 'EMAIL',
        phone,
        accountId: account.id,
        email,
        codeHash: sha256(code),
        expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60_000),
      },
    });
    // A failed send is not the patient's business and must not become a way to test numbers: the answer stays the same.
    await this.mailer
      .sendCode(email, code, 'الدخول على ملفك عند ميعاد')
      .catch((error) => this.logger.warn(`patient email code failed: ${(error as Error).message}`));
    return ack;
  }

  /** The six digits from the email. */
  async emailCodeConfirm(phoneInput: string, codeInput: string, userAgent: string | null) {
    await this.requireEnabled();
    const phone = this.phone(phoneInput);
    const code = (codeInput ?? '').trim();
    const row = await this.liveCode(phone, 'EMAIL');
    if (!row || !this.codeMatches(row.codeHash, code)) {
      if (row) await this.bumpAttempts(row.id);
      throw new UnauthorizedException('الكود مش صح أو انتهت مدته. اطلب كود جديد.');
    }
    const account = await this.prisma.patientAccount.findUnique({
      where: { id: row.accountId! },
      select: { id: true, userId: true, verifiedAt: true },
    });
    if (!account || !account.verifiedAt) throw new UnauthorizedException('الكود مش صح أو انتهت مدته. اطلب كود جديد.');
    await this.consume(row.id);
    const session = await this.auth.sessionForUser(account.userId);
    const device = await this.trustDevice(account.id, 'EMAIL', userAgent);
    return { opened: true, via: 'EMAIL' as const, phone, deviceToken: device.token, ...session };
  }

  /**
   * «كود من العيادة»: the only path that opens a number for the first time. Reception confirmed the person in front of it
   * on that booking; the code is worth nothing without that, which is why it is issued against a booking and expires.
   */
  async clinicCodeConfirm(phoneInput: string, codeInput: string, userAgent: string | null) {
    await this.requireEnabled();
    const phone = this.phone(phoneInput);
    const code = (codeInput ?? '').replace(/\s+/g, '');
    const row = await this.liveCode(phone, 'CLINIC');
    if (!row || !this.codeMatches(row.codeHash, code)) {
      if (row) await this.bumpAttempts(row.id);
      throw new UnauthorizedException('الكود مش صح أو انتهت مدته. اطلب كود جديد من العيادة.');
    }
    await this.consume(row.id);
    const account = await this.openNumber(phone, row);
    const session = await this.auth.sessionForUser(account.userId);
    const device = await this.trustDevice(account.id, 'CLINIC', userAgent);
    return { opened: true, via: 'CLINIC' as const, phone, deviceToken: device.token, ...session };
  }

  /**
   * Opening the number for the first time: the file is created if it does not exist, the clinic's confirmation is
   * recorded, and every identity linked before this moment is dropped — a link made while the number was unproven was
   * made by whoever had the number, and the person at the desk is the one who proved it.
   */
  private async openNumber(phone: string, row: { organizationId: string | null; branchId: string | null; issuedByUserId: string | null }) {
    const existing = await this.prisma.patientAccount.findUnique({
      where: { phone },
      select: { id: true, userId: true, verifiedAt: true },
    });
    if (existing) {
      if (!existing.verifiedAt) {
        await this.prisma.$transaction([
          this.prisma.patientIdentity.deleteMany({ where: { accountId: existing.id } }),
          this.prisma.patientAccount.update({
            where: { id: existing.id },
            data: { verifiedAt: new Date(), verifiedByUserId: row.issuedByUserId, verifiedBranchId: row.branchId },
          }),
        ]);
      }
      return existing;
    }
    const name = await this.nameOnTheBooking(phone);
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { phone, displayName: name, status: 'ACTIVE' }, select: { id: true } });
      return tx.patientAccount.create({
        data: {
          userId: user.id,
          phone,
          fullName: name,
          consentVersion: PATIENT_FILE_CONSENT_VERSION,
          consentTextAr: PATIENT_FILE_CONSENT_AR,
          consentedAt: new Date(),
          verifiedAt: new Date(),
          verifiedByUserId: row.issuedByUserId,
          verifiedBranchId: row.branchId,
        },
        select: { id: true, userId: true, verifiedAt: true },
      });
    });
    return created;
  }

  /** The name the clinic typed on the booking, which is the one it will recognise at the desk. */
  private async nameOnTheBooking(phone: string): Promise<string> {
    const booking = await this.prisma.booking.findFirst({
      where: { patientPhoneSnapshot: phone },
      orderBy: { createdAt: 'desc' },
      select: { patientNameSnapshot: true },
    });
    return booking?.patientNameSnapshot?.trim() || 'مريض';
  }

  // ---------- the file's own page: devices and linked identities ----------

  /** The devices the patient is signed in on, newest first, with the one they are using marked. */
  async devices(userId: string, currentToken: string | null) {
    await this.requireEnabled();
    const account = await this.account(userId);
    const rows = await this.prisma.patientDevice.findMany({
      where: { accountId: account.id, revokedAt: null },
      orderBy: [{ lastSeenAt: 'desc' }],
      select: { id: true, labelAr: true, verifiedVia: true, createdAt: true, lastSeenAt: true, tokenHash: true },
    });
    const current = currentToken ? sha256(currentToken) : null;
    return {
      count: rows.length,
      devices: rows.map(({ tokenHash, ...d }) => ({ ...d, current: current !== null && tokenHash === current })),
    };
  }

  /** Signing a device out: it asks for verification again the next time it is used. */
  async revokeDevice(userId: string, deviceId: string) {
    await this.requireEnabled();
    const account = await this.account(userId);
    const device = await this.prisma.patientDevice.findFirst({
      where: { id: deviceId, accountId: account.id },
      select: { id: true, revokedAt: true },
    });
    if (!device) throw new NotFoundException('الجهاز ده مش موجود في قايمة أجهزتك.');
    if (!device.revokedAt) {
      await this.prisma.patientDevice.update({ where: { id: device.id }, data: { revokedAt: new Date() } });
    }
    return { id: device.id, revoked: true };
  }

  /** The Google account and the emails linked to the file, as the patient sees them. */
  async identities(userId: string) {
    await this.requireEnabled();
    const account = await this.account(userId);
    const rows = await this.prisma.patientIdentity.findMany({
      where: { accountId: account.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true, kind: true, email: true, createdAt: true, lastUsedAt: true },
    });
    return { count: rows.length, identities: rows };
  }

  /**
   * Linking a Google account from inside the file. Refused while the number is unconfirmed: a link made before the clinic
   * proved the number would be dropped the moment it does, so asking the patient to make it twice would be worse than
   * saying plainly that the clinic comes first.
   */
  async linkGoogle(userId: string, credential: string) {
    await this.requireEnabled();
    const account = await this.verifiedAccount(userId);
    const identity = await this.googleIdentity(credential);
    if (!identity) throw new BadRequestException('مش قادرين نتأكد من حساب جوجل ده. جرب تاني.');
    const taken = await this.prisma.patientIdentity.findUnique({
      where: { kind_value: { kind: 'GOOGLE', value: identity.subject } },
      select: { accountId: true },
    });
    if (taken && taken.accountId !== account.id) throw new ConflictException('حساب جوجل ده مربوط بملف تاني.');
    await this.prisma.patientIdentity.upsert({
      where: { kind_value: { kind: 'GOOGLE', value: identity.subject } },
      create: { accountId: account.id, kind: 'GOOGLE', value: identity.subject, email: identity.email },
      update: { email: identity.email },
    });
    return { linked: true, kind: 'GOOGLE', email: identity.email };
  }

  /** Linking an email from inside the file: a code goes to that address, and the address is linked when it comes back. */
  async linkEmailStart(userId: string, emailInput: string) {
    await this.requireEnabled();
    const account = await this.verifiedAccount(userId);
    const email = this.email(emailInput);
    if (!this.mailer.enabled) throw new BadRequestException('إرسال الإيميل مش متظبط على السيرفر دلوقتي.');
    const taken = await this.prisma.patientIdentity.findUnique({ where: { kind_value: { kind: 'EMAIL', value: email } } });
    if (taken && taken.accountId !== account.id) throw new ConflictException('الإيميل ده مربوط بملف تاني.');
    const code = this.sixDigits();
    await this.prisma.patientCode.create({
      data: {
        kind: 'EMAIL',
        phone: account.phone,
        accountId: account.id,
        email,
        codeHash: sha256(code),
        expiresAt: new Date(Date.now() + EMAIL_CODE_TTL_MINUTES * 60_000),
      },
    });
    await this.mailer.sendCode(email, code, 'تأكيد إيميلك عند ميعاد');
    return { sent: true, email };
  }

  async linkEmailConfirm(userId: string, emailInput: string, codeInput: string) {
    await this.requireEnabled();
    const account = await this.verifiedAccount(userId);
    const email = this.email(emailInput);
    const row = await this.liveCode(account.phone, 'EMAIL', email);
    if (!row || !this.codeMatches(row.codeHash, (codeInput ?? '').trim())) {
      if (row) await this.bumpAttempts(row.id);
      throw new UnauthorizedException('الكود مش صح أو انتهت مدته. اطلب كود جديد.');
    }
    await this.consume(row.id);
    await this.prisma.patientIdentity.upsert({
      where: { kind_value: { kind: 'EMAIL', value: email } },
      create: { accountId: account.id, kind: 'EMAIL', value: email, email },
      update: {},
    });
    return { linked: true, kind: 'EMAIL', email };
  }

  async unlinkIdentity(userId: string, identityId: string) {
    await this.requireEnabled();
    const account = await this.account(userId);
    const row = await this.prisma.patientIdentity.findFirst({ where: { id: identityId, accountId: account.id }, select: { id: true } });
    if (!row) throw new NotFoundException('مفيش حاجة مربوطة بالاسم ده.');
    await this.prisma.patientIdentity.delete({ where: { id: row.id } });
    return { id: row.id, unlinked: true };
  }

  // ---------- the clinic's side: issuing the code ----------

  /**
   * Reception issues the code for the booking in front of it. The number comes off the booking, never off something typed
   * from memory, and issuing it also confirms the number: the person at the desk is the proof.
   */
  async issueClinicCode(input: { organizationId: string; branchId: string; bookingId: string; actorUserId: string }) {
    await this.requireEnabled();
    const booking = await this.prisma.booking.findFirst({
      where: { id: input.bookingId, branchId: input.branchId },
      select: { id: true, patientPhoneSnapshot: true, patientNameSnapshot: true, status: true },
    });
    if (!booking) throw new NotFoundException('الحجز ده مش في الفرع ده.');
    if (['CANCELLED', 'EXPIRED', 'REJECTED'].includes(booking.status)) {
      throw new BadRequestException('الحجز ده ملغي، مفيش كود يتعمل عليه.');
    }
    const phone = booking.patientPhoneSnapshot;
    const code = this.sixDigits();
    // One live code per booking: a second press replaces the first, so the screen never shows two answers.
    await this.prisma.patientCode.updateMany({
      where: { bookingId: booking.id, kind: 'CLINIC', consumedAt: null },
      data: { consumedAt: new Date() },
    });
    const row = await this.prisma.patientCode.create({
      data: {
        kind: 'CLINIC',
        phone,
        codeHash: sha256(code),
        organizationId: input.organizationId,
        branchId: input.branchId,
        bookingId: booking.id,
        issuedByUserId: input.actorUserId,
        expiresAt: new Date(Date.now() + CODE_TTL_MINUTES * 60_000),
      },
      select: { id: true, expiresAt: true },
    });
    // The number is confirmed the moment the desk says this is the person: that is what the code is proof of.
    await this.prisma.patientAccount.updateMany({
      where: { phone, verifiedAt: null },
      data: { verifiedAt: new Date(), verifiedByUserId: input.actorUserId, verifiedBranchId: input.branchId },
    });
    return {
      code,
      expiresAt: row.expiresAt,
      // What the QR carries: the number and the code, so the patient scans instead of typing. Nothing else.
      qrPayload: `miaad-patient://open?phone=${encodeURIComponent(phone)}&code=${code}`,
      patientName: booking.patientNameSnapshot,
      phone,
    };
  }

  // ---------- helpers ----------

  private phone(input: string): string {
    try {
      return normalizePhone((input ?? '').trim());
    } catch {
      throw new BadRequestException('اكتب رقم موبايل صحيح، مثال 01012345678.');
    }
  }

  /**
   * One address, checked without a backtracking pattern: a clever regex over a stranger's input is a way to spend the
   * server's time. The shape is checked by walking the string once.
   */
  private email(input: string): string {
    const email = (input ?? '').trim().toLowerCase();
    const at = email.indexOf('@');
    const dot = at >= 0 ? email.indexOf('.', at + 1) : -1;
    const shaped =
      email.length <= 254 && at > 0 && at === email.lastIndexOf('@') && dot > at + 1 && dot < email.length - 1 && !/\s/.test(email);
    if (!shaped) throw new BadRequestException('اكتب إيميل صحيح.');
    return email;
  }

  private sixDigits(): string {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  private codeMatches(hash: string, code: string): boolean {
    if (!/^\d{6}$/.test(code)) return false;
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(sha256(code), 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  private async liveCode(phone: string, kind: 'EMAIL' | 'CLINIC', email?: string) {
    return this.prisma.patientCode.findFirst({
      where: {
        phone,
        kind,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: MAX_ATTEMPTS },
        ...(email ? { email } : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true, accountId: true, organizationId: true, branchId: true, issuedByUserId: true },
    });
  }

  private async bumpAttempts(id: string) {
    await this.prisma.patientCode.update({ where: { id }, data: { attempts: { increment: 1 } } });
  }

  private async consume(id: string) {
    await this.prisma.patientCode.update({ where: { id }, data: { consumedAt: new Date() } });
  }

  private async deviceByToken(token: string) {
    const row = await this.prisma.patientDevice.findUnique({
      where: { tokenHash: sha256(token) },
      select: {
        id: true,
        revokedAt: true,
        account: { select: { id: true, userId: true, phone: true } },
      },
    });
    if (!row || row.revokedAt) return null;
    return row;
  }

  /** A new trusted device. The token is the only copy: it goes into the patient's browser and its hash into the row. */
  private async trustDevice(accountId: string, via: 'GOOGLE' | 'EMAIL' | 'CLINIC', userAgent: string | null) {
    const token = randomBytes(32).toString('base64url');
    await this.prisma.patientDevice.create({
      data: {
        accountId,
        tokenHash: sha256(token),
        labelAr: deviceLabel(userAgent),
        userAgent: userAgent?.slice(0, 300) ?? null,
        verifiedVia: via,
        expiresAt: new Date(Date.now() + DEVICE_DAYS * 24 * 60 * 60 * 1000),
      },
    });
    return { token };
  }

  private async account(userId: string) {
    const account = await this.prisma.patientAccount.findUnique({
      where: { userId },
      select: { id: true, phone: true, verifiedAt: true },
    });
    if (!account) throw new NotFoundException('مفيش ملف بالحساب ده.');
    return account;
  }

  private async verifiedAccount(userId: string) {
    const account = await this.account(userId);
    if (!account.verifiedAt) throw new BadRequestException('لازم العيادة تأكد رقمك الأول قبل ما تربط إيميل أو جوجل.');
    return account;
  }

  private async googleIdentity(credential: string) {
    const identity = await this.google.verify(credential ?? '');
    if (!identity) return null;
    return identity;
  }
}

/** «كروم على أندرويد»: the patient has to be able to recognise the device in their own list. */
export function deviceLabel(userAgent: string | null): string {
  const ua = userAgent ?? '';
  const browser = /Edg\//.test(ua)
    ? 'إيدج'
    : /OPR\//.test(ua)
      ? 'أوبرا'
      : /Chrome\//.test(ua) && !/Chromium/.test(ua)
        ? 'كروم'
        : /Firefox\//.test(ua)
          ? 'فايرفوكس'
          : /Safari\//.test(ua)
            ? 'سفاري'
            : 'متصفح';
  const os = /iPhone|iPad|iPod/.test(ua)
    ? 'آيفون'
    : /Android/.test(ua)
      ? 'أندرويد'
      : /Windows/.test(ua)
        ? 'ويندوز'
        : /Macintosh/.test(ua)
          ? 'ماك'
          : /Linux/.test(ua)
            ? 'لينكس'
            : 'جهاز';
  return `${browser} على ${os}`;
}

/** The notice a patient agrees to when the clinic opens their number. Kept with the account, version and text. */
export const PATIENT_FILE_CONSENT_VERSION = 'patient-file-2027-01-02';
export const PATIENT_FILE_CONSENT_AR =
  'بفتح ملفي عند «ميعاد» بوافق إن كل زيارة اتعملت برقم موبايلي تظهر في ملف واحد عندي، وسجل الزيارات ده أنا بس اللي بشوفه كامل. العيادة بتأكد الرقم وأنا قدامها، والملف ما بيتفتحش قبل كده. كل عيادة بتشوف زياراتها هي بس، ومحدش في عيادة بيشوف ملاحظات عيادة تانية. وملفي الطبي بتاعي: بشوفه وأعدّله وأمسحه في أي وقت، وبيشوفه الدكتور اللي ليه زيارة مؤكدة معايا، وبيتقفل بعد ٣٠ يوم من الزيارة. وأنا أقدر أخرج أي جهاز من قايمة أجهزتي في أي وقت، وأقدر أمسح حسابي.';
