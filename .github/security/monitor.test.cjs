'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const policy = require('./policy.json');
const checks = require('./checks.cjs');
const { inspectPage, inspectBranch, inspectWorkflowHealth, validateCandidate, runRegressions } = require('./monitor.cjs');

const kinds = issues => issues.map(issue => issue.kind);
const now = Date.UTC(2026, 11, 8);
const sha = 'a'.repeat(40);
const pageHeaders = { 'content-type': 'text/html; charset=utf-8' };
const leafy = { name: 'leaflet', version: '1.9.4' };
const otherLibrary = { name: 'leaflet.markercluster', version: '1.5.3' };

test('secret scanner detects synthetic credentials without printing the matched values', () => {
  const credential = ['gh', 'p_', 'Z'.repeat(36)].join('');
  const privateDocument = ['https://', 'drive.google.', 'com/file/d/SYNTHETIC_ONLY/view'].join('');
  const internalId = ['HOM', '20261208', '00'].join('-');
  const fakeKey = ['-----BEGIN', 'FAKE PRIVATE', 'KEY-----'].join(' ');
  const knownPublicId = ['G', 'PUBLIC1234'].join('-');
  const source = [credential, privateDocument, internalId, fakeKey, knownPublicId].join('\n');
  const output = checks.scanSecrets('sample.js', source);
  assert.deepEqual(kinds(output), ['ANOMALY', 'ANOMALY', 'ANOMALY', 'ANOMALY']);
  for (const value of [credential, privateDocument, internalId, fakeKey]) {
    assert.equal(JSON.stringify(output).includes(value), false);
  }
});

test('plain credentials and private file names are flagged', () => {
  const text = ['const pass', 'word = ', '"offline-dummy-value"'].join('');
  assert.equal(checks.scanSecrets('sample.js', text)[0].blocking, true);
  assert.equal(checks.scanSecrets('.env.production', '')[0].blocking, true);
  assert.deepEqual(checks.scanSecrets('.env.example', ''), []);
});

test('origin checking accepts existing sources and detects a new or misplaced destination', () => {
  assert.deepEqual(checks.scanOrigins('app.js', 'https://holidays-jp.github.io/api/v1/date.json'), []);
  assert.deepEqual(kinds(checks.scanOrigins('map-view.js', 'https://holidays-jp.github.io/api/v1/date.json')), ['ANOMALY']);
  const external = 'https://new-service.invalid';
  const text = 'fetch("' + external + '/assets")';
  const output = checks.scanOrigins('app.js', text);
  assert.deepEqual(kinds(output), ['ANOMALY']);
  assert.equal(JSON.stringify(output).includes(external), false);
});

test('Raimu sources are allowed only in shop-closures.js over HTTPS', () => {
  const source = 'https://www.umai-kitakata.co.jp';
  for (const url of [source + '/shop/', source + '/news/310/']) {
    assert.deepEqual(checks.scanOrigins('shop-closures.js', url), []);
    for (const file of Object.keys(policy.externalOrigins)) {
      if (file !== 'shop-closures.js') assert.deepEqual(kinds(checks.scanOrigins(file, url)), ['ANOMALY']);
    }
  }
  assert.deepEqual(kinds(checks.scanOrigins('shop-closures.js', 'http://www.umai-kitakata.co.jp/')), ['ANOMALY']);
});

test('the two New Year sources are restricted to their HTTPS origins in shop-closures.js', () => {
  for (const url of ['https://kiichi.co/', 'https://aizu-inakaya.com/about']) {
    const { origin } = new URL(url);
    assert.deepEqual(checks.scanOrigins('shop-closures.js', url), []);
    for (const file of [...Object.keys(policy.externalOrigins), 'other.js', 'shops.js']) {
      if (file !== 'shop-closures.js') assert.deepEqual(kinds(checks.scanOrigins(file, url)), ['ANOMALY']);
    }
    for (const other of [url.replace('https:', 'http:'), url.replace('://', '://www.'), origin + ':8443/']) {
      assert.deepEqual(kinds(checks.scanOrigins('shop-closures.js', other)), ['ANOMALY']);
    }
    for (const tag of ['<script src="' + url + '"></script>', '<link rel="stylesheet" href="' + url + '">']) {
      assert.deepEqual(kinds(checks.libraryInventory(tag).issues), ['ANOMALY']);
    }
  }
});

