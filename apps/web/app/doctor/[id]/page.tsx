import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteHeader from '../../_components/SiteHeader';
import SiteFooter from '../../_components/SiteFooter';
import DoctorVideoPlayer from '../../_components/DoctorVideoPlayer';
import { getDoctorProfile } from '../../_lib/doctor-profile';
import { doctorProfileHref } from '../../_lib/doctor-profile-model';
import { arabicDigits } from '../../_lib/facility';
import { doctorName } from '../../_lib/names';
import { clip } from '../../_lib/seo';
import { absoluteUrl } from '../../_lib/site';
import { getSiteContact } from '../../_lib/site-contact';
import styles from './profile.module.css';

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const profile = await getDoctorProfile((await params).id);
  if (!profile) return { title: 'صفحة الطبيب غير متاحة', robots: { index: false, follow: true } };
  return {
    title: `د. ${doctorName(profile.fullName)}`,
    description: clip(profile.publicBio || profile.specialties.join('، ') || `صفحة د. ${doctorName(profile.fullName)} على ميعاد.`, 155),
    alternates: { canonical: absoluteUrl(doctorProfileHref(profile.id)) },
  };
}

export default async function DoctorPage({ params }: { params: Params }) {
  const profile = await getDoctorProfile((await params).id);
  if (!profile) notFound();
  const name = `د. ${doctorName(profile.fullName)}`;
  return (
    <>
      <main className="shell">
        <SiteHeader />
        <div className={styles.profile}>
          <header className={`result-card ${styles.hero}`}>
            {profile.photoPath && <img className={styles.portrait} src={profile.photoPath} alt={`صورة ${name}`} width={160} height={160} />}
            <div className={styles.identity}>
              <p className="eyebrow">طبيب موثّق</p>
              <h1 className="page-title">{name}</h1>
              {profile.specialties.length > 0 && <p className={styles.specialties}>{profile.specialties.join('، ')}</p>}
              {profile.yearsExperience !== null && <p className="note">سنوات الخبرة: {arabicDigits(profile.yearsExperience)}</p>}
              {profile.branches.length > 0 && (
                <a className="btn btn-accent" href="#doctor-places">
                  أماكن الكشف والحجز
                </a>
              )}
            </div>
          </header>
          {profile.publicBio && (
            <section className="result-card" aria-labelledby="doctor-bio">
              <h2 id="doctor-bio">نبذة عن الطبيب</h2>
              <p className={styles.prose}>{profile.publicBio}</p>
            </section>
          )}
          {profile.videos && profile.videos.length > 0 && (
            <section className="result-card" aria-labelledby="doctor-videos">
              <h2 id="doctor-videos">فيديوهات الطبيب</h2>
              <p className="note">فيديو قصير من الطبيب. التشغيل من هنا، ومش بيتحمّل أي حاجة من يوتيوب قبل ما تدوس تشغيل.</p>
              <div className={styles.videos}>
                {profile.videos.map((video) => (
                  <figure className={styles.video} key={video.id}>
                    <DoctorVideoPlayer
                      videoId={video.videoId}
                      title={video.titleAr || `فيديو د. ${doctorName(profile.fullName)}`}
                      posterUrl={video.posterUrl}
                    />
                    {video.titleAr && <figcaption className="note">{video.titleAr}</figcaption>}
                  </figure>
                ))}
              </div>
            </section>
          )}
          {profile.credentials.length > 0 && (
            <section className="result-card" aria-labelledby="doctor-credentials">
              <h2 id="doctor-credentials">الشهادات والتراخيص</h2>
              <ul className={styles.credentials}>
                {profile.credentials.map((c, i) => (
                  <li key={i}>
                    <span className="result-type">{c.kind === 'LICENSE' ? 'ترخيص' : 'شهادة'}</span>
                    <strong>{c.title}</strong>
                    <span className="note">
                      {c.issuer} · <bdi>{arabicDigits(c.year)}</bdi>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {profile.sections.map((section, i) => (
            <section className="result-card" key={i} aria-labelledby={`doctor-section-${i}`}>
              <h2 id={`doctor-section-${i}`}>{section.heading}</h2>
              <p className={styles.prose}>{section.body}</p>
            </section>
          ))}
          {profile.branches.length > 0 && (
            <section id="doctor-places" className="result-card" aria-labelledby="doctor-places-title">
              <h2 id="doctor-places-title">أماكن الكشف والحجز</h2>
              <ul className={styles.places}>
                {profile.branches.map((branch) => (
                  <li key={branch.id}>
                    <strong>{branch.organizationName === branch.name ? branch.name : `${branch.organizationName} · ${branch.name}`}</strong>
                    <span className="note">{branch.villageName}</span>
                    <a className="btn btn-ghost" href={`/clinic/${branch.id}#services`} aria-label={`عرض الخدمات في ${branch.name}`}>
                      عرض الخدمات
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
      <SiteFooter contact={await getSiteContact()} />
    </>
  );
}
