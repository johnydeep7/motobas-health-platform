import type { FormEvent } from 'react';

/**
 * Arabic messages for the browser's own constraint validation.
 * The fields keep their native required/pattern/minLength rules, but the bubble is Arabic instead of the browser language.
 */
export function arValidity(message: string) {
  return {
    onInvalid: (e: FormEvent<HTMLInputElement>) => e.currentTarget.setCustomValidity(message),
    onInput: (e: FormEvent<HTMLInputElement>) => e.currentTarget.setCustomValidity(''),
  };
}

export const arMsg = {
  required: 'املأ هذا الحقل.',
  name: 'اكتب اسمك (حرفان على الأقل).',
  phone: 'اكتب رقم موبايل صحيحًا، مثل 01012345678.',
  code: 'اكتب رمز التحقق (6 أرقام).',
  reference: 'اكتب رقم الحجز كما وصلك (10 أحرف على الأقل).',
  token: 'اكتب رمز الحجز (32 حرفًا على الأقل).',
  email: 'اكتب بريد إلكتروني صحيح.',
  password: 'اكتب كلمة المرور.',
  consent: 'وافق على الملخص لإكمال الحجز.',
} as const;
