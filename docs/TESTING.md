# Testing notes

Things that have cost a red CI cycle, written down so the next change does not pay for them again.

## A screen that reads when it opens must cancel that read when it goes

A panel in the staff or admin screen is mounted and dropped all day as the desk moves between sections. A read started in
`useEffect` and left running lands on a component that is no longer there, and in a render test it lands **after the test
has finished** — where a relative URL has no base to resolve against:

```
TypeError: Failed to parse URL from /api/v1/bookings/organizations/…/waitlist
  ❯ app/_lib/api-client.ts
```

That fails a job whose every test passed, because vitest counts an error thrown after the test as a failure of it. It
also fails the checks that depend on it: with one test red, Sonar receives no coverage report and the gate reads
`0.0% Coverage on New Code` — a number that says nothing about the code.

The shape every panel uses now:

```tsx
const load = useCallback(
  async (signal?: AbortSignal) => {
    const r = await call(path, 'GET', undefined, signal);
    if (signal?.aborted) return; // a cancelled read writes nothing
    if (r.ok) setRows(…);
  },
  [call, path],
);

useEffect(() => {
  const controller = new AbortController();
  void load(controller.signal);
  return () => controller.abort();
}, [load]);
```

`apiClient` takes the signal as its fifth argument and answers a cancelled request the way it answers an unsuccessful
one (`{ ok: false, status: 0, data: { code: 'ABORTED' } }`), so a caller that only reads `ok` needs no second path.
A panel that polls (`QueueDeskPanel`) stops the timer **and** aborts the read in the same cleanup.

## Before pushing a change to how a panel reads

**Grep the tests for assertions that name a read call by its path alone.** The panel now passes method, body and a
signal, so an assertion written as

```ts
expect(call).toHaveBeenCalledWith('/bookings/organizations/org-1/branches/b-1/queue');
```

fails even though the behaviour is right. It should be:

```ts
expect(call).toHaveBeenCalledWith('…/queue', 'GET', undefined, expect.any(AbortSignal));
```

One grep is cheaper than a CI cycle:

```bash
grep -rn "toHaveBeenCalledWith('/" apps/web/test --include=*.tsx
```

The same change breaks a mock that decides what to answer by asking whether a method was passed at all:

```ts
const call = vi.fn(async (path: string, method?: string) => {
  if (!method) return reads(); // a read — until the panel started saying 'GET'
  return write();
});
```

`if (!method || method === 'GET') return reads();` is the fix. Both forms are the same mistake: the test knew how the
call used to look instead of what the call means. `apps/web/test/routes/booking-codes-panel.test.tsx` carries the fixed
version; `legal-publish-panel.test.tsx` still has the old one and will need it when its panel takes the signal.

## A path list belongs to the thing it protects

Two separate lessons from the same week, both about a list that decides something:

- **Analyse routes by controller, not by file.** A file can hold a read-only controller and an admin controller; taking
  the first `@Controller` in the file and every `@Patch` in it invents routes that do not exist. It made a hardening
  batch look like it was closing a live hole.
- **An exemption written as a prefix grows by itself.** `path.startsWith('/api/v1/public/')` exempted every future write
  under that prefix from the CSRF check. The writes are named one by one now (`apps/api/src/common/public-writes.ts`),
  so adding one is a line someone chose.

## 412x915 hangs the runner at `tapOn`, and that is not the page

The web e2e job runs the seven Arabic flows at three window sizes. `412x915` is out of the loop: at that width the
runner stops on the tap and never comes back. Measured on 2026-12-28 (job 161516754189), both attempts:

```
✓ launchApp (3.0s)
✓ extendedWaitUntil: visible text=".*احجز ميعادك.*" (11ms)
✓ assertVisible: text=".*Aman Dental Center.*" (1.1s)
✓ scrollUntilVisible: text="بكرة" (85ms)
    <- six minutes of nothing, then "Received terminated"
```

The next step in `quality/e2e/flows/web/web-booking-form.yaml` is `tapOn: text: "بكرة"`. The same flow passes at
`390x844` in 26s and at `1280x800` in 47s, and the failing attempts write no JUnit report at all.

A report that says a flow failed is the suite answering, and that is a verdict. No report at all means the runner
stopped answering, so a size that goes quiet says nothing about the page. Two things were learned the hard way here:

- The page at this width is not the cause. PR #596 fixed a real, measured bug on it (at 412x915 a first-time
  visitor's announcement bar pushed the day chip to 845-897, behind the sticky submit bar that starts at 827, so a
  tap on a day hit the submit button), and after that fix a real browser at 412x915 does select the day. A covered
  chip would also have returned from the tap and failed the next assertion with a report; it would not hang.
- Opening the page by hand is the right check for the page, and the wrong check for the runner: it passes, so it
  cannot tell you whether the size will hang in CI.

So the job's verdict is `390x844` and `1280x800`, and the retry stays, because a run that writes no report is still
not a verdict. Put `412x915` back in the loop when `tapOn` stops hanging there, and delete this section.
