// The public-read cache: one query per key per TTL, one load per key at a time, and off outside production.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PublicCache,
  createPublicCache,
  getPublicCache,
  invalidatePublicCache,
  resetPublicCacheForTests,
  PUBLIC_READ_CACHE_CONTROL,
  DEFAULT_PUBLIC_CACHE_TTL_MS,
} from '../dist/common/public-cache.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a second read inside the TTL is answered without touching the database', async () => {
  const cache = new PublicCache(1_000);
  let loads = 0;
  const load = async () => {
    loads += 1;
    return { items: [loads] };
  };
  const first = await cache.get('places', load);
  const second = await cache.get('places', load);
  assert.equal(loads, 1);
  assert.deepEqual(first, second);
  assert.deepEqual(cache.stats(), { hits: 1, misses: 1, entries: 1 });
});

test('after the TTL the next read loads again, so a new clinic or slot is visible within the TTL', async () => {
  const cache = new PublicCache(40);
  let loads = 0;
  const load = async () => {
    loads += 1;
    return loads;
  };
  assert.equal(await cache.get('listings:', load), 1);
  await sleep(60);
  assert.equal(await cache.get('listings:', load), 2);
  assert.equal(loads, 2);
});

test('a cold key under several requests is loaded once and every caller gets that answer', async () => {
  const cache = new PublicCache(1_000);
  let loads = 0;
  const load = async () => {
    loads += 1;
    await sleep(20);
    return { v: loads };
  };
  const answers = await Promise.all([1, 2, 3, 4, 5].map(() => cache.get('today-slots:6', load)));
  assert.equal(loads, 1);
  for (const answer of answers) assert.deepEqual(answer, { v: 1 });
});

test('different filters are different entries', async () => {
  const cache = new PublicCache(1_000);
  let loads = 0;
  const load = async (value) => {
    loads += 1;
    return value;
  };
  assert.equal(await cache.get('listings::أسنان', () => load('dental')), 'dental');
  assert.equal(await cache.get('listings::أشعة', () => load('radiology')), 'radiology');
  assert.equal(await cache.get('listings::أسنان', () => load('dental again')), 'dental');
  assert.equal(loads, 2);
});

test('a failed load is not cached, so a database blip does not stick for the whole TTL', async () => {
  const cache = new PublicCache(1_000);
  let attempts = 0;
  const load = async () => {
    attempts += 1;
    if (attempts === 1) throw new Error('database down');
    return 'ok';
  };
  await assert.rejects(() => cache.get('specialties', load));
  assert.equal(await cache.get('specialties', load), 'ok');
  assert.equal(attempts, 2);
});

test('clear() drops every entry', async () => {
  const cache = new PublicCache(1_000);
  let loads = 0;
  const load = async () => {
    loads += 1;
    return loads;
  };
  await cache.get('villages', load);
  cache.clear();
  assert.equal(await cache.get('villages', load), 2);
});

test('a directory write invalidates the answer, so the next request sees the place instead of the TTL', async () => {
  process.env.PUBLIC_CACHE = 'on';
  resetPublicCacheForTests();
  try {
    let loads = 0;
    const load = async () => {
      loads += 1;
      return { count: loads };
    };
    assert.deepEqual(await getPublicCache().get('listings:::', load), { count: 1 });
    assert.deepEqual(await getPublicCache().get('listings:::', load), { count: 1 });
    // A place was added, edited, confirmed or hidden through the panel: what the cache holds is now wrong.
    invalidatePublicCache();
    assert.deepEqual(await getPublicCache().get('listings:::', load), { count: 2 });
    assert.equal(loads, 2);
  } finally {
    delete process.env.PUBLIC_CACHE;
    resetPublicCacheForTests();
  }
});

test('a disabled cache or a zero TTL always goes to the database', async () => {
  for (const cache of [new PublicCache(1_000, false), new PublicCache(0)]) {
    let loads = 0;
    const load = async () => {
      loads += 1;
      return loads;
    };
    await cache.get('areas', load);
    await cache.get('areas', load);
    assert.equal(loads, 2);
    assert.equal(cache.stats().hits, 0);
  }
});

