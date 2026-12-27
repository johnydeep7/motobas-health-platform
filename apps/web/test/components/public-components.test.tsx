import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import HomeSearch from '../../app/_components/HomeSearch';
import LiveSearchBox from '../../app/_components/LiveSearchBox';
import DirectoryFilters from '../../app/_components/DirectoryFilters';
import DirectoryLiveFilter from '../../app/_components/DirectoryLiveFilter';
import TrackLink from '../../app/_components/TrackLink';
import PublicAnalytics from '../../app/_components/PublicAnalytics';
import LaunchChecklist from '../../app/_components/LaunchChecklist';
import LoginForm from '../../app/_components/LoginForm';
import { nav, resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

const listings = {
  bySpecialty: {
    باطنة: [{ id: 'l1', nameAr: 'عيادة النور', specialtyAr: 'باطنة', villageNameAr: 'مطوبس', verification: 'VERIFIED' }],
  },
};
const services = {
  items: [{ id: 's1', medicalService: { nameAr: 'كشف باطنة' }, branch: { organization: { name: 'عيادة النور' } } }],
};

describe('HomeSearch', () => {
  it('shows booking services and directory places for what the visitor typed', async () => {
    const { calls } = mockFetch((url) => {
      if (url.includes('/directory/listings')) return { body: listings };
      if (url.includes('/directory/services')) return { body: services };
      return undefined;
    });
    render(<HomeSearch directoryEnabled />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب أو التخصص أو الخدمة'), { target: { value: 'باطنة' } });

    expect(await screen.findByText('كشف باطنة')).toBeInTheDocument();
    expect(screen.getByText('أماكن في الدليل')).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
    expect(calls.some((c) => c.url === `/api/v1/directory/services?q=${encodeURIComponent('باطنة')}`)).toBe(true);
  });

  it('says the search failed instead of showing an empty result as if it were true', async () => {
    mockFetch((url) => (url.includes('/directory/services') ? { status: 500 } : { body: listings }));
    render(<HomeSearch directoryEnabled />);

    fireEvent.change(screen.getByLabelText('اسم الطبيب أو التخصص أو الخدمة'), { target: { value: 'أشعة' } });

    expect(await screen.findByText('مقدرناش نحمّل الخدمات. جرّب تاني.')).toBeInTheDocument();
  });

  it('does not load the directory when the directory is switched off', async () => {
    const { calls } = mockFetch(() => ({ body: {} }));
    render(<HomeSearch directoryEnabled={false} />);
    await waitFor(() => expect(calls.length).toBe(0));
  });
});

describe('LiveSearchBox', () => {
  it('replaces the search page with the typed text after a short pause', async () => {
    resetNav();
    render(<LiveSearchBox initial="" />);
    fireEvent.change(screen.getByLabelText('عبارة البحث'), { target: { value: 'أطفال' } });

    await waitFor(() => expect(nav.replace).toHaveBeenCalled());
    expect(nav.replace.mock.calls.at(-1)?.[0]).toBe(`/search?q=${encodeURIComponent('أطفال')}`);
  });

  it('keeps the village filter when the visitor searches inside a village', async () => {
    resetNav();
    render(<LiveSearchBox initial="" villageId="v1" />);
    fireEvent.change(screen.getByLabelText('عبارة البحث'), { target: { value: 'تحاليل' } });

    await waitFor(() => expect(nav.replace).toHaveBeenCalled());
    const url = String(nav.replace.mock.calls.at(-1)?.[0]);
    expect(url).toContain(`q=${encodeURIComponent('تحاليل')}`);
    expect(url).toContain('villageId=v1');
  });

  it('waits for the typing to stop, so five letters are one request and not five', async () => {
    resetNav();
    render(<LiveSearchBox initial="" />);
    const box = screen.getByLabelText('عبارة البحث');
    for (const value of ['د', 'دك', 'دكت', 'دكتو', 'دكتور']) {
      fireEvent.change(box, { target: { value } });
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    // Five letters 120 ms apart: still typing, so the server has not been asked anything yet.
    expect(nav.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toBe(`/search?q=${encodeURIComponent('دكتور')}`);
  });

  it('does not ask again for the words already on the screen', async () => {
    resetNav();
    render(<LiveSearchBox initial="أطفال" />);
    fireEvent.change(screen.getByLabelText('عبارة البحث'), { target: { value: 'أطفال ' } });
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('goes straight to /search when the box is emptied', async () => {
    resetNav();
    render(<LiveSearchBox initial="باطنة" />);
    fireEvent.change(screen.getByLabelText('عبارة البحث'), { target: { value: '   ' } });

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/search', { scroll: false }));
  });
});

describe('DirectoryFilters', () => {
  const items = [
    { id: 'a', kind: 'CLINIC', specialtyAr: 'باطنة', villageNameAr: 'مطوبس', search: 'عيادة النور باطنة مطوبس' },
    { id: 'b', kind: 'LAB', specialtyAr: 'تحاليل', villageNameAr: 'أبو دنيا', search: 'معمل الشرق تحاليل أبو دنيا' },
    { id: 'c', kind: 'CLINIC', specialtyAr: 'أطفال', villageNameAr: 'مطوبس', search: 'عيادة الأطفال أطفال مطوبس' },
  ];
  const kindLabels = { CLINIC: 'عيادة', LAB: 'معمل تحاليل' };

  function renderDirectory() {
    return render(
      <div>
        <div data-dir-group>
          <span data-dir-count />
          <div data-dir-card data-dir-id="a" />
          <div data-dir-card data-dir-id="b" />
          <div data-dir-card data-dir-id="c" />
        </div>
        <div data-dir-empty hidden />
        <DirectoryFilters items={items} kindLabels={kindLabels} initial={{}} />
      </div>,
    );
  }

  const footCount = () => document.querySelector('.dir-filter-count')?.textContent;
  const footDrawn = () => document.querySelector('.dir-filter-foot') !== null;

  const pickKind = (value: string) => fireEvent.change(screen.getByLabelText('النوع'), { target: { value } });

  it('counts the places and offers each filter with how many it leads to', () => {
    renderDirectory();
    // Nothing filtered: the count row is not drawn, because the page above already says how many places there are.
    expect(footDrawn()).toBe(false);
    const options = [...(screen.getByLabelText('النوع') as HTMLSelectElement).options].map((o) => o.textContent);
    expect(options).toContain('عيادة (٢)');
    expect(options).toContain('معمل تحاليل (١)');
  });

  it('hides the cards that do not match the chosen kind and updates the group count', () => {
    renderDirectory();
    pickKind('LAB');

    expect(screen.getByText('يظهر ١ من ٣ مكانًا')).toBeInTheDocument();
    expect(document.querySelector('[data-dir-id="b"]')?.hasAttribute('hidden')).toBe(false);
    expect(document.querySelector('[data-dir-id="a"]')?.hasAttribute('hidden')).toBe(true);
  });

  it('writes the filter into the address so the page can be shared', () => {
    renderDirectory();
    pickKind('LAB');
    expect(window.location.pathname + window.location.search).toBe('/directory?kind=LAB');
  });

  it('filters by what the visitor types, ignoring diacritics and letter variants', () => {
    renderDirectory();
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الاطفال' } });
    expect(screen.getByText('يظهر ١ من ٣ مكانًا')).toBeInTheDocument();
  });

  it('offers a reset once a filter is on, and clears everything with it', () => {
    renderDirectory();
    pickKind('LAB');
    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    // Back to nothing filtered, so the count row goes with the filters.
    expect(footDrawn()).toBe(false);
    expect(window.location.pathname).toBe('/directory');
  });
});

describe('DirectoryLiveFilter', () => {
  it('hides the cards already on the page that do not match', () => {
    render(
      <div>
        <div data-dir-group>
          <span data-dir-count />
          <div data-dir-card data-search="عيادة النور باطنة مطوبس" />
          <div data-dir-card data-search="معمل الشرق تحاليل أبو دنيا" />
        </div>
        <DirectoryLiveFilter />
      </div>,
    );
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'معمل' } });

    expect(screen.getByText('1 نتيجة')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-dir-card]')[1].hasAttribute('hidden')).toBe(false);
    expect(document.querySelectorAll('[data-dir-card]')[0].hasAttribute('hidden')).toBe(true);
  });

  it('says plainly when nothing matches', () => {
    render(
      <div>
        <DirectoryLiveFilter />
      </div>,
    );
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'zzz' } });
    expect(screen.getByText('لا توجد نتائج. جرّب كلمة أخرى.')).toBeInTheDocument();
  });
});

