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

## The size that looked like a runner hang was the page

The web e2e job runs the seven Arabic flows at three window sizes. On 2026-12-28 the narrowest, `412x915`, stopped
answering on every run: two attempts six minutes apart, no JUnit report either time, while `390x844` and `1280x800`
passed 34/34 in under twenty seconds each. The size was taken out of the loop that morning on the reading that the
runner could not measure it.

That reading was wrong. At `412x915` a first-time visitor gets an announcement bar above the page, and on `/book` it
pushed the day picker down to 845-897 while the sticky «أرسل طلب الحجز» bar starts at 827. The day chips sat behind
the submit button, so a tap on a day hit the button instead of the day, and a flow that taps a day and then waits for
the next screen waits until it is killed. That is why the size wrote no report instead of a failing one. Whether the
killed run was this exact tap is an inference from the measurement, not something the run's own output proved.

PR #596 fixed the page: no announcement bar on `/book`, and `scroll-padding-bottom` (96px plus the safe-area strip)
wherever the sticky bar is on screen. The size is back in the loop, and the retry stays, because a run that writes no
report is still not a verdict.

Two lessons worth keeping: opening the page by hand does not reproduce this, because a signed-in or returning browser
has already dismissed the bar and will pass; and a size that goes quiet is a signal about the size, not noise to
remove from the gate.
