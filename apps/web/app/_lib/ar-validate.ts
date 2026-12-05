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
  required: 'املأ الخانة دي.',
  name: 'اكتب اسمك (حرفين على الأقل).',
  phone: 'اكتب رقم موبايل صحيح، مثل 01012345678.',
  code: 'اكتب رمز التحقق (6 أرقام).',
  reference: 'اكتب رقم الحجز زي ما وصلك (10 حروف على الأقل).',
  token: 'اكتب رمز الحجز (32 حرف على الأقل).',
  email: 'اكتب بريد إلكتروني صحيح.',
  password: 'اكتب كلمة المرور.',
} as const;
