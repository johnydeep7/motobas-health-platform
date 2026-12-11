# k6 load scripts

| File | What it is |
|---|---|
| `smoke.js` | One patient journey over real HTTP with every step asserted. A correctness check, not a capacity measurement. |
| `peak.js` | A busy evening for a small town: 3 directory visitors a second, 2 place pages a second, one booking every 30 seconds, cancelled straight away. |
| `staircase.js` | One shard of the many-address run: a staircase of concurrency with a booking every `WRITE_EVERY` seconds, cancelled straight away. Driven by `.github/workflows/load-fanout.yml`. |
| `aggregate.mjs` | Adds the shards up into one table: requests, requests a second, p95, failures, and the 429s that mean one shard hit the per-address limiter. |

**The numbers measure the free Render host, not the application.** That instance saturates around 22 requests per
second whatever the code does, so a run that reaches that ceiling has measured the hosting plan. The API also
rate-limits per source address, so one runner measures the guard as well. Raise the totals from more than one machine
(see `.github/workflows/load-fanout.yml`); the aggregate is the server measurement.

`docs/API-CONTRACT-AND-LOAD-TESTING.md` explains how to run both scripts locally and in CI, and what each is for.