test('the text-only closure notice does not authorize a Ramenkai link', () => {
  for (const scheme of ['http', 'https']) {
    const url = scheme + '://www.ramenkai.com/news/';
    assert.deepEqual(kinds(checks.scanOrigins('shop-closures.js', url)), ['ANOMALY']);
  }
});

test('the city notice origin is limited to HTTPS in index.html and is not a CDN', () => {
  const url = 'https://www.city.kitakata.fukushima.jp/soshiki/syoukan/59403.html';
  assert.deepEqual(checks.scanOrigins('index.html', url), []);
  for (const file of [...Object.keys(policy.externalOrigins), 'other.html', 'shops.js']) {
    if (file !== 'index.html') assert.deepEqual(kinds(checks.scanOrigins(file, url)), ['ANOMALY']);
  }
  for (const other of [url.replace('https:', 'http:'), url.replace('www.', 'other.')]) {
    assert.deepEqual(kinds(checks.scanOrigins('index.html', other)), ['ANOMALY']);
  }
  assert.deepEqual(kinds(checks.libraryInventory('<script src="' + url + '"></script>').issues), ['ANOMALY']);
});

test('protocol-relative and WebSocket URLs are noticed without contacting them', () => {
  assert.deepEqual(kinds(checks.scanOrigins('index.html', '<img src="//new-service.invalid/a">')), ['ANOMALY']);
  assert.deepEqual(kinds(checks.scanOrigins('app.js', 'new WebSocket("wss://new-service.invalid/")')), ['ANOMALY']);
});

test('version inventory rejects a floating or undeclared CDN asset', () => {
  const pin = '<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>';
  assert.deepEqual(checks.libraryInventory(pin), { libraries: [leafy], issues: [] });
  assert.deepEqual(kinds(checks.libraryInventory(pin.replace('1.9.4', 'latest')).issues), ['ANOMALY']);
  assert.deepEqual(kinds(checks.libraryInventory(pin.replace('leaflet.js', 'other.js')).issues), ['ANOMALY']);
});

test('a healthy library check needs both advisory databases', async () => {
  const seen = [];
  const output = await checks.checkLibrary(otherLibrary, async url => {
    seen.push(new URL(url).hostname);
    return url.includes('osv.dev') ? {} : [];
  });
  assert.deepEqual(seen.sort(), ['api.github.com', 'api.osv.dev']);
  assert.deepEqual(output, []);
});

test('a newly found advisory is blocking', async () => {
  const output = await checks.checkLibrary(otherLibrary, async url => url.includes('osv.dev') ?
    { vulns: [{ id: 'GHSA-aaaa-bbbb-cccc', aliases: ['CVE-2099-10000'] }] } : []);
  assert.deepEqual(kinds(output), ['ANOMALY']);
  assert.equal(output[0].blocking, true);
});

const tracked = policy.trackedAdvisories[0];
function advisoryFixture({ modified = tracked.githubUpdatedAt, nvdModified = tracked.nvdLastModified } = {}) {
  return async url => {
    if (url.endsWith(tracked.id)) {
      return { ghsa_id: tracked.id, cve_id: tracked.cve, withdrawn_at: null, updated_at: modified };
    }
    if (url.includes('nist.gov')) {
      return { totalResults: 1, vulnerabilities: [{
        cve: { id: tracked.cve, lastModified: nvdModified, vulnStatus: 'Modified' },
      }] };
    }
    return url.includes('osv.dev') ? {} : [];
  };
}

function reviewedContext() {
  return {
    today: tracked.assessment.assessedOn,
    sourceHashes: new Map(Object.entries(tracked.assessment.sourceSha256)),
    popupFiles: new Set([tracked.assessment.popupFile]),
  };
}

