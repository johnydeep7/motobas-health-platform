#!/usr/bin/env node
// Waits for a URL to answer 2xx, then exits 0. Used by scripts/start-merged.sh so the site only starts once the API
// is really serving: the two boot peaks must not overlap inside the free container's 512 MB.
//
// It exits rather than supervising, so nothing is left running on the free container's memory once the wait is over.
const [url, timeoutRaw] = process.argv.slice(2);
const timeoutMs = Number(timeoutRaw ?? 240_000);

if (!url) {
  console.error('usage: wait-for-url.mjs <url> [timeout-ms]');
  process.exit(2);
}

const started = Date.now();
let lastLogged = 0;

const attempt = () => {
  const request = fetch(url, { signal: AbortSignal.timeout(10_000) });
  request
    .then((response) => {
      if (response.ok) {
        console.log(`${url} is answering after ${Date.now() - started} ms`);
        process.exit(0);
      }
      retry(`status ${response.status}`);
    })
    .catch((error) => retry(error.cause?.code ?? error.message));
};

const retry = (why) => {
  const waited = Date.now() - started;
  if (waited > timeoutMs) {
    console.error(`${url} did not answer within ${Math.round(timeoutMs / 1000)}s (last: ${why})`);
    process.exit(1);
  }
  if (waited - lastLogged > 10_000) {
    lastLogged = waited;
    console.log(`waiting for ${url} (${Math.round(waited / 1000)}s): ${why}`);
  }
  setTimeout(attempt, 500);
};

attempt();
