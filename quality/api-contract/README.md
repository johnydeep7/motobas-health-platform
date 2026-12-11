# API contract collection

The Bruno collection lives in `motobas/`, one folder per area. The runner `run.mjs` boots the built API against a
throwaway database, writes the fixtures in `seed.mjs`, runs every request and stops the API:

```bash
npm run test:db:up
export DATABASE_URL='postgresql://motobas:motobas@127.0.0.1:55432/motobas?schema=public'
npm run build:api
node quality/api-contract/run.mjs
```

CI runs the same command on every pull request: `.github/workflows/api-contract.yml`.
The full explanation, including what each folder covers and what the k6 scripts next to it are for, is in
`docs/API-CONTRACT-AND-LOAD-TESTING.md`.
