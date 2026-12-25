// «فيديوهات الأطباء»: reading a pasted link into the id the player is built from.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DOCTOR_VIDEOS,
  publicVideo,
  youtubeEmbedUrl,
  youtubePosterUrl,
  youtubeVideoId,
} from '../dist/doctor-profiles/doctor-videos.js';

test('every shape YouTube hands out reads to the same eleven-character id', () => {
  const id = 'dQw4w9WgXcQ';
  for (const link of [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&t=42s`,
    `https://m.youtube.com/watch?feature=share&v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
    `https://www.youtube-nocookie.com/embed/${id}`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/v/${id}`,
    `youtube.com/watch?v=${id}`,
    id,
  ])
    assert.equal(youtubeVideoId(link), id, link);
});

test('anything that is not a YouTube video is refused rather than stored', () => {
  for (const value of [
    '',
    '   ',
    'hello',
    'https://vimeo.com/123456789',
    'https://www.youtube.com/watch?v=tooshort',
    'https://www.youtube.com/@somechannel',
    'https://evil.example/watch?v=dQw4w9WgXcQ',
    'javascript:alert(1)',
    `https://www.youtube.com/watch?v=${'a'.repeat(200)}`,
  ])
    assert.equal(youtubeVideoId(value), null, value);
});

test('the picture, the embed and the public shape are built from the id, never from what was pasted', () => {
  const id = 'dQw4w9WgXcQ';
  assert.equal(youtubePosterUrl(id), `https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  // No cookie is set until a patient presses play, and the player never leaves the doctor's page to open a playlist.
  assert.match(youtubeEmbedUrl(id), /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/);
  assert.match(youtubeEmbedUrl(id), /autoplay=1/);
  const row = { id: 'row', videoId: id, titleAr: 'كلمة', position: 0, isVisible: true };
  assert.deepEqual(publicVideo(row), {
    id: 'row',
    videoId: id,
    titleAr: 'كلمة',
    posterUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    watchUrl: `https://www.youtube.com/watch?v=${id}`,
  });
  assert.equal(MAX_DOCTOR_VIDEOS, 6);
});