test('an evidence-backed CVE is recorded without repeated failure through the review deadline', async () => {
  const result = await checks.checkLibrary(leafy, advisoryFixture(), {
    ...reviewedContext(), today: tracked.assessment.reviewBy,
  });
  assert.deepEqual(kinds(result), ['KNOWN']);
  assert.equal(result[0].blocking, false);
  assert.ok(result[0].message.includes(tracked.assessment.reviewBy));
});

test('an expired CVE assessment, a changed code path or an additional sink fails closed', async () => {
  const altered = reviewedContext();
  altered.sourceHashes.set(tracked.assessment.popupFile, 'different digest');
  for (const context of [
    { ...reviewedContext(), today: '2027-01-27' },
    altered,
    { ...reviewedContext(), popupFiles: new Set([tracked.assessment.popupFile, 'new-popup.js']) },
    {},
  ]) {
    const result = await checks.checkLibrary(leafy, advisoryFixture(), context);
    assert.deepEqual(kinds(result), ['KNOWN', 'UNVERIFIED']);
    assert.equal(result[1].blocking, true);
  }
});

test('changes to either upstream record require reassessment', async () => {
  for (const updates of [{ modified: 'new update' }, { nvdModified: 'new update' }]) {
    const result = await checks.checkLibrary(leafy, advisoryFixture(updates), reviewedContext());
    assert.deepEqual(kinds(result), ['KNOWN', 'UNVERIFIED']);
  }
});

test('a tracked advisory source outage is blocking', async () => {
  const result = await checks.checkLibrary(leafy, async url => {
    if (url.includes('nist.gov')) throw new Error('mock NVD outage');
    return advisoryFixture()(url);
  }, reviewedContext());
  assert.deepEqual(kinds(result), ['UNVERIFIED']);
  assert.equal(result[0].blocking, true);
});

const reviewedCandidate = tracked.assessment.reviewedCandidate;
const retiredHashes = {
  'map-view.js': '10d8dde5df266f228ea4e0cc597de092b6f1cf38ec1f6477483f5e4b41d1abd9',
  'app.js': '4dc190040c5e170f7a02b04496e7b54dd7cb254745f596d9f3c5d18a257bbc83',
  'index.html': '1c149fccc76488e6748f23e5024dd5faa12edd602a987ddaeca89d28ff913bb7',
};

function candidateContext() {
  return {
    ...reviewedContext(),
    sourceHashes: new Map(Object.entries(reviewedCandidate.sourceSha256)),
  };
}

async function assertAdvisoryBlocked(context, getJson = advisoryFixture()) {
  const result = await checks.checkLibrary(leafy, getJson, context);
  assert.ok(result.some(issue => issue.kind === 'UNVERIFIED' && issue.blocking));
}

test('the approved candidate commit and all three source hashes match the December 31 review', () => {
  assert.deepEqual(reviewedCandidate, {
    commit: '00f89287273438b76a4ba3a82a03a8b611b8c530',
    sourceSha256: {
      'map-view.js': '966142365460099c58a8ab474ee7e4bdf53a0463a20c05dda6808c359f1242ab',
      'app.js': 'f5157152d9e401fff35d44fe49c6cde4d3cc7d08dbd253b92ca944e10fb96c40',
      'index.html': 'fa0c9b8a7650515c9687406cd9d89920c20f839c57b181b84994a8e234cb5333',
    },
  });
});

