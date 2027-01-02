import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { doctorSummary, publicDoctorSummary, publicDoctorWhere, visibleRows } from './doctor-profile-public';
import { publicVideo } from './doctor-videos';
import { FeaturesService } from '../growth/features.service';

const publicBranch = {
  isActive: true,
  organization: { verificationStatus: VerificationStatus.VERIFIED },
} satisfies Prisma.BranchWhereInput;
const branchSummary = {
  id: true,
  name: true,
  organization: { select: { name: true } },
  village: { select: { nameAr: true } },
} satisfies Prisma.BranchSelect;
const publicService = { isActive: true, medicalService: { isActive: true } } satisfies Prisma.BranchServiceWhereInput;

const affiliations = (branch: Prisma.BranchWhereInput): Prisma.DoctorProfileWhereInput => ({
  OR: [{ organizationLinks: { some: { isActive: true, branch } } }, { services: { some: { ...publicService, branch } } }],
});

@Injectable()
export class PublicDoctorProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly features: FeaturesService,
  ) {}

  async search(query: string | undefined, villageId: string | undefined) {
    const q = (typeof query === 'string' ? query : '')
      .trim()
      .slice(0, 160)
      .replace(/^(?:د\.?|دكتور|دكتورة)\s+/, '');
    if (q.length < 2) return { items: [] };
    const words = q.split(/\s+/).slice(0, 8);
    const [videosOn, rows] = await Promise.all([
      this.features.isOn('DOCTOR_VIDEOS'),
      this.prisma.doctorProfile.findMany({
        take: 16,
        orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
        where: {
          ...publicDoctorWhere,
          ...(villageId ? affiliations({ ...publicBranch, villageId }) : {}),
          AND: words.map((word) => ({
            OR: [
              { fullName: { contains: word, mode: 'insensitive' } },
              { specialties: { some: { specialty: { isActive: true, nameAr: { contains: word, mode: 'insensitive' } } } } },
            ],
          })),
        },
        select: publicDoctorSummary,
      }),
    ]);
    return { items: rows.map((row) => doctorSummary(row, videosOn)) };
  }

  /**
   * Every doctor who has a public page, for the sitemap: the ids and nothing else.
   *
   * The profile table carries no `updatedAt`, so the sitemap cannot offer a last-modified date for these pages. An
   * honest absence beats an invented date: a wrong lastmod is noise Google learns to ignore.
   */
  async pages() {
    const rows = await this.prisma.doctorProfile.findMany({
      where: publicDoctorWhere,
      orderBy: [{ id: 'asc' }],
      select: { id: true },
    });
    return { count: rows.length, items: rows.map((row) => ({ id: row.id })) };
  }

  async detail(id: string) {
    const videosOn = await this.features.isOn('DOCTOR_VIDEOS');
    const row = await this.prisma.doctorProfile.findFirst({
      where: { id, ...publicDoctorWhere },
      select: {
        ...publicDoctorSummary,
        publicBio: true,
        yearsExperience: true,
        publicCredentials: true,
        publicSections: true,
        publicPhoto: { select: { updatedAt: true } },
        videos: {
          where: { isVisible: true },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, videoId: true, titleAr: true, position: true, isVisible: true },
        },
        organizationLinks: { where: { isActive: true, branch: publicBranch }, select: { branch: { select: branchSummary } }, take: 20 },
        services: {
          where: { ...publicService, branch: publicBranch },
          distinct: ['branchId'],
          select: { branch: { select: branchSummary } },
          take: 20,
        },
      },
    });
    if (!row) throw new NotFoundException('صفحة الطبيب غير متاحة.');
    const branches = [...new Map([...row.organizationLinks, ...row.services].map(({ branch }) => [branch.id, branch])).values()]
      .map((branch) => ({
        id: branch.id,
        name: branch.name,
        organizationName: branch.organization.name,
        villageName: branch.village.nameAr,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ar'));
    return {
      ...doctorSummary(row, videosOn),
      publicBio: row.publicBio,
      yearsExperience: row.yearsExperience,
      credentials: visibleRows<{ kind: 'CERTIFICATE' | 'LICENSE'; title: string; issuer: string; year: number }>(row.publicCredentials),
      sections: visibleRows<{ heading: string; body: string }>(row.publicSections),
      photoPath: row.publicPhoto ? `/api/v1/directory/doctors/${id}/portrait?v=${row.publicPhoto.updatedAt.getTime()}` : null,
      // The switch decides: while it is off the page is exactly what it was before the feature, and the rows stay
      // saved for the day he opens it.
      videos: videosOn ? row.videos.map(publicVideo) : [],
      branches,
    };
  }

  async portrait(id: string) {
    const photo = await this.prisma.doctorProfilePhoto.findFirst({
      where: { doctorId: id, doctor: publicDoctorWhere },
      select: { mimeType: true, imageData: true },
    });
    if (!photo) throw new NotFoundException('لا توجد صورة للطبيب.');
    return photo;
  }

  async atOrganization(organizationId: string) {
    // «فيديو قصير على صفحة الطبيب» is sold in «ميعادك ميعاد», and here the clinic is known, so the package decides.
    const videosOn = await this.features.featureOpenForClinic(organizationId, 'DOCTOR_VIDEOS');
    const rows = await this.prisma.doctorProfile.findMany({
      where: { ...publicDoctorWhere, ...affiliations({ ...publicBranch, organizationId }) },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 40,
      select: publicDoctorSummary,
    });
    return rows.map((row) => doctorSummary(row, videosOn));
  }
}