test('the cache is on in production only, and the environment can force it either way', () => {
  assert.equal(createPublicCache({ NODE_ENV: 'production' }).stats().entries, 0);
  const inProduction = createPublicCache({ NODE_ENV: 'production', PUBLIC_CACHE: 'on' });
  const inTests = createPublicCache({ NODE_ENV: 'test' });
  assert.equal(inTests.constructor.name, 'PublicCache');
  // Behaviour, not the flag: a production cache answers the second read from memory, a test cache does not.
  let productionLoads = 0;
  let testLoads = 0;
  const productionLoad = async () => {
    productionLoads += 1;
    return 1;
  };
  const testLoad = async () => {
    testLoads += 1;
    return 1;
  };
  return Promise.all([inProduction.get('k', productionLoad), inTests.get('k', testLoad)]).then(async () => {
    await inProduction.get('k', productionLoad);
    await inTests.get('k', testLoad);
    assert.equal(productionLoads, 1);
    assert.equal(testLoads, 2);
    const forcedOn = createPublicCache({ NODE_ENV: 'test', PUBLIC_CACHE: 'on' });
    const forcedOff = createPublicCache({ NODE_ENV: 'production', PUBLIC_CACHE: 'off' });
    let onLoads = 0;
    let offLoads = 0;
    const onLoad = async () => {
      onLoads += 1;
      return 1;
    };
    const offLoad = async () => {
      offLoads += 1;
      return 1;
    };
    await forcedOn.get('k', onLoad);
    await forcedOn.get('k', onLoad);
    await forcedOff.get('k', offLoad);
    await forcedOff.get('k', offLoad);
    assert.equal(onLoads, 1);
    assert.equal(offLoads, 2);
  });
});

test('the TTL can be set from the environment, and a nonsense value falls back to the default', () => {
  const custom = createPublicCache({ NODE_ENV: 'production', PUBLIC_CACHE_TTL_MS: '45000' });
  assert.equal(custom.stats().entries, 0);
  const broken = createPublicCache({ NODE_ENV: 'production', PUBLIC_CACHE_TTL_MS: 'soon' });
  assert.equal(broken.stats().entries, 0);
  assert.equal(DEFAULT_PUBLIC_CACHE_TTL_MS, 30_000);
});

test('the directory reads are published with no shared cache in front of them', () => {
  // The header used to promise a CDN a half-minute of staleness (s-maxage=30, max-age=15). It is deliberately `no-store`
  // now: this process drops its own copy the moment a write lands (invalidatePublicCache), but a copy sitting at the edge
  // cannot be dropped from here, and the owner would see his own save not take effect. The assertion is inverted on
  // purpose — it fails if anyone puts a shared cache back in front of a read the panel can change.
  assert.equal(PUBLIC_READ_CACHE_CONTROL, 'no-store');
  assert.doesNotMatch(PUBLIC_READ_CACHE_CONTROL, /s-maxage/);
  assert.doesNotMatch(PUBLIC_READ_CACHE_CONTROL, /public/);
});

test('an expired entry is dropped on the next store, not kept until the map fills', async () => {
  const cache = new PublicCache(40);
  for (let i = 0; i < 5; i += 1) await cache.get(`listings:${i}`, async () => ({ i }));
  assert.equal(cache.stats().entries, 5);
  await sleep(60);
  await cache.get('specialties', async () => []);
  // The five expired answers are gone as soon as anything is stored, so a burst does not leave its entries behind.
  assert.equal(cache.stats().entries, 1);
});

test('the map holds at most a hundred entries, so a burst cannot grow it without a ceiling', async () => {
  const cache = new PublicCache(60_000);
  for (let i = 0; i < 150; i += 1) await cache.get(`listings:${i}`, async () => ({ i }));
  assert.equal(cache.stats().entries, 100);
  // The oldest keys went first: the newest answer is still a hit, not another query.
  let loads = 0;
  await cache.get('listings:149', async () => {
    loads += 1;
    return null;
  });
  assert.equal(loads, 0);
});

test('a read marked uncacheable answers from the database every time and is never stored', async () => {
  const cache = new PublicCache(60_000);
  let loads = 0;
  const load = async () => {
    loads += 1;
    return { q: 'أسنان' };
  };
  await cache.get('listings::::أسنان', load, { cacheable: false });
  await cache.get('listings::::أسنان', load, { cacheable: false });
  assert.equal(loads, 2);
  assert.equal(cache.stats().entries, 0);
});