test('the PR #47 main hashes are pinned and retired or unreviewed sources are rejected', async () => {
  assert.equal(tracked.assessment.assessedOn, '2026-12-31');
  assert.equal(tracked.assessment.reviewBy, '2027-01-26');
  assert.deepEqual(tracked.assessment.sourceSha256, {
    'map-view.js': '2a5095626e617c94b1f32e842c6b7cef74be0484cf1f5e143bd708c8ad7a5aaf',
    'app.js': 'f5157152d9e401fff35d44fe49c6cde4d3cc7d08dbd253b92ca944e10fb96c40',
    'index.html': '534eaf47b9f12541740ee36f135a27d74033ba60df93b83cb95f5464476a9816',
  });
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes: new Map(Object.entries(retiredHashes)) });
  await assertAdvisoryBlocked({ ...reviewedContext(), today: '2026-12-21' });
  for (const file of Object.keys(retiredHashes)) {
    const context = reviewedContext();
    context.sourceHashes.set(file, checks.sourceDigest('unreviewed change to ' + file));
    await assertAdvisoryBlocked(context);
  }
});

test('the retired main from before PR #39 is blocked', async () => {
  const sourceHashes = new Map(Object.entries({
    'map-view.js': '2a5095626e617c94b1f32e842c6b7cef74be0484cf1f5e143bd708c8ad7a5aaf',
    'app.js': 'c4db73b3cf30f22d71b29ce80edd13f1c2b380ab6416976073863615e49c6547',
    'index.html': '0118a8e9999def0da8a9f9408b108d5ae9d2b7d96584684dd72cc725d152624b',
  }));
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes });
});

test('a retired file mixed into either reviewed set is blocked', async () => {
  const retired = {
    'app.js': 'c4db73b3cf30f22d71b29ce80edd13f1c2b380ab6416976073863615e49c6547',
    'index.html': '0118a8e9999def0da8a9f9408b108d5ae9d2b7d96584684dd72cc725d152624b',
  };
  for (const makeContext of [reviewedContext, candidateContext]) {
    for (const [file, digest] of Object.entries(retired)) {
      const context = makeContext();
      context.sourceHashes.set(file, digest);
      await assertAdvisoryBlocked(context);
    }
  }
});

test('the retired main from before PR #36 is blocked', async () => {
  const sourceHashes = new Map(Object.entries({
    'map-view.js': '90943fa2f174b447d514d40cea0b00a6433ed1684a11188eee78c28543c20cf5',
    'app.js': '393ea2c7fd8a08f2ff73f6f0fcd71854f3265ef67acd789cba57a1cd66e80c6a',
    'index.html': 'bb4d0fc8515877903f29345f3b82c68bfcb19c9ff52749bc5e880a38e00a45a5',
  }));
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes });
});

test('the superseded hours notice candidate is blocked', async () => {
  const sourceHashes = new Map(Object.entries({
    'map-view.js': '90943fa2f174b447d514d40cea0b00a6433ed1684a11188eee78c28543c20cf5',
    'app.js': 'fdeb59f330ea66ccdb6711ed63a9f9f589e021eb64ffe621a041348c4151ea0f',
    'index.html': 'e96d2a919b5a5ae5a69415e5110708269c2c59bb239eb695f2941d0cf840ff47',
  }));
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes });
});

test('the retired main from before PR #31 is blocked', async () => {
  const sourceHashes = new Map(Object.entries({
    'map-view.js': '10d8dde5df266f228ea4e0cc597de092b6f1cf38ec1f6477483f5e4b41d1abd9',
    'app.js': '0e553818576ececdff7cc9ba1fbf584b7206d8b68c49c231c68a6d7dfda25b86',
    'index.html': 'eac13abf626c6f6c828c34ff929064a5a9b4628e83c4b5ecfe2ee8b811647fe0',
  }));
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes });
});

test('the retired main from before PR #33 is blocked', async () => {
  const sourceHashes = new Map(Object.entries({
    'map-view.js': '10d8dde5df266f228ea4e0cc597de092b6f1cf38ec1f6477483f5e4b41d1abd9',
    'app.js': 'a83fd8a4f9f44019f933e860e117cd247834f84bb087ad917d75eb3df18f3c54',
    'index.html': '8957064bfc59e4fb3bb10c4e9cb68fe871f11c0d6634cea353f13a182f2cd5d3',
  }));
  await assertAdvisoryBlocked({ ...reviewedContext(), sourceHashes });
});

