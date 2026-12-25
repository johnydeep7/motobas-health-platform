import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeaturesService } from '../growth/features.service';
import { invalidatePublicCache } from '../common/public-cache';
import { MAX_DOCTOR_VIDEOS, youtubePosterUrl, youtubeVideoId, youtubeWatchUrl } from './doctor-videos';
import type { AddDoctorVideoDto, UpdateDoctorVideoDto } from './doctor-videos.dto';

/**
 * Who is changing a video. The admin reaches every doctor's page; a doctor reaches only his own, which is the whole
 * permission rule and the reason the two surfaces share this one service instead of writing the rows twice.
 */
export type DoctorVideoActor = { kind: 'ADMIN'; adminId: string } | { kind: 'DOCTOR'; userId: string };

/** What an editor screen gets: the video as stored, plus the two links it needs to show a preview and a way out. */
const editorRow = (row: { id: string; videoId: string; titleAr: string | null; position: number; isVisible: boolean }) => ({
  id: row.id,
  videoId: row.videoId,
  titleAr: row.titleAr,
  position: row.position,
  isVisible: row.isVisible,
  posterUrl: youtubePosterUrl(row.videoId),
  watchUrl: youtubeWatchUrl(row.videoId),
});

const DUPLICATE = 'الفيديو ده متسجل للطبيب خلاص.';
const NOT_A_VIDEO = 'اللينك مش فيديو يوتيوب. انسخ لينك الفيديو نفسه من يوتيوب (youtube.com/watch?v=... أو youtu.be/...).';
const FULL = `أقصى عدد فيديوهات للطبيب ${MAX_DOCTOR_VIDEOS}. امسح واحد قبل ما تضيف جديد.`;

