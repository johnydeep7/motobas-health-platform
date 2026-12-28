// «واتساب مباشر»: the words a link carries, the number it opens, and the rules that keep a message matchable.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WHATSAPP_TEMPLATE_DEFAULTS,
  isEgyptianMobile,
  renderWhatsappMessage,
  resolveWhatsappNumber,
  whatsappInternational,
  whatsappLink,
  whatsappNumberProblem,
  whatsappTemplateProblem,
  whatsappTemplatesFrom,
} from '@motobas/contracts';

test('a message keeps its lines, and a line that lost its value is dropped', () => {
  const template = ['تأكيد حجز في {clinic}', 'رقم الحجز: {reference}', 'الخدمة: {service}', 'الميعاد: {when}'].join('\n');
  const text = renderWhatsappMessage(template, { clinic: 'عيادة النور', reference: 'MTB-1', service: '', when: 'الثلاثاء ٥:٣٠ م' });
  assert.equal(text, 'تأكيد حجز في عيادة النور\nرقم الحجز: MTB-1\nالميعاد: الثلاثاء ٥:٣٠ م');
  assert.ok(!text.includes('الخدمة'), 'a label with no value behind it is noise on a phone');
  assert.ok(text.includes('\n'), 'the message keeps its lines instead of collapsing into one');
});

test('a message with nothing missing is written exactly as the panel typed it', () => {
  const text = renderWhatsappMessage('السلام عليكم، {clinic}', { clinic: 'صيدلية النور' });
  assert.equal(text, 'السلام عليكم، صيدلية النور');
});

test('a confirmation without the booking number is refused, because the clinic cannot match it', () => {
  assert.match(whatsappTemplateProblem('bookingConfirm', 'تأكيد حجز في {clinic}') ?? '', /\{reference\}/);
  assert.match(whatsappTemplateProblem('deskConfirm', 'أهلاً {name}') ?? '', /\{reference\}/);
  assert.equal(whatsappTemplateProblem('bookingConfirm', 'تأكيد حجز {reference} في {clinic}'), null);
  // The patient's introduction has no booking to name yet, so it needs no number.
  assert.equal(whatsappTemplateProblem('clinicIntro', 'عايز أحجز في {clinic}'), null);
  assert.match(whatsappTemplateProblem('clinicIntro', '   ') ?? '', /فاضية/);
});

test('only a number the clinic named opens a button, and never a landline', () => {
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '01001234567' }), '201001234567');
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '+20 100 123 4567' }), '201001234567');
  // No guessing: an empty field is «no WhatsApp button», not «use the phone on the record». A branch whose published
  // number is a landline used to get a button that could not work.
  assert.equal(resolveWhatsappNumber({ whatsappNumber: null }), null);
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '' }), null);
  assert.equal(resolveWhatsappNumber({}), null);
  // A landline is refused in every form the clinic could type it: local, international, or with 00.
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '0472721221' }), null);
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '+20 47 271 9991' }), null);
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '0020472719991' }), null);
  // The branch's switch closes the door on a number that is otherwise fine.
  assert.equal(resolveWhatsappNumber({ whatsappNumber: '01001234567', whatsappEnabled: false }), null);
});

test('a landline is explained to the clinic in its own words, not saved as a dead button', () => {
  assert.match(whatsappNumberProblem('0472721221') ?? '', /أرضي/);
  assert.match(whatsappNumberProblem('+20 47 271 9991') ?? '', /أرضي/);
  assert.equal(whatsappNumberProblem('01001234567'), null);
  assert.equal(whatsappNumberProblem('+20 100 123 4567'), null);
  // A number outside Egypt is taken as given: nothing here can know its mobile ranges.
  assert.equal(whatsappNumberProblem('+44 7700 900123'), null);
  assert.match(whatsappNumberProblem('0100abc') ?? '', /أرقام/);
  assert.match(whatsappNumberProblem('1234567') ?? '', /قصير/);
});

test('the link is wa.me with digits only and the words already written', () => {
  const link = whatsappLink('0100 441 9520', 'تأكيد حجز MTB-1');
  assert.ok(link.startsWith('https://wa.me/201004419520?text='));
  assert.equal(decodeURIComponent(link.split('?text=')[1]), 'تأكيد حجز MTB-1');
  assert.equal(whatsappLink('+201004419520', '   '), 'https://wa.me/201004419520');
  assert.equal(whatsappInternational('00201001234567'), '201001234567');
  assert.equal(isEgyptianMobile('01001234567'), true);
  assert.equal(isEgyptianMobile('0472721221'), false);
});

test('a saved template wins for its own key only, and a blank one keeps the shipped sentence', () => {
  const templates = whatsappTemplatesFrom({ clinicIntro: 'أهلاً في {clinic}', bookingConfirm: '   ' });
  assert.equal(templates.clinicIntro, 'أهلاً في {clinic}');
  assert.equal(templates.bookingConfirm, WHATSAPP_TEMPLATE_DEFAULTS.bookingConfirm);
  assert.equal(templates.deskConfirm, WHATSAPP_TEMPLATE_DEFAULTS.deskConfirm);
  assert.deepEqual(whatsappTemplatesFrom(null), { ...WHATSAPP_TEMPLATE_DEFAULTS });
});
