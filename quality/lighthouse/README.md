# Lighthouse CI

`lighthouserc.json` is the only configuration: one run per page, the four categories that matter here
(performance, accessibility, best practices, SEO), the reports written to `lighthouse-report/`.

`.github/workflows/lighthouse.yml` builds the web app, seeds a throwaway database with the same fixtures the API
contract run uses, starts the API and the web server, and measures three pages: the home page, one directory
place, and the clinic page of the seeded clinic.

Two things about it are deliberate:

- **No score threshold.** `lhci collect` and `lhci upload` are run without `lhci assert`, so nothing fails on a
  score. The numbers are published in the run summary and the full reports are kept as artifacts. Turning a
  threshold on later is one added step, once the normal range is known.
- **It measures the app built from the commit, not the live site.** A Render free-tier cold start would
  otherwise be reported as a code problem, and the same commit would score differently every run.

Run it locally the same way the job does: build the API and the web app, start both, then

```bash
npx --yes @lhci/cli@0.17.0 collect --config=quality/lighthouse/lighthouserc.json \
  --collect.url=http://127.0.0.1:3000/ \
  --collect.url=http://127.0.0.1:3000/directory/place/<place id> \
  --collect.url=http://127.0.0.1:3000/clinic/<clinic id>
npx --yes @lhci/cli@0.17.0 upload --config=quality/lighthouse/lighthouserc.json
```