test('the complete reviewed candidate is accepted through January 26 in Japan', async () => {
  const result = await checks.checkLibrary(leafy, advisoryFixture(), {
    ...candidateContext(), today: '2027-01-26',
  });
  assert.deepEqual(kinds(result), ['KNOWN']);
  assert.equal(result[0].blocking, false);
  assert.match(result[0].message, /2027-01-26/);
});

test('both complete sets are accepted on the assessment date and rejected before it', async () => {
  const start = Date.parse(tracked.assessment.assessedOn);
  const previousDay = new Date(start - 86400000).toISOString().slice(0, 10);
  for (const context of [reviewedContext(), candidateContext()]) {
    const result = await checks.checkLibrary(leafy, advisoryFixture(), context);
    assert.deepEqual(kinds(result), ['KNOWN']);
    assert.equal(result[0].blocking, false);
    await assertAdvisoryBlocked({ ...context, today: previousDay });
  }
});

test('mixing the main and candidate hashes is blocking in either direction', async () => {
  assert.notDeepEqual(tracked.assessment.sourceSha256, reviewedCandidate.sourceSha256);
  for (const [makeContext, other] of [
    [reviewedContext, candidateContext()],
    [candidateContext, reviewedContext()],
  ]) {
    for (const file of ['app.js', 'index.html', 'map-view.js']) {
      const context = makeContext();
      const replacement = other.sourceHashes.get(file);
      // 同じ内容のファイルは入れ替えても同一の組になる。未評価の変更を両方向で拒否させる。
      context.sourceHashes.set(file, replacement === context.sourceHashes.get(file)
        ? checks.sourceDigest('unreviewed change to ' + file) : replacement);
      await assertAdvisoryBlocked(context);
    }
  }
});

test('an unchanged popup file does not permit mixed app and index versions', async t => {
  const file = 'map-view.js';
  const original = reviewedCandidate.sourceSha256[file];
  t.after(() => { reviewedCandidate.sourceSha256[file] = original; });
  reviewedCandidate.sourceSha256[file] = tracked.assessment.sourceSha256[file];
  for (const [context, other] of [[reviewedContext(), candidateContext()], [candidateContext(), reviewedContext()]]) {
    const result = await checks.checkLibrary(leafy, advisoryFixture(), context);
    assert.deepEqual(kinds(result), ['KNOWN']);
    assert.equal(result[0].blocking, false);
    for (const changed of ['app.js', 'index.html', file]) {
      const altered = new Map(context.sourceHashes);
      altered.set(changed, other.sourceHashes.get(changed));
      // 同じ内容か、もう一方の審査済みの組と同一になる場合は、未評価の内容に置き換える。
      if (changed === file || altered.get(changed) === context.sourceHashes.get(changed) ||
          [...altered].every(([name, digest]) => other.sourceHashes.get(name) === digest)) {
        altered.set(changed, checks.sourceDigest('unreviewed ' + changed));
      }
      await assertAdvisoryBlocked({ ...context, sourceHashes: altered });
    }
  }
});

test('each source hash must be present, valid, and reviewed for main and the candidate', async () => {
  for (const makeContext of [reviewedContext, candidateContext]) {
    for (const file of ['app.js', 'index.html', 'map-view.js']) {
      const missing = makeContext();
      missing.sourceHashes.delete(file);
      await assertAdvisoryBlocked(missing);
      for (const digest of ['invalid digest', 'f'.repeat(64)]) {
        const changed = makeContext();
        changed.sourceHashes.set(file, digest);
        await assertAdvisoryBlocked(changed);
      }
    }
  }
});

test('incomplete or malformed candidate policy data does not authorize candidate code', async t => {
  const record = tracked.assessment;
  t.after(() => { record.reviewedCandidate = reviewedCandidate; });
  const { 'index.html': indexHash, ...incomplete } = reviewedCandidate.sourceSha256;
  for (const entry of [
    undefined,
    { ...reviewedCandidate, commit: 'invalid' },
    { ...reviewedCandidate, sourceSha256: incomplete },
    { ...reviewedCandidate, sourceSha256: { ...incomplete, 'index.html': indexHash + '\n' } },
  ]) {
    record.reviewedCandidate = entry;
    await assertAdvisoryBlocked(candidateContext());
  }
});

