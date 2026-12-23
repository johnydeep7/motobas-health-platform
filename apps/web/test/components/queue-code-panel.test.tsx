import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

// The QR library writes into a real canvas, which jsdom does not have. The panel's job is to hand the right
// element and the right address to the drawing call, so that is what this stands in for.
const toCanvas = vi.fn();
vi.mock('qrcode', () => ({ default: { toCanvas: (...args: unknown[]) => toCanvas(...args) } }));

import QueueCodePanel from '../../app/_components/QueueCodePanel';

const origin = window.location.origin;

describe('the door code and the waiting screen', () => {
  beforeEach(() => {
    toCanvas.mockReset();
    toCanvas.mockResolvedValue(undefined);
  });

  it('draws the code into a canvas, with the address the clinic is actually on', async () => {
    render(<QueueCodePanel branchId="b-1" />);

    const canvas = document.querySelector('canvas');
    expect(canvas).not.toBeNull();
    expect(canvas).toHaveAttribute('aria-label', expect.stringContaining(`${origin}/turn/b-1`));

    // The server renders the configured address and the client replaces it with the live one, so the last
    // draw is the one that matters.
    await waitFor(() => expect(toCanvas).toHaveBeenLastCalledWith(canvas, `${origin}/turn/b-1`, expect.objectContaining({ width: 440 })));
    expect(screen.getByText(`${origin}/turn/b-1`)).toBeInTheDocument();
  });

  it('links to the page paths, so nothing taken from the page becomes a full address', async () => {
    render(<QueueCodePanel branchId="b-2" />);

    expect(screen.getByRole('link', { name: 'افتح شاشة الانتظار' })).toHaveAttribute('href', '/queue/b-2');
    expect(screen.getByRole('link', { name: 'جرّب الكود زي المريض' })).toHaveAttribute('href', '/turn/b-2');
  });

  it('says so instead of showing a blank box when the drawing fails', async () => {
    toCanvas.mockRejectedValue(new Error('no canvas here'));
    render(<QueueCodePanel branchId="b-3" />);

    expect(await screen.findByText('مقدرناش نرسم الكود.')).toBeInTheDocument();
  });
});
