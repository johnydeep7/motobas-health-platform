import { describe, expect, it } from 'vitest';
import type { FormEvent } from 'react';
import { arMsg, arValidity } from '../../app/_lib/ar-validate';

const event = (input: HTMLInputElement) => ({ currentTarget: input }) as unknown as FormEvent<HTMLInputElement>;

describe('arValidity', () => {
  it('replaces the browser language bubble with the Arabic message', () => {
    const input = document.createElement('input');
    arValidity(arMsg.phone).onInvalid(event(input));
    expect(input.validationMessage).toBe(arMsg.phone);
  });

  it('clears the custom message as soon as the visitor types, so the field can become valid again', () => {
    const input = document.createElement('input');
    const rules = arValidity(arMsg.name);
    rules.onInvalid(event(input));
    rules.onInput(event(input));
    expect(input.validationMessage).toBe('');
  });
});

describe('arMsg', () => {
  it('has a message for every field on the public forms', () => {
    expect(Object.keys(arMsg).sort()).toEqual(['code', 'consent', 'email', 'name', 'password', 'phone', 'reference', 'required', 'token']);
  });

  it('writes every message in Arabic and never leaves one empty', () => {
    for (const message of Object.values(arMsg)) {
      expect(message.trim().length).toBeGreaterThan(0);
      expect(message).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
