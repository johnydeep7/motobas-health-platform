import { doctorProfileHref, type DoctorSummary } from '../_lib/doctor-profile-model';
import { doctorName } from '../_lib/names';

export default function DoctorProfileLinks({ doctors, label = 'الأطباء' }: { doctors: DoctorSummary[]; label?: string }) {
  if (!doctors.length) return null;
  return (
    <section className="result-card stack-card" aria-label={label}>
      <h2>{label}</h2>
      <div className="result-actions">
        {doctors.map((doctor) => (
          <a key={doctor.id} className="btn btn-ghost" href={doctorProfileHref(doctor.id)}>
            د. {doctorName(doctor.fullName)}
            {doctor.specialties.length > 0 ? ` · ${doctor.specialties.join('، ')}` : ''}
            {doctor.hasVideo ? <span className="result-type">فيه فيديو</span> : null}
          </a>
        ))}
      </div>
    </section>
  );
}
