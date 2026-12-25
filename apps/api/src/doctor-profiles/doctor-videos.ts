/**
 * «فيديوهات الأطباء»: reading a pasted link into the one id the page can build a player from.
 *
 * The doctor or the owner pastes whatever YouTube gave him — a watch link with a playlist and a timestamp, a
 * shortened youtu.be link, a Shorts link, an embed link, a live link — and this turns it into the eleven-character id.
 * Anything that is not a YouTube video is refused rather than stored: a stored link the page cannot play is a broken
 * promise on a doctor's page, and the person who pasted it is the only one who can fix it.
 */

/** Enough for a short introduction plus a clip or two, and still a compact section on a phone. */
export const MAX_DOCTOR_VIDEOS = 6;

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

/** The path shapes YouTube uses for a single video: /watch?v=, /shorts/, /embed/, /live/, /v/. */
const PATH_FORMS = [/^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{11})(?:[/?#]|$)/];

/**
 * The id inside a pasted link, or null when the link is not a YouTube video.
 *
 * A bare eleven-character id is accepted too, because that is what the address bar shows on some phones and what
 * someone reading a link out loud would type.
 */
export function youtubeVideoId(raw: string): string | null {
  const value = (raw ?? '').trim();
  if (!value || value.length > 500) return null;
  if (VIDEO_ID.test(value)) return value;

  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  // youtu.be/<id>
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return VIDEO_ID.test(id) ? id : null;
  }
  // youtube.com/watch?v=<id>
  const queryId = url.searchParams.get('v');
  if (queryId && VIDEO_ID.test(queryId)) return queryId;
  // youtube.com/shorts/<id>, /embed/<id>, /live/<id>, /v/<id>
  for (const pattern of PATH_FORMS) {
    const match = pattern.exec(url.pathname);
    if (match) return match[1];
  }
  return null;
}

/** The page a patient would open on YouTube, kept for the «شوف على يوتيوب» link. */
export const youtubeWatchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

/**
 * The preview picture, taken from YouTube's own thumbnail host. 480×360 is the size that always exists for a public
 * video; the page crops it to 16:9, which cuts the letterbox bars off rather than stretching them.
 */
export const youtubePosterUrl = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

/** The embed the player loads, and only after a patient presses play. No cookie is set until then. */
export const youtubeEmbedUrl = (videoId: string) =>
  `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;

export type DoctorVideoRow = { id: string; videoId: string; titleAr: string | null; position: number; isVisible: boolean };

/** What a public page may say about one video: the id, the words, and where the picture is. Nothing about who added it. */
export function publicVideo(row: DoctorVideoRow) {
  return {
    id: row.id,
    videoId: row.videoId,
    titleAr: row.titleAr,
    posterUrl: youtubePosterUrl(row.videoId),
    watchUrl: youtubeWatchUrl(row.videoId),
  };
}
