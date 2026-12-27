import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import LiveTurn from '../../app/_components/LiveTurn';

/**
 * «دورك دلوقتي» on the tracking page. The card reads the queue itself and draws nothing when the clinic does not run
 * one: an empty box would look like a queue with nobody in it.
 */
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('the patient’s own turn', () => {
  it('shows the place and how many are before it while waiting', async () => {
    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: true, state: 'WAITING', position: 4, ahead: 3, updatedAt: '' }));
    render(<LiveTurn reference="MTB-AAAAAAAAAA" token="t" />);

    expect(await screen.findByText('دورك رقم ٤')).toBeInTheDocument();
    expect(screen.getByText('فاضل ٣ قبلك في القايمة.')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/bookings/manage/queue'),
      expect.objectContaining({ method: 'POST', cache: 'no-store' }),
    );
  });

  it('says it is their turn when the clinic has called them in', async () => {
    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: true, state: 'NOW', position: 1, ahead: 0, updatedAt: '' }));
    render(<LiveTurn reference="MTB-BBBBBBBBBB" token="t" />);

    expect(await screen.findByText('دورك الآن — ادخل للعيادة.')).toBeInTheDocument();
  });

  it('closes the story after the visit, and for a patient who did not come', async () => {
    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: true, state: 'DONE', updatedAt: '' }));
    const { unmount } = render(<LiveTurn reference="MTB-CCCCCCCCCC" token="t" />);
    expect(await screen.findByText('زيارتك خلصت. شكرًا إنك استخدمت ميعاد.')).toBeInTheDocument();
    unmount();

    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: true, state: 'NO_SHOW', updatedAt: '' }));
    render(<LiveTurn reference="MTB-DDDDDDDDDD" token="t" />);
    expect(await screen.findByText('مسجل إنك ماحضرش. لو ده مش صحيح، كلم العيادة.')).toBeInTheDocument();
  });

  it('draws nothing at all for a clinic that does not run a queue', async () => {
    fetchMock.mockResolvedValue(json({ enabled: false, updatedAt: '' }));
    const { container } = render(<LiveTurn reference="MTB-EEEEEEEEEE" token="t" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('draws nothing for a booking that is not on today’s board', async () => {
    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: false, state: null, updatedAt: '' }));
    const { container } = render(<LiveTurn reference="MTB-FFFFFFFFFF" token="t" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the last good answer when a refresh fails, instead of showing an error', async () => {
    fetchMock.mockResolvedValueOnce(json({ enabled: true, onBoard: true, state: 'WAITING', position: 2, ahead: 1, updatedAt: '' }));
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) } as unknown as Response);
    render(<LiveTurn reference="MTB-GGGGGGGGGG" token="t" />);

    expect(await screen.findByText('دورك رقم ٢')).toBeInTheDocument();
    expect(screen.queryByText(/خطأ/)).toBeNull();
  });
});

describe('the patient’s turn, the quiet parts', () => {
  it('says nothing when the read itself fails, and keeps asking', async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    fetchMock.mockResolvedValue(json({ enabled: true, onBoard: true, state: 'WAITING', position: 3, ahead: 2, updatedAt: '' }));
    const { container } = render(<LiveTurn reference="MTB-HHHHHHHHHH" token="t" />);

    // Nothing drawn from a failed read: no error box, no invented place.
    expect(container).toBeEmptyDOMElement();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
