import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PhotoUploader from '../../app/_components/PhotoUploader';
import type { UploadedPhoto } from '../../app/_components/PhotoUploader';

// «صور المكان»: upload from the phone, see the thumbnails, pick the one the search card shows, delete one. The
// component talks to the platform through the `call` it is given, so a test answers it and reads exactly what it sent.
//
// The picture is really shrunk here, the way a phone does it: a stand-in for the decoded image and a canvas that hands
// back a JPEG, so the test sees the two copies the strip sends. jsdom draws nothing on its own.

const BITMAP = { width: 2400, height: 600, close: () => {} };

beforeEach(() => {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(async () => BITMAP),
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect: () => {},
    drawImage: () => {},
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,AAAA');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Reply = { ok: boolean; status: number; data: unknown };

const BASE = '/organizations/org1/branches/br1/photos';

const photo = (over: Partial<UploadedPhoto> = {}): UploadedPhoto => ({
  id: 'p1',
  url: '/public/photos/p1',
  thumbUrl: '/public/photos/p1?size=card',
  isCover: false,
  ...over,
});

function stub(opts: { photos?: UploadedPhoto[]; write?: (path: string, method: string, body: unknown) => Reply | undefined } = {}) {
  const photos = opts.photos ?? [photo(), photo({ id: 'p2', isCover: true })];
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const changes: UploadedPhoto[][] = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    if (method === 'GET') return { ok: true, status: 200, data: photos };
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return opts.write?.(path, method, body) ?? { ok: true, status: 200, data: {} };
  });
  const onChanged = vi.fn((next: UploadedPhoto[]) => changes.push(next));
  return { call, writes, onChanged, changes, photos };
}

const file = (name = 'clinic.png', type = 'image/png') => new File(['x'], name, { type });

describe('«صور المكان» - what is on the page', () => {
  it('shows the strip, the cover badge, and offers «خليها الرئيسية» only on the others', async () => {
    const { call, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo(), photo({ id: 'p2', isCover: true })]} onChanged={onChanged} />);

    expect(screen.getByText('صور المكان (لحد 8 صور)')).toBeInTheDocument();
    expect(screen.getByText('الصورة الرئيسية')).toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'صورة من المكان' })).toHaveLength(2);
    // One cover, so exactly one button to change it, and it is not on the cover itself.
    expect(screen.getAllByRole('button', { name: 'خليها الرئيسية' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'حذف الصورة' })).toHaveLength(2);
  });

  it('shows the pictures from the site’s own origin, small where there is a small copy', () => {
    const { call, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    expect(screen.getByRole('img', { name: 'صورة من المكان' })).toHaveAttribute('src', '/api/v1/public/photos/p1?size=card');
  });

  it('says there are no photos yet, and what to upload', () => {
    const { call, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    expect(screen.getByText(/لسه مفيش صور/)).toBeInTheDocument();
  });

  it('uses the owner’s own hint when the screen gives one', () => {
    const { call, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} hint="صورة واحدة للواجهة تكفي." />);

    expect(screen.getByText('صورة واحدة للواجهة تكفي.')).toBeInTheDocument();
  });
});