test('the reviewed candidate still requires an active assessment and unchanged popup use', async () => {
  await assertAdvisoryBlocked({ ...candidateContext(), today: '2027-01-27' });
  await assertAdvisoryBlocked({ ...candidateContext(), popupFiles: new Set() });
  await assertAdvisoryBlocked({ ...candidateContext(), popupFiles: new Set(['map-view.js', 'other.js']) });
});

test('advisory updates or API failures still block the reviewed candidate', async () => {
  for (const updates of [{ modified: 'new update' }, { nvdModified: 'new update' }]) {
    await assertAdvisoryBlocked(candidateContext(), advisoryFixture(updates));
  }
  for (const source of ['api.osv.dev', 'api.github.com/advisories?', tracked.id, 'nist.gov']) {
    await assertAdvisoryBlocked(candidateContext(), async url => {
      if (url.includes(source)) throw new Error('mock advisory outage');
      return advisoryFixture()(url);
    });
  }
});

test('an advisory API outage and malformed response are unverified failures', async () => {
  const output = await checks.checkLibrary(otherLibrary, async url => {
    if (url.includes('osv.dev')) throw new Error('synthetic timeout');
    return { unexpected: true };
  });
  assert.deepEqual(kinds(output), ['UNVERIFIED', 'UNVERIFIED']);
  assert.ok(output.every(issue => issue.blocking));
});

test('certificate validation handles normal, 30-day warning and expiry', () => {
  const day = 86_400_000;
  assert.deepEqual(checks.checkCertificate({ authorized: true, expiresAt: now + 31 * day }, now), []);
  assert.deepEqual(kinds(checks.checkCertificate({ authorized: true, expiresAt: now + 30 * day }, now)), ['ANOMALY']);
  assert.match(checks.checkCertificate({ authorized: true, expiresAt: now }, now)[0].message, /expired/);
  assert.deepEqual(kinds(checks.checkCertificate({ authorized: false, expiresAt: now }, now)), ['UNVERIFIED']);
});

test('bad HTTPS responses never pass the page probe', async () => {
  const result = await inspectPage('/', async url => {
    if (url.startsWith('http:')) return { status: 301, headers: { location: policy.origin + '/' } };
    throw Object.assign(new Error('synthetic expiry'), { code: 'CERT_HAS_EXPIRED' });
  });
  assert.deepEqual(kinds(result), ['ANOMALY']);
  assert.match(result[0].message, /expired/);
});

test('wrong redirect and failed HTTPS connection are kept distinct', async () => {
  const result = await inspectPage('/', async url => {
    if (url.startsWith('http:')) return { status: 301, headers: { location: 'https://elsewhere.invalid/' } };
    throw new Error('synthetic timeout');
  });
  assert.deepEqual(kinds(result), ['ANOMALY', 'UNVERIFIED']);
});

test('known missing headers and invalid configured headers have different severities', () => {
  const result = checks.checkHeaders({
    ...pageHeaders, 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=0',
  }, '/', '2026-12-26');
  assert.ok(result.some(issue => issue.kind === 'ANOMALY'));
  assert.ok(result.some(issue => issue.kind === 'KNOWN' && !issue.blocking));
  assert.equal(result.some(issue => issue.message.includes('x-content-type-options')), false);
});

test('a loss of main protection blocks immediately under the current policy', async () => {
  assert.equal(policy.knownUnprotectedMain, false);
  assert.equal(policy.operationalAssessments.main.reviewBy, '2026-12-22');
  for (const day of ['2026-12-22', '2026-12-23']) {
    const issues = checks.checkBranch({ name: 'main', protected: false }, [], day);
    assert.deepEqual(kinds(issues), ['ANOMALY']);
    assert.equal(issues[0].blocking, true);
  }
  assert.deepEqual(checks.checkBranch({ name: 'main', protected: true },
    [{ type: 'pull_request' }, { type: 'required_status_checks' }]), []);
});