describe('TrackLink', () => {
  it('keeps the link working and records the tap', () => {
    const { calls } = mockFetch(() => ({ body: {} }));
    render(
      <TrackLink href="tel:+201004419520" event={{ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: 'l1' }}>
        اتصال
      </TrackLink>,
    );

    const link = screen.getByText('اتصال');
    expect(link).toHaveAttribute('href', 'tel:+201004419520');
    fireEvent.click(link);

    expect(calls.map((c) => c.url)).toContain('/api/v1/analytics/track');
  });
});

describe('PublicAnalytics', () => {
  it('loads the cookieless counter on a public page', async () => {
    resetNav();
    nav.pathname = '/directory';
    const { calls } = mockFetch(() => ({ body: {} }));
    render(<PublicAnalytics />);

    expect(document.querySelector('script[src="https://cloud.umami.is/script.js"]')).toBeInTheDocument();
    await waitFor(() => expect(calls.map((c) => c.url)).toContain('/api/v1/analytics/track'));
  });

  it('stays off every staff, admin and booking page', async () => {
    resetNav();
    nav.pathname = '/staff';
    const { calls } = mockFetch(() => ({ body: {} }));
    const { container } = render(<PublicAnalytics />);

    expect(container).toBeEmptyDOMElement();
    await waitFor(() => expect(calls.length).toBe(0));
  });
});