describe('«صور المكان» - uploading', () => {
  it('sends the shrunk picture and the card copy, then reads the list again', async () => {
    const { call, writes, onChanged, changes } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [file()] } });

    expect(await screen.findByText('اترفعت الصور.')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe(BASE);
    expect(writes[0].method).toBe('POST');
    expect(writes[0].body).toEqual({
      data: 'AAAA',
      mimeType: 'image/jpeg',
      width: 1400,
      height: 350,
      thumb: { data: 'AAAA', mimeType: 'image/jpeg', width: 480, height: 120 },
    });
    // The parent keeps the list: it is handed what the API returned after the upload.
    expect(changes.at(-1)).toHaveLength(2);
  });

  it('names each file it would not take, and still uploads the good one beside it', async () => {
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), {
      target: { files: [file('notes.txt', 'text/plain'), file('clinic.png')] },
    });

    expect(await screen.findByText('مش اترفع: notes.txt: مش صورة')).toBeInTheDocument();
    expect(writes).toHaveLength(1);
  });

  it('says so when a picture cannot be read at all', async () => {
    // A browser with no canvas: the picture cannot be made smaller, so nothing is sent for it.
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [file()] } });

    expect(await screen.findByText('مش اترفع: clinic.png: مش قادرين نقرأ الصورة')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('sends the picture without the card copy when only the small one fails', async () => {
    // The page copy is made first; the second call is the card copy, and its data URL is refused.
    vi.mocked(HTMLCanvasElement.prototype.toDataURL).mockReturnValueOnce('data:image/jpeg;base64,AAAA').mockReturnValueOnce('not-an-image');
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [file()] } });

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).not.toHaveProperty('thumb');
    expect(writes[0].body).toMatchObject({ data: 'AAAA', width: 1400, height: 350 });
  });

  it('repeats the server’s own Arabic reason when it refuses a picture', async () => {
    const { call, onChanged } = stub({
      write: () => ({ ok: false, status: 400, data: { messageAr: 'الصورة كبيرة أوي.' } }),
    });
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [file()] } });

    expect(await screen.findByText('مش اترفع: clinic.png: الصورة كبيرة أوي.')).toBeInTheDocument();
  });

  it('says the upload failed when the server gives no reason, and shows the work while it runs', async () => {
    let release: (v: Reply) => void = () => {};
    const call = vi.fn(async (path: string, method = 'GET'): Promise<Reply> => {
      if (method === 'GET') return { ok: true, status: 200, data: [] };
      return new Promise<Reply>((resolve) => {
        release = resolve;
      });
    });
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={() => {}} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [file()] } });

    expect(await screen.findByText('جاري الرفع...')).toBeInTheDocument();
    expect(screen.getByLabelText('صور المكان (لحد 8 صور)')).toBeDisabled();
    await act(async () => {
      release({ ok: false, status: 500, data: {} });
    });
    expect(await screen.findByText('مش اترفع: clinic.png: الرفع فشل')).toBeInTheDocument();
  });

  it('does nothing when the picker is dismissed without a file', async () => {
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[]} onChanged={onChanged} />);

    fireEvent.change(screen.getByLabelText('صور المكان (لحد 8 صور)'), { target: { files: [] } });

    expect(writes).toHaveLength(0);
    expect(screen.queryByText('اترفعت الصور.')).not.toBeInTheDocument();
  });
});

describe('«صور المكان» - the cover and removing one', () => {
  it('makes a picture the cover and says it is the one search shows', async () => {
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'خليها الرئيسية' }));

    expect(await screen.findByText('الصورة دي بقت الصورة الرئيسية اللي بتظهر في نتائج البحث.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: `${BASE}/p1/cover`, method: 'POST', body: {} });
  });

  it('says the cover could not be set', async () => {
    const { call, onChanged } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'خليها الرئيسية' }));

    expect(await screen.findByText('مقدرناش تحديد الصورة الرئيسية.')).toBeInTheDocument();
  });

  it('asks before removing a picture, and keeps it when «تراجع» is pressed', async () => {
    const { call, writes, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف الصورة' }));
    expect(screen.getByText('الصورة هيتشال بعد لحظات.')).toBeInTheDocument();
    expect(screen.getByText('هتتشال بعد لحظات')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'تراجع' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'تراجع' })).not.toBeInTheDocument());
    expect(writes).toHaveLength(0);
  });

  it('sends the delete when the toast closes, then reads the list again', async () => {
    const { call, writes, onChanged, changes } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'حذف الصورة' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    vi.useRealTimers();

    expect(writes).toEqual([{ path: `${BASE}/p1`, method: 'DELETE', body: {} }]);
    expect(await screen.findByText('اتحذفت الصورة.')).toBeInTheDocument();
    expect(changes.length).toBeGreaterThan(0);
  });

  it('says the removal failed instead of letting the picture vanish', async () => {
    const { call, onChanged } = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    render(<PhotoUploader call={call} base={BASE} photos={[photo()]} onChanged={onChanged} />);

    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: 'حذف الصورة' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7000);
    });
    vi.useRealTimers();

    expect(await screen.findByText('مقدرناش ننفّذ الحذف. الحاجة لسه موجودة، جرّب تاني.')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'صورة من المكان' })).toBeInTheDocument();
  });
});

describe('«صور المكان» - what the strip does not do', () => {
  it('never offers a cover button on the picture that is already the cover', () => {
    const { call, onChanged } = stub();
    render(<PhotoUploader call={call} base={BASE} photos={[photo({ isCover: true })]} onChanged={onChanged} />);

    const figure = screen.getByText('الصورة الرئيسية').closest('figure') as HTMLElement;
    expect(within(figure).queryByRole('button', { name: 'خليها الرئيسية' })).not.toBeInTheDocument();
    expect(within(figure).getByRole('button', { name: 'حذف الصورة' })).toBeInTheDocument();
  });
});
