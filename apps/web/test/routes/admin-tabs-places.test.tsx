import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlacesTab } from '../../app/admin/manage/tabs/PlacesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المراكز والقرى»: the two levels under a governorate. The assertions are about the options he is offered, what is
// sent when he adds one, and what the screen refuses to delete until he types the name back.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const places = [
  {
    id: 'g1',
    nameAr: 'القاهرة',
    districts: [
      {
        id: 'd1',
        nameAr: 'المعادي',
        villages: [
          { id: 'v1', nameAr: 'زهراء المعادي', _count: { branches: 2 } },
          { id: 'v2', nameAr: 'دجلة', _count: { branches: 0 } },
        ],
      },
    ],
  },
  { id: 'g2', nameAr: 'الجيزة', districts: [] },
];

type Rows = {
  list?: unknown;
  write?: { status?: number; body: unknown };
  del?: { status?: number; body: unknown };
  listFail?: boolean;
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/places') && method === 'GET')
      return rows.listFail ? { status: 500, body: {} } : { body: rows.list ?? places };
    if (method === 'DELETE') return rows.del ?? { body: {} };
    if (path.startsWith('/manage/')) return rows.write ?? { body: {} };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

const addDistrict = () => screen.getAllByRole('button', { name: 'إضافة' })[0];
const addVillage = () => screen.getAllByRole('button', { name: 'إضافة' })[1];

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المراكز والقرى» - the places a patient can pick', () => {
  it('offers the governorates and the districts it read from the server, each with its governorate', async () => {
    routes();
    render(<PlacesTab setMsg={() => {}} />);

    await waitFor(() => expect(screen.getByLabelText('المحافظة')).toHaveDisplayValue('اختار المحافظة'));
    expect(screen.getByRole('option', { name: 'القاهرة' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'الجيزة' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'المعادي (القاهرة)' })).toBeInTheDocument();
  });

  it('adds a district to the governorate he chose, then clears the form and re-reads the list', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('option', { name: 'القاهرة' });

    fireEvent.change(screen.getByLabelText('المحافظة'), { target: { value: 'g1' } });
    fireEvent.change(screen.getByLabelText('اسم المركز'), { target: { value: ' حلوان ' } });
    fireEvent.click(addDistrict());

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضاف المركز.'));
    expect(sent(calls, 'POST', '/manage/districts')).toEqual({ governorateId: 'g1', nameAr: ' حلوان ' });
    expect(screen.getByLabelText('المحافظة')).toHaveValue('');
    expect(screen.getByLabelText('اسم المركز')).toHaveValue('');
    expect(calls.filter((c) => (c.init?.method ?? 'GET') === 'GET' && c.url.includes('/manage/places')).length).toBe(2);
  });

  it("shows the API's own Arabic when it refuses the district, and keeps what he typed", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 400, body: { messageAr: 'المركز موجود بالفعل.' } } });
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('option', { name: 'القاهرة' });

    fireEvent.change(screen.getByLabelText('المحافظة'), { target: { value: 'g1' } });
    fireEvent.change(screen.getByLabelText('اسم المركز'), { target: { value: 'المعادي' } });
    fireEvent.click(addDistrict());

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('المركز موجود بالفعل.'));
    expect(screen.getByLabelText('اسم المركز')).toHaveValue('المعادي');
  });

  it('adds a village under the district he chose', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('option', { name: 'المعادي (القاهرة)' });

    fireEvent.change(screen.getByLabelText('المركز'), { target: { value: 'd1' } });
    fireEvent.change(screen.getByLabelText('اسم القرية'), { target: { value: 'الخصوص' } });
    fireEvent.click(addVillage());

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضافت القرية.'));
    expect(sent(calls, 'POST', '/manage/villages')).toEqual({ districtId: 'd1', nameAr: 'الخصوص' });
    expect(screen.getByLabelText('اسم القرية')).toHaveValue('');
  });

  it('says how many branches each village has, and says so plainly when it has none', async () => {
    routes();
    render(<PlacesTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { level: 2, name: /المعادي/ })).toBeInTheDocument();
    expect(screen.getByText(/\(2 فرع\)/)).toBeInTheDocument();
    expect(screen.getByText('مفيش فروع')).toBeInTheDocument();
  });

  it('renames a district, and sends only the new name', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('option', { name: 'المعادي (القاهرة)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0]);
    fireEvent.change(screen.getByDisplayValue('المعادي'), { target: { value: 'المعادي الجديدة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظ التعديل.'));
    expect(sent(calls, 'PATCH', '/manage/districts/d1')).toEqual({ nameAr: 'المعادي الجديدة' });
  });

  it('refuses to save an edit that changes nothing', async () => {
    const { calls } = routes();
    render(<PlacesTab setMsg={() => {}} />);
    await screen.findByRole('option', { name: 'المعادي (القاهرة)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  it("shows the API's own Arabic when it refuses the village, and keeps the name typed", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 400, body: { messageAr: 'القرية موجودة بالفعل.' } } });
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('option', { name: 'المعادي (القاهرة)' });

    fireEvent.change(screen.getByLabelText('المركز'), { target: { value: 'd1' } });
    fireEvent.change(screen.getByLabelText('اسم القرية'), { target: { value: 'دجلة' } });
    fireEvent.click(addVillage());

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('القرية موجودة بالفعل.'));
    expect(screen.getByLabelText('اسم القرية')).toHaveValue('دجلة');
  });

  it('renames a village under its district', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { level: 2, name: /المعادي/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[1]);
    fireEvent.change(screen.getByDisplayValue('زهراء المعادي'), { target: { value: 'زهراء المعادي الجديدة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظ التعديل.'));
    expect(sent(calls, 'PATCH', '/manage/villages/v1')).toEqual({ nameAr: 'زهراء المعادي الجديدة' });
  });

  it('leaves the two forms usable when the list cannot be read, instead of crashing', async () => {
    const setMsg = vi.fn();
    routes({ listFail: true });
    render(<PlacesTab setMsg={setMsg} />);

    expect(await screen.findByRole('heading', { name: 'إضافة مركز' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'إضافة قرية' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });

  it("keeps the edit open and shows the API's reason when the rename is refused", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 409, body: { messageAr: 'مش مسموح تعدل المركز ده.' } } });
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { level: 2, name: /المعادي/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0]);
    fireEvent.change(screen.getByDisplayValue('المعادي'), { target: { value: 'المعادي الجديدة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('مش مسموح تعدل المركز ده.')).toBeInTheDocument();
    expect(screen.getByDisplayValue('المعادي الجديدة')).toBeInTheDocument();
    expect(setMsg).not.toHaveBeenCalled();
  });

  it('deletes a village only after the reason and the exact name are typed', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { level: 2, name: /المعادي/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'خطأ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'القرية مكررة' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'اسم غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'زهراء المعادي' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحذفت القرية.'));
    expect(sent(calls, 'DELETE', '/manage/villages/v1')).toEqual({ reason: 'القرية مكررة', confirmName: 'زهراء المعادي' });
  });

  it("keeps the delete box open and shows the API's reason when the delete is refused", async () => {
    const setMsg = vi.fn();
    routes({ del: { status: 409, body: { messageAr: 'القرية فيها فروع، انقلها الأول.' } } });
    render(<PlacesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { level: 2, name: /المعادي/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'القرية مكررة' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'زهراء المعادي' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    expect(await screen.findByText('القرية فيها فروع، انقلها الأول.')).toBeInTheDocument();
    expect(setMsg).not.toHaveBeenCalledWith('اتحذفت القرية.');
    expect(screen.getByRole('button', { name: 'تأكيد الحذف' })).toBeInTheDocument();
  });
});
