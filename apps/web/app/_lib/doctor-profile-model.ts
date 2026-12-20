export type DoctorSummary = { id: string; fullName: string; specialties: string[] };
export type DoctorProfile = DoctorSummary & {
  publicBio: string | null;
  yearsExperience: number | null;
  credentials: { kind: 'CERTIFICATE' | 'LICENSE'; title: string; issuer: string; year: number }[];
  sections: { heading: string; body: string }[];
  photoPath: string | null;
  branches: { id: string; name: string; organizationName: string; villageName: string }[];
};

export const doctorProfileHref = (id: string) => `/doctor/${encodeURIComponent(id)}`;
