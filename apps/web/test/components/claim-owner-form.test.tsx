import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, waitFor } from '@testing-library/react';
import ClaimOwnerForm from '../../app/_components/ClaimOwnerForm';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const fill = (container: HTMLElement, name: string, phone: string) => {
  fireEvent.change(container.querySelector('input[autocomplete="name"]')!, { target: { value: name } });
  fireEvent.change(container.querySelector('input[autocomplete="tel"]')!, { target: { value: phone } });
};

describe('«أنا صاحب المكان»', () => {
  it('asks for a name and a phone number only, and says what happens next', () => {
    mockFetch(() => undefined);
    const { container } = render(<ClaimOwnerForm listingId="place-1" listingName="صيدلية النور" />);
    expect(container.textContent).toContain('مفيش حساب ولا كلمة مرور');
    fireEvent.click(container.querySelector('[data-claim-open]')!);
    // A name and a phone number: no password field anywhere.
    expect(container.querySelectorAll('input')).toHaveLength(2);
    expect(container.querySelector('input[type="password"]')).toBeNull();
  });

  it('sends the request to the place it is about, and shows the answer', async () => {
    const net = mockFetch((url) =>
      url.includes('/claim') ? { body: { status: 'RECEIVED', messageAr: 'وصلنا طلبك. هنراجع المكان.' } } : undefined,
    );
    const { container } = render(<ClaimOwnerForm listingId="place-1" listingName="صيدلية النور" />);
    fireEvent.click(container.querySelector('[data-claim-open]')!);
    fill(container, 'أحمد', '01001234567');
    fireEvent.click(container.querySelector('button[type="submit"]')!);

    await waitFor(() => expect(container.querySelector('[data-claim-done]')).not.toBeNull());
    expect(container.querySelector('[data-claim-done]')?.textContent).toContain('هنراجع المكان');
    expect(urls(net.calls)).toContain('http://api.test/api/v1/directory/listings/place-1/claim');
    // And it offers the account route for whoever wants to take the page over right away.
    expect(container.querySelector('[data-claim-done] a')?.getAttribute('href')).toBe('/register-clinic');
  });

  it("refuses to send without a name, and shows the server's own words when it refuses", async () => {
    mockFetch(() => undefined);
    const { container } = render(<ClaimOwnerForm listingId="place-1" listingName="صيدلية النور" />);
    fireEvent.click(container.querySelector('[data-claim-open]')!);
    fill(container, '', '01001234567');
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    expect(container.textContent).toContain('اكتب اسمك');

    mockFetch(() => ({ status: 400, body: { messageAr: 'اكتب رقم موبايل صحيح.' } }));
    fill(container, 'أحمد', '01001234567');
    fireEvent.click(container.querySelector('button[type="submit"]')!);
    await waitFor(() => expect(container.textContent).toContain('اكتب رقم موبايل صحيح'));
  });
});