test('public branch status differentiates known absence and unavailable data', async t => {
  // 旧ポリシーの期限切れも引き続き検証する。
  const current = policy.knownUnprotectedMain;
  t.after(() => { policy.knownUnprotectedMain = current; });
  policy.knownUnprotectedMain = true;
  const branch = async url => url.includes('/rules/') ? [] : { name: 'main', protected: false };
  const known = await inspectBranch(branch, '2026-12-08');
  assert.deepEqual(kinds(known), ['KNOWN']);
  assert.deepEqual(kinds(await inspectBranch(branch, '2026-12-23')), ['KNOWN', 'UNVERIFIED']);
  const unavailable = await inspectBranch(async () => { throw new Error('synthetic API failure'); });
  assert.deepEqual(kinds(unavailable), ['UNVERIFIED']);
});

function deploymentFixture(routes, attempts = routes.length || 1) {
  const requests = [];
  let reads = 0;
  let polls = 0;
  const result = checks.waitForDeployment({
    repository: policy.repository, sha, origin: policy.origin, attempts,
    getJson: async url => {
      requests.push(url);
      if (url.includes('/deployments?')) {
        const response = routes[polls++];
        if (response instanceof Error) throw response;
        return response.deployments;
      }
      return routes[reads++].statuses;
    },
    pause: async () => {},
  });
  return { requests, result };
}
const deployed = { id: 1, sha, environment: 'github-pages' };
const status = (state, id = 1) => ({ id, state, environment_url: policy.origin + '/' });

test('only a successful deployment for the exact commit releases the gate', async () => {
  const fixture = deploymentFixture([
    { deployments: [deployed], statuses: [status('in_progress')] },
    { deployments: [deployed], statuses: [status('success', 2), status('in_progress')] },
  ]);
  assert.deepEqual(await fixture.result, []);
  assert.match(fixture.requests[0], new RegExp('sha=' + sha));
  assert.equal(fixture.requests.length, 4);
});

test('failed Pages deployment stays blocked even with an older successful status', async () => {
  const fixture = deploymentFixture([{ deployments: [deployed], statuses: [status('success'), status('failure', 2)] }]);
  const result = await fixture.result;
  assert.deepEqual(kinds(result), ['ANOMALY']);
  assert.equal(result[0].blocking, true);
});

test('a mismatched commit, missing success or GitHub outage never releases the gate', async () => {
  for (const response of [
    { deployments: [{ ...deployed, sha: 'b'.repeat(40) }], statuses: [status('success')] },
    { deployments: [], statuses: [] },
    new Error('synthetic API failure'),
  ]) {
    assert.deepEqual(kinds(await deploymentFixture([response]).result), ['UNVERIFIED']);
  }
});

test('a successful deployment pointing to a different environment URL is not trusted', async () => {
  const fixture = deploymentFixture([{ deployments: [deployed], statuses: [
    { ...status('success'), environment_url: 'https://preview.invalid/' },
  ] }]);
  assert.deepEqual(kinds(await fixture.result), ['UNVERIFIED']);
});

test('regression child processes use Japan time on any runner', () => {
  const files = [];
  const results = runRegressions((executable, args, options) => {
    assert.equal(executable, process.execPath);
    assert.equal(options.env.TZ, 'Asia/Tokyo');
    files.push(args.at(-1));
    return { status: 0 };
  });
  assert.deepEqual(files, policy.regressionTests);
  assert.ok(results.every(result => !result.issue));
});

test('regression failures and crashed tests are reported without child output', () => {
  const output = checks.regressionResults(['verify.cjs', 'verify-closures.cjs', 'verify-analytics.cjs'],
    file => {
      if (file === 'verify.cjs') return { status: 1, stderr: 'synthetic sensitive output' };
      if (file === 'verify-closures.cjs') return { status: null, signal: 'SIGTERM' };
      return { status: 0, stdout: 'PASS 59 analytics checks' };
    });
  assert.deepEqual(kinds(output.slice(0, 2).map(item => item.issue)), ['ANOMALY', 'UNVERIFIED']);
  assert.equal(output[2].count, 59);
  assert.equal(JSON.stringify(output).includes('synthetic sensitive output'), false);
});

