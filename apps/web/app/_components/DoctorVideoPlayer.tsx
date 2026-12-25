'use client';

import { useState } from 'react';
import styles from './doctor-video-player.module.css';

/**
 * One video on a doctor's page. Until a patient presses play this is a picture and a button: no iframe, no YouTube
 * script, no cookie, and nothing downloaded from YouTube's player. The preview picture comes from YouTube's thumbnail
 * host at a fixed size, so the page stays as light as a photo.
 */
export default function DoctorVideoPlayer({
  videoId,
  title,
  posterUrl,
}: {
  videoId: string;
  title: string;
  posterUrl: string;
}) {
  const [playing, setPlaying] = useState(false);
  if (playing)
    return (
      <div className={styles.frame}>
        <iframe
          className={styles.player}
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    );
  return (
    <div className={styles.frame}>
      <button type="button" className={styles.poster} onClick={() => setPlaying(true)} aria-label={`تشغيل الفيديو: ${title}`}>
        <img src={posterUrl} alt="" width={480} height={360} loading="lazy" decoding="async" />
        <span className={styles.play} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </button>
    </div>
  );
}
