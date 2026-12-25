export type DoctorSummary = { id: string; fullName: string; specialties: string[]; hasVideo?: boolean };
/** One short video on a doctor's page: the id the player is built from and the picture it shows until play. */
export type DoctorVideo = { id: string; videoId: string; titleAr: string | null; posterUrl: string; watchUrl: string };
export type DoctorProfile = DoctorSummary & {
  publicBio: string | null;
  yearsExperience: number | null;
  credentials: { kind: 'CERTIFICATE' | 'LICENSE'; title: string; issuer: string; year: number }[];
  sections: { heading: string; body: string }[];
  photoPath: string | null;
  branches: { id: string; name: string; organizationName: string; villageName: string }[];
  videos?: DoctorVideo[];
};

export const doctorProfileHref = (id: string) => `/doctor/${encodeURIComponent(id)}`;
