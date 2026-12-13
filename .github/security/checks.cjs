'use strict';

const { createHash } = require('node:crypto');
const policy = require('./policy.json');

const findings = {
  known: (message, blocking = false) => ({ kind: 'KNOWN', blocking, message }),
  anomaly: message => ({ kind: 'ANOMALY', blocking: true, message }),
  unverified: message => ({ kind: 'UNVERIFIED', blocking: true, message }),
};

const secretRules = [
  ['private key', /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----/],
  ['GitHub credential', /\b(?:gh[pousr]_[a-z0-9]{25,}|github_pat_[a-z0-9_]{20,})\b/i],
  ['cloud credential', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[A-Za-z0-9_-]{35}\b/],
  ['API credential', /\b(?:sk-(?:proj-)?[a-z0-9_-]{24,}|xox[baprs]-[a-z0-9-]{12,})\b/i],
  ['URL credentials', /\b(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^/\s:'"]+:[^/\s@'"]+@/i],
  ['credential assignment', /\b(?:api[_-]?key|password|passwd|client[_-]?secret|access[_-]?token|auth[_-]?token|secret[_-]?key)['"]?\s*[:=]\s*(?:['"][^'"\s]{6,}['"]|[A-Za-z0-9_+./=@-]{8,}(?=\s*(?:#|$)))/i],
  ['non-public document URL', /\b(?:drive\.google\.com\/(?:drive\/|file\/|open\?|uc\?|drive\/folders\/)|docs\.google\.com\/(?:spreadsheets|document|presentation)\/d\/)/i],
  ['internal record identifier', /\bHOM-\d{8}-\d+\b/],
];

function scanSecrets(path, text) {
  const result = [];
  if (/(?:^|\/)\.env(?:$|\.(?!example$|sample$|template$))|\.(?:pfx|p12|key)$/i.test(path)) {
    result.push(findings.anomaly('Possible credential-bearing file'));
  }
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    for (const [type, pattern] of secretRules) {
      if (pattern.test(lines[index])) {
        result.push(findings.anomaly(type + ' at line ' + (index + 1)));
      }
    }
  }
  return result;
}

function scanOrigins(path, text) {
  const allowed = new Set([policy.origin, ...(policy.externalOrigins[path] ?? [])]);
  const seen = new Set();
  const references = /(?:\b(?:https?|wss?):|(?<=["'(=\s]))\/\/[^\s"'<>)}\x60,;]+/gi;
  for (const match of text.matchAll(references)) {
    try {
      const url = new URL(match[0], policy.origin);
      if (allowed.has(url.origin) || seen.has(url.origin)) continue;
      seen.add(url.origin);
    } catch {
      return [findings.unverified('A network URL literal could not be parsed')];
    }
  }
  return seen.size ? [findings.anomaly(seen.size + ' unapproved network origin(s)')] : [];
}

function libraryInventory(html) {
  const inventory = new Map();
  const issues = [];
  const tags = /<(?:link|script)\b[^>]*?\s(?:href|src)\s*=\s*["']((?:https?:)?\/\/[^"']+)["']/gi;
  for (const [, source] of html.matchAll(tags)) {
    const url = new URL(source, policy.origin);
    if (url.origin === policy.origin) continue;
    const pinned = /^\/([a-z0-9.-]+)@(\d+\.\d+\.\d+)\/(.+)$/.exec(url.pathname);
    const [name, version, asset] = pinned?.slice(1) ?? [];
    if (url.origin !== 'https://unpkg.com' || url.search || url.hash ||
        !Object.hasOwn(policy.cdnAssets, name) || !policy.cdnAssets[name].includes(asset)) {
      issues.push(findings.anomaly('External script or stylesheet is not a recognized pinned CDN asset'));
      continue;
    }
    if (!inventory.has(name)) inventory.set(name, new Set());
    inventory.get(name).add(version);
  }
  return {
    libraries: Array.from(inventory).flatMap(([name, versions]) =>
      Array.from(versions, version => ({ name, version }))),
    issues,
  };
}

function compareVersions(version, limit) {
  const digits = version.split('.').map(Number);
  const maximum = limit.split('.').map(Number);
  for (let i = 0; i < digits.length; i++) {
    if (digits[i] !== maximum[i]) return digits[i] - maximum[i];
  }
  return 0;
}

function jsonArray(body, name) {
  if (!Array.isArray(body)) throw new Error(name);
  return body;
}

const advisoryId = id => typeof id === 'string' && /^(?:GHSA-[a-z0-9-]+|CVE-\d{4}-\d+|[A-Z]+-\d[\w-]*)$/.test(id);

function sourceDigest(text) {
  return createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
}

function jstDate() {
  return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}

function currentAssessment(record, today) {
  const isDate = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const millis = Date.parse(value);
    return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 10) === value;
  };
  return Boolean(record?.impact && record.response && isDate(record.assessedOn) &&
    isDate(record.reviewBy) && record.assessedOn <= today && today <= record.reviewBy);
}

function knownOperationalFinding(findingsList, message, record, today) {
  if (currentAssessment(record, today)) {
    findingsList.push(findings.known(message + ' (review by ' + record.reviewBy + ')'));
  } else {
    findingsList.push(findings.known(message), findings.unverified(message + ': reassessment required'));
  }
}

function matchesReviewedSource(hashes, files, sourceHashes) {
  if (!hashes || Object.keys(hashes).length !== files.length) return false;
  return files.every(file => {
    const sha = hashes[file];
    return typeof sha === 'string' && sha.length === 64 && /^[a-f0-9]+$/.test(sha) &&
      sourceHashes?.get(file) === sha;
  });
}

function evaluateKnownAdvisory(advisory, library, context, stillCurrent) {
  const label = library.name + '@' + library.version + ' ' + advisory.cve + ' (' + advisory.id + ')';
  const record = advisory.assessment;
  const today = context.today ?? jstDate();
  const complete = currentAssessment(record, today);
  const samePopup = complete && context.popupFiles?.size === 1 && context.popupFiles.has(record.popupFile);
  const files = ['app.js', 'index.html', record?.popupFile];
  const candidate = record?.reviewedCandidate;
  const retainedCode = matchesReviewedSource(record?.sourceSha256, files, context.sourceHashes);
  const reviewedCandidate = typeof candidate?.commit === 'string' && candidate.commit.length === 40 &&
    /^[a-f0-9]+$/.test(candidate.commit) && matchesReviewedSource(candidate.sourceSha256, files, context.sourceHashes);
  if (!complete || !stillCurrent || record.version !== library.version || !samePopup || (!retainedCode && !reviewedCandidate)) {
    return [
      findings.known(label),
      findings.unverified(label + ' requires reassessment (assessment, deadline, advisory or code changed)'),
    ];
  }
  return [findings.known(label + ' reviewed for this site through ' + record.reviewBy)];
}

async function checkLibrary(library, getJson, context = {}) {
  const { name, version } = library;
  const label = name + '@' + version;
  const advisories = policy.trackedAdvisories.filter(advisory =>
    advisory.package === name && compareVersions(version, advisory.upTo) <= 0);
  const issues = [];
  const observed = new Map();
  const resolved = new Map();
  const tasks = [
    ['OSV', async () => {
      const body = await getJson('https://api.osv.dev/v1/query', {
        method: 'POST', body: { version, package: { name, ecosystem: 'npm' } },
      });
      if (!body || Array.isArray(body) || typeof body !== 'object' ||
          Object.keys(body).some(key => key !== 'vulns')) throw new Error('Invalid OSV response');
      const items = Object.hasOwn(body, 'vulns') ? jsonArray(body.vulns, 'Invalid OSV advisories') : [];
      return items.map(({ id, aliases = [], withdrawn }) => ({ id, aliases, withdrawn }));
    }],
    ['GitHub Advisory Database', async () => {
      const query = new URLSearchParams({ ecosystem: 'npm', affects: label, per_page: '100' });
      const items = jsonArray(await getJson('https://api.github.com/advisories?' + query), 'Invalid GitHub advisories');
      if (items.length >= 100) throw new Error('Advisory result limit reached');
      return items.map(item => ({ id: item.ghsa_id, aliases: item.cve_id ? [item.cve_id] : [],
        withdrawn: item.withdrawn_at }));
    }],
    ...advisories.map(advisory => [advisory.id, async () => {
      const item = await getJson('https://api.github.com/advisories/' + advisory.id);
      if (item?.ghsa_id !== advisory.id || item.cve_id !== advisory.cve || !Object.hasOwn(item, 'withdrawn_at')) {
        throw new Error('Tracked advisory could not be verified');
      }
      if (typeof item.updated_at !== 'string') throw new Error('Tracked advisory timestamp missing');
      const query = new URLSearchParams({ cveId: advisory.cve });
      const nvd = await getJson('https://services.nvd.nist.gov/rest/json/cves/2.0?' + query);
      const record = nvd?.vulnerabilities?.[0]?.cve;
      if (nvd?.totalResults !== 1 || record?.id !== advisory.cve || typeof record.lastModified !== 'string' ||
          typeof record.vulnStatus !== 'string') {
        throw new Error('Tracked NVD record could not be verified');
      }
      resolved.set(advisory.id, {
        active: !item.withdrawn_at,
        unchanged: item.updated_at === advisory.githubUpdatedAt && record.lastModified === advisory.nvdLastModified &&
          !['Rejected', 'Withdrawn'].includes(record.vulnStatus),
      });
      return [{ id: advisory.id, aliases: [advisory.cve], withdrawn: item.withdrawn_at }];
    }]),
  ];
  const responses = await Promise.allSettled(tasks.map(([, query]) => query()));
  responses.forEach((result, index) => {
    const source = tasks[index][0];
    if (result.status === 'rejected' ||
        result.value.some(item => !advisoryId(item.id) || !Array.isArray(item.aliases) ||
          item.aliases.some(alias => !advisoryId(alias)))) {
      issues.push(findings.unverified(label + ' advisory lookup failed (' + source + ')'));
      return;
    }
    for (const item of result.value) {
      if (item.withdrawn) continue;
      const known = advisories.find(advisory =>
        [item.id, ...item.aliases].some(id => id === advisory.id || id === advisory.cve));
      if (known) {
        const assessment = resolved.get(known.id);
        observed.set(known.id, evaluateKnownAdvisory(known, library, context,
          assessment?.active && assessment.unchanged));
      } else {
        const key = item.aliases.find(id => id.startsWith('CVE-')) ?? item.id;
        observed.set(key, findings.anomaly(label + ' ' + key));
      }
    }
  });
  for (const advisory of advisories) {
    const resolvedAdvisory = resolved.get(advisory.id);
    if (resolvedAdvisory && (!resolvedAdvisory.active || !resolvedAdvisory.unchanged) && !observed.has(advisory.id)) {
      observed.set(advisory.id, evaluateKnownAdvisory(advisory, library, context, false));
    }
  }
  return [...issues, ...Array.from(observed.values()).flat()];
}

function checkCertificate(certificate, now = Date.now()) {
  if (!certificate?.authorized || !Number.isFinite(certificate.expiresAt)) {
    return [findings.unverified('TLS certificate trust, host name or expiration could not be verified')];
  }
  const days = (certificate.expiresAt - now) / 86_400_000;
  if (days <= 0) return [findings.anomaly('TLS certificate is expired')];
  if (days <= policy.certificateWarningDays) {
    return [findings.anomaly('TLS certificate expires within ' + policy.certificateWarningDays + ' days')];
  }
  return [];
}

function checkRedirect(response, expected) {
  if (![301, 302, 307, 308].includes(response.status)) {
    return [findings.anomaly('HTTP must redirect to the HTTPS URL for the same path')];
  }
  let target;
  try { target = new URL(response.headers.location); }
  catch { return [findings.anomaly('HTTP redirect has no valid absolute URL')]; }
  return target.href === expected ? [] : [findings.anomaly('HTTP redirects to an unexpected URL')];
}

function checkHeaders(headers, path, today = jstDate()) {
  const issues = [];
  const required = [
    'strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options',
    'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy',
    'cross-origin-embedder-policy',
  ];
  if (policy.paths.includes(path) && !/^text\/html(?:\s*;|$)/i.test(headers['content-type'] ?? '')) {
    issues.push(findings.anomaly('Unexpected Content-Type at ' + path));
  }
  for (const header of required) {
    if (headers[header]) continue;
    const message = header + ' is absent at ' + path;
    if (policy.knownMissingHeaders.includes(header)) {
      knownOperationalFinding(issues, message, policy.operationalAssessments.headers, today);
    } else issues.push(findings.anomaly(message));
  }
  if (headers['strict-transport-security'] &&
      !/(?:^|;)\s*max-age\s*=\s*[1-9]\d*\b/i.test(headers['strict-transport-security'])) {
    issues.push(findings.anomaly('HSTS does not enforce a positive max-age at ' + path));
  }
  if (headers['x-content-type-options'] && headers['x-content-type-options'].trim().toLowerCase() !== 'nosniff') {
    issues.push(findings.anomaly('Unexpected X-Content-Type-Options value at ' + path));
  }
  return issues;
}

function checkBranch(branch, rules, today = jstDate()) {
  if (branch?.name !== 'main' || typeof branch.protected !== 'boolean' || !Array.isArray(rules) ||
      rules.some(rule => typeof rule?.type !== 'string')) {
    return [findings.unverified('Public main protection API returned an unexpected response')];
  }
  if (!branch.protected && rules.length === 0 && policy.knownUnprotectedMain) {
    const issues = [];
    knownOperationalFinding(issues, 'main has no effective protection or branch rules',
      policy.operationalAssessments.main, today);
    return issues;
  }
  if (!branch.protected && rules.length === 0) return [findings.anomaly('main protection is disabled')];
  return [];
}

async function waitForDeployment({ repository, sha, origin, getJson, pause, attempts = 30, delay = 20000 }) {
  if (!/^[a-f0-9]{40}$/i.test(sha ?? '')) {
    return [findings.unverified('Missing valid commit SHA for the Pages deployment')];
  }
  const base = 'https://api.github.com/repos/' + repository;
  const query = new URLSearchParams({ environment: 'github-pages', sha, per_page: '20' });
  let validResponse = false;
  let lastReadFailed = false;
  for (let i = 0; i < attempts; i++) {
    try {
      const deployments = jsonArray(await getJson(base + '/deployments?' + query), 'Invalid deployments');
      if (deployments.some(deploy => deploy.sha !== sha || deploy.environment !== 'github-pages' ||
        !Number.isSafeInteger(deploy.id))) throw new Error('Unexpected deployment');
      if (deployments.length) {
        const latest = deployments.reduce((a, b) => a.id > b.id ? a : b);
        const states = jsonArray(await getJson(base + '/deployments/' + latest.id + '/statuses'), 'Invalid statuses');
        if (states.some(status => !Number.isSafeInteger(status.id) || typeof status.state !== 'string')) {
          throw new Error('Unexpected deployment status');
        }
        const recent = states.reduce((a, b) => !a || b.id > a.id ? b : a, null);
        if (recent?.state === 'success') {
          if (recent.environment_url !== origin + '/' && recent.environment_url !== origin) {
            return [findings.unverified('The successful deployment does not identify the expected production URL')];
          }
          return [];
        }
        if (['failure', 'error', 'inactive'].includes(recent?.state)) {
          return [findings.anomaly('The github-pages deployment did not succeed for the target commit')];
        }
        if (recent && !['queued', 'pending', 'in_progress', 'waiting'].includes(recent.state)) {
          throw new Error('Unknown deployment state');
        }
      }
      validResponse = true;
      lastReadFailed = false;
    } catch {
      lastReadFailed = true;
    }
    if (i + 1 < attempts) await pause(delay);
  }
  if (!validResponse || lastReadFailed) {
    return [findings.unverified('GitHub deployment status could not be verified')];
  }
  return [findings.unverified('No successful github-pages deployment appeared for the target commit before timeout')];
}

function regressionResults(suite, runTest) {
  return suite.map(file => {
    const outcome = runTest(file);
    if (outcome.error || outcome.signal || typeof outcome.status !== 'number') {
      return { file, issue: findings.unverified('Test execution could not be completed: ' + file) };
    }
    if (outcome.status !== 0) {
      return { file, issue: findings.anomaly('Regression test failed: ' + file) };
    }
    const count = /^PASS (\d+)\b/m.exec(outcome.stdout ?? '');
    return { file, count: count ? Number(count[1]) : null };
  });
}

module.exports = { findings, scanSecrets, scanOrigins, libraryInventory, checkLibrary, sourceDigest, checkCertificate, checkRedirect,
  checkHeaders, checkBranch, waitForDeployment, regressionResults };
