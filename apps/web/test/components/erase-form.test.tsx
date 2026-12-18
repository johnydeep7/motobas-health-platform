import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import EraseForm from '../../app/delete-account/EraseForm';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

describe('the erase form', () => {
  it('shows an example in the same shape as a real booking number, so a patient who copies it is not refused', () => {
    render(<EraseForm />);
    // Real numbers are MTB- followed by ten characters; the example used to say MB-, which no booking ever carries.
    expect(screen.getByLabelText('رقم الحجز').getAttribute('placeholder')).toMatch(/MTB-[A-Z0-9]{10}$/);
  });
});
