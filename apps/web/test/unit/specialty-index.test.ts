import { describe, expect, it } from 'vitest';
import { indexBlocks, OTHER_BLOCK_TITLE, type SpecialtyItem } from '../../app/_lib/specialty-index';

const item = (key: string, nameAr: string, count: number): SpecialtyItem => ({ key, nameAr, count });

describe('the blocks of the speciality index', () => {
  it('keeps the group order fixed and puts the busiest first inside a group', () => {
    const blocks = indexBlocks([
      item('ortho', 'عظام', 3),
      item('dental', 'أسنان', 23),
      item('children', 'أطفال', 7),
      item('family', 'طب الأسرة', 22),
    ]);
    expect(blocks.map((b) => b.title)).toEqual(['أسنان وعظام وجراحة', 'باطنة وأطفال']);
    expect(blocks[0].items.map((i) => i.key)).toEqual(['dental', 'ortho']);
    expect(blocks[1].items.map((i) => i.key)).toEqual(['family', 'children']);
  });

  it('files the kinds of place under their own heading, after the specialities', () => {
    const blocks = indexBlocks([item('dental', 'أسنان', 23), item('labs', 'معامل التحاليل', 12), item('pharmacy', 'صيدليات', 10)]);
    expect(blocks.at(-1)?.title).toBe('أنواع الأماكن');
    expect(blocks.at(-1)?.items.map((i) => i.key)).toEqual(['labs', 'pharmacy']);
  });

  it('drops a group with nothing under it rather than drawing an empty heading', () => {
    const blocks = indexBlocks([item('dental', 'أسنان', 23)]);
    expect(blocks.map((b) => b.title)).toEqual(['أسنان وعظام وجراحة']);
  });

  it('never drops a speciality the groups do not name, so a new one still gets a link', () => {
    const blocks = indexBlocks([item('dental', 'أسنان', 23), item('newthing', 'تخصص جديد', 4)]);
    const last = blocks.at(-1)!;
    expect(last.title).toBe(OTHER_BLOCK_TITLE);
    expect(last.items.map((i) => i.key)).toEqual(['newthing']);
  });

  it('names every speciality once, even when a key is listed twice in the groups', () => {
    const blocks = indexBlocks([item('ent', 'أنف وأذن وحنجرة', 2), item('speech', 'تخاطب', 1)]);
    const keys = blocks.flatMap((b) => b.items.map((i) => i.key));
    expect(keys).toEqual(['ent', 'speech']);
  });
});