@Injectable()
export class DoctorVideosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  /**
   * The doctor a request is about, and whether the caller may touch him. The admin names the doctor; a doctor is
   * whoever is signed in and reaches only his own row. A doctor with no profile gets the same answer the rest of his
   * screens give, so nothing here can be used to probe another doctor's page.
   */
  private async resolveTarget(actor: DoctorVideoActor, doctorId?: string) {
    if (actor.kind === 'DOCTOR') {
      const own = await this.prisma.doctorProfile.findUnique({ where: { userId: actor.userId }, select: { id: true, fullName: true } });
      if (!own) throw new NotFoundException('مفيش ملف طبيب مربوط بالحساب ده.');
      return own;
    }
    if (!doctorId) throw new BadRequestException('الطبيب مطلوب.');
    const doctor = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId }, select: { id: true, fullName: true } });
    if (!doctor) throw new NotFoundException('الطبيب غير موجود.');
    return doctor;
  }

  private audit(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    actor: DoctorVideoActor,
    action: string,
    entityId: string,
    metadata?: Prisma.InputJsonObject,
  ) {
    // Two shapes, written out one at a time: the admin row carries the platform admin's id, the doctor row carries
    // his user id, and Prisma's create input does not accept a union of the two.
    if (actor.kind === 'ADMIN')
      return tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action,
          entityType: 'DoctorVideo',
          entityId,
          metadata: { platformAdminId: actor.adminId, ...metadata },
        },
      });
    return tx.auditLog.create({
      data: { actorUserId: actor.userId, action, entityType: 'DoctorVideo', entityId, metadata: { ...metadata } },
    });
  }

  /**
   * The editor's list: every video including the hidden ones, in order, with the switch state so the screen can say
   * plainly that nothing is public yet instead of letting a doctor wonder why his page looks empty.
   */
  async list(actor: DoctorVideoActor, doctorId?: string) {
    const doctor = await this.resolveTarget(actor, doctorId);
    const [enabled, rows] = await Promise.all([
      this.features.isOn('DOCTOR_VIDEOS'),
      this.prisma.doctorVideo.findMany({
        where: { doctorId: doctor.id },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, videoId: true, titleAr: true, position: true, isVisible: true },
      }),
    ]);
    return { doctorId: doctor.id, enabled, max: MAX_DOCTOR_VIDEOS, items: rows.map(editorRow) };
  }

  async add(actor: DoctorVideoActor, dto: AddDoctorVideoDto, doctorId?: string) {
    const doctor = await this.resolveTarget(actor, doctorId);
    const videoId = youtubeVideoId(dto.url);
    if (!videoId) throw new BadRequestException(NOT_A_VIDEO);
    const result = await this.prisma.$transaction(async (tx) => {
      const count = await tx.doctorVideo.count({ where: { doctorId: doctor.id } });
      if (count >= MAX_DOCTOR_VIDEOS) throw new BadRequestException(FULL);
      const duplicate = await tx.doctorVideo.findFirst({ where: { doctorId: doctor.id, videoId }, select: { id: true } });
      if (duplicate) throw new BadRequestException(DUPLICATE);
      const last = await tx.doctorVideo.findFirst({
        where: { doctorId: doctor.id },
        orderBy: { position: 'desc' },
        select: { position: true },
      });
      const row = await tx.doctorVideo.create({
        data: {
          doctorId: doctor.id,
          provider: 'YOUTUBE',
          videoId,
          titleAr: dto.titleAr?.trim() || null,
          position: (last?.position ?? -1) + 1,
        },
        select: { id: true, videoId: true, titleAr: true, position: true, isVisible: true },
      });
      await this.audit(tx, actor, 'DOCTOR_VIDEO_ADDED', row.id, { doctorId: doctor.id, videoId });
      return { doctorId: doctor.id, item: editorRow(row) };
    });
    // A doctor's page is a public read; the cached copy of it is wrong the moment this row changes.
    invalidatePublicCache();
    return result;
  }

  async update(actor: DoctorVideoActor, videoIdRow: string, dto: UpdateDoctorVideoDto, doctorId?: string) {
    const doctor = await this.resolveTarget(actor, doctorId);
    const existing = await this.prisma.doctorVideo.findFirst({
      where: { id: videoIdRow, doctorId: doctor.id },
      select: { id: true, titleAr: true, isVisible: true },
    });
    if (!existing) throw new NotFoundException('الفيديو غير موجود على صفحة الطبيب دي.');
    const data: { titleAr?: string | null; isVisible?: boolean } = {};
    if (dto.titleAr !== undefined) data.titleAr = dto.titleAr.trim() || null;
    if (dto.isVisible !== undefined) data.isVisible = dto.isVisible;
    if (!Object.keys(data).length) throw new BadRequestException('مفيش حاجة اتغيرت.');
    const result = await this.prisma.$transaction(async (tx) => {
      const row = await tx.doctorVideo.update({
        where: { id: existing.id },
        data,
        select: { id: true, videoId: true, titleAr: true, position: true, isVisible: true },
      });
      await this.audit(tx, actor, 'DOCTOR_VIDEO_UPDATED', row.id, {
        doctorId: doctor.id,
        changes: data,
        from: { titleAr: existing.titleAr, isVisible: existing.isVisible },
      });
      return { doctorId: doctor.id, item: editorRow(row) };
    });
    invalidatePublicCache();
    return result;
  }

  async remove(actor: DoctorVideoActor, videoIdRow: string, doctorId?: string) {
    const doctor = await this.resolveTarget(actor, doctorId);
    const existing = await this.prisma.doctorVideo.findFirst({
      where: { id: videoIdRow, doctorId: doctor.id },
      select: { id: true, videoId: true, titleAr: true, position: true },
    });
    if (!existing) throw new NotFoundException('الفيديو غير موجود على صفحة الطبيب دي.');
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.doctorVideo.delete({ where: { id: existing.id } });
      // The rows after it move up, so the order stays 0..n-1 with no gap a later insert could land in.
      const rest = await tx.doctorVideo.findMany({
        where: { doctorId: doctor.id },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true },
      });
      for (const [index, row] of rest.entries()) await tx.doctorVideo.update({ where: { id: row.id }, data: { position: index } });
      await this.audit(tx, actor, 'DOCTOR_VIDEO_REMOVED', existing.id, {
        doctorId: doctor.id,
        videoId: existing.videoId,
        titleAr: existing.titleAr,
      });
      return { doctorId: doctor.id, removed: existing.id };
    });
    invalidatePublicCache();
    return result;
  }

  /**
   * The order the editor shows, saved as one list. Every id must belong to this doctor and every video must appear,
   * so a screen that lost a row cannot quietly drop it off the page.
   */
  async reorder(actor: DoctorVideoActor, ids: string[], doctorId?: string) {
    const doctor = await this.resolveTarget(actor, doctorId);
    const rows = await this.prisma.doctorVideo.findMany({ where: { doctorId: doctor.id }, select: { id: true } });
    const own = new Set(rows.map((row) => row.id));
    const wanted = [...new Set(ids)];
    if (wanted.length !== rows.length || wanted.some((id) => !own.has(id))) {
      throw new BadRequestException('الترتيب مش مطابق لفيديوهات الطبيب. حدّث الصفحة وجرب تاني.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      for (const [index, id] of wanted.entries()) await tx.doctorVideo.update({ where: { id }, data: { position: index } });
      await this.audit(tx, actor, 'DOCTOR_VIDEO_REORDERED', doctor.id, { doctorId: doctor.id, order: wanted });
      return { doctorId: doctor.id, order: wanted };
    });
    invalidatePublicCache();
    return result;
  }
}