test('PR workflow has read access only and production runs after the deployment gate', () => {
  const workflows = path.join(__dirname, '..', 'workflows');
  const pr = readFileSync(path.join(workflows, 'security-pr.yml'), 'utf8');
  const live = readFileSync(path.join(workflows, 'security-production.yml'), 'utf8');
  assert.match(pr, /types: \[opened, synchronize, reopened\]/);
  assert.doesNotMatch(pr, /\b(?:secrets\.|pull_request_target)\b/);
  for (const text of [pr, live]) {
    assert.match(text, /permissions:\s+contents: read/);
    const actions = [...text.matchAll(/uses: ([^\s]+)/g)];
    assert.equal(actions.length, text === pr ? 5 : 2);
    assert.ok(actions.every(([, action]) => /@[a-f0-9]{40}$/.test(action)));
    assert.match(text, /persist-credentials: false/);
  }
  assert.match(live, /cron: '23 0 \* \* 1'/);
  assert.match(live, /workflow_dispatch:/);
  assert.match(live, /if: github.event_name == 'push'\s+run: node .* wait-pages\s+- name:[^\n]*\s+run: node .* production/);
  assert.match(pr, /name: Security pre-merge gate/);
  assert.match(pr, /name: Security regression checks/);
  assert.match(pr, /ref: \$\{\{ github.event.pull_request.base.sha \}\}\s+path: trusted/);
  assert.match(pr, /working-directory: trusted[\s\S]*?run: node \.github\/security\/monitor.cjs gate/);
  assert.match(readFileSync(path.join(workflows, '..', 'CODEOWNERS'), 'utf8'), /^\/\.github\/ @\w/m);
});

test('candidate must be the expected two-parent merge using the checked-out trusted base', () => {
  const base = 'b'.repeat(40);
  const head = 'c'.repeat(40);
  const candidate = path.join(__dirname, 'candidate-fixture');
  const git = (exe, args, options) => {
    assert.equal(exe, 'git');
    if (args[0] === 'cat-file') return 'tree fixture\nparent ' + base + '\nparent ' + head + '\n\nmessage';
    return options.cwd === candidate ? sha : base;
  };
  assert.deepEqual(validateCandidate(candidate, base, sha, head, git), []);
  assert.deepEqual(kinds(validateCandidate(candidate, head, sha, base, git)), ['UNVERIFIED']);
  assert.deepEqual(kinds(validateCandidate(candidate, base, head, sha, git)), ['UNVERIFIED']);
  assert.deepEqual(kinds(validateCandidate(candidate, base, sha, 'd'.repeat(40), git)), ['UNVERIFIED']);
});

test('a missing, disabled, stale or unsuccessful weekly monitor is distinguishable', async () => {
  const run = { status: 'completed', conclusion: 'success', created_at: '2026-12-07T00:23:00Z' };
  const fixture = (state, workflow_runs) => async url => url.includes('/runs?') ?
    { workflow_runs } : { state };
  assert.deepEqual(await inspectWorkflowHealth(fixture('active', [run]), now), []);
  assert.deepEqual(kinds(await inspectWorkflowHealth(fixture('disabled_inactivity', [run]), now)), ['ANOMALY']);
  assert.deepEqual(kinds(await inspectWorkflowHealth(fixture('active', []), now)), ['UNVERIFIED']);
  assert.deepEqual(kinds(await inspectWorkflowHealth(fixture('active', [run]), now + 10 * 86_400_000)), ['ANOMALY']);
  assert.deepEqual(kinds(await inspectWorkflowHealth(fixture('active', [{ ...run, conclusion: 'failure' }]), now)),
    ['UNVERIFIED']);
});