describe('LaunchChecklist', () => {
  it('shows how many of the four conditions are met', () => {
    render(<LaunchChecklist organizationsVerified={1} organizationsPending={0} doctorsPending={0} activeBranches={1} activeServices={1} />);
    expect(screen.getByText('4 من 4')).toBeInTheDocument();
  });

  it('shows the hint for each condition still open', () => {
    render(<LaunchChecklist organizationsVerified={0} organizationsPending={0} doctorsPending={0} activeBranches={0} activeServices={0} />);
    expect(screen.getByText('1 من 4')).toBeInTheDocument();
    expect(screen.getByText('وثّق أول عيادة من قائمة المنشآت تحت.')).toBeInTheDocument();
  });
});

describe('LoginForm', () => {
  it('sends the cleaned identifier and the password', async () => {
    const submit = vi.fn(async () => ({ ok: true, status: 200 }));
    render(<LoginForm title="دخول الموظفين" idLabel="الإيميل أو الموبايل" idKind="identifier" submit={submit} />);

    fireEvent.change(screen.getByLabelText('الإيميل أو الموبايل'), { target: { value: '٠١٠٠٤٤١٩٥٢٠' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'a-long-password-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));

    await waitFor(() => expect(submit).toHaveBeenCalledWith('01004419520', 'a-long-password-1'));
  });

  it('shows the Arabic reason a login failed and leaves the password there to be corrected', async () => {
    const submit = vi.fn(async () => ({ ok: false, status: 401 }));
    render(<LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={submit} />);

    fireEvent.change(screen.getByLabelText('الإيميل'), { target: { value: 'owner@clinic.example' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('البريد/الموبايل أو كلمة المرور غلط');
    // A refused password is a typo to fix, not a field to empty: the person can see what they typed and correct it.
    expect(screen.getByLabelText('كلمة المرور')).toHaveValue('wrong-password');
  });

  it('says it is checking the existing session instead of flashing the form as empty', () => {
    render(<LoginForm title="دخول" idLabel="الإيميل" idKind="email" submit={async () => ({ ok: true, status: 200 })} checking />);
    expect(screen.getByText('لحظة، بنشوف لو إنت داخل بالفعل...')).toBeInTheDocument();
  });

  it('shows and hides the password on request', () => {
    render(<LoginForm title="دخول" idLabel="الإيميل" idKind="email" submit={async () => ({ ok: true, status: 200 })} />);
    const pw = screen.getByLabelText('كلمة المرور');
    expect(pw).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'إظهار' }));
    expect(pw).toHaveAttribute('type', 'text');
  });
});
