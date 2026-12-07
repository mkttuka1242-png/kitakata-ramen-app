'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const { readFileSync, lstatSync, appendFileSync } = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const policy = require('./policy.json');
const checks = require('./checks.cjs');

const root = path.join(__dirname, '..', '..');
const api = 'https://api.github.com/repos/' + policy.repository;
const byteLimit = 4 * 1024 * 1024;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function request(url, { method = 'GET', body } = {}) {
  const target = new URL(url);
  const client = target.protocol === 'https:' ? https : http;
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const headers = { 'User-Agent': 'Kitakata-Ramen-95-Security-Monitor', 'Cache-Control': 'no-cache' };
  if (target.hostname === 'api.github.com') {
    headers.Accept = 'application/vnd.github+json';
    headers['X-GitHub-Api-Version'] = '2022-11-28';
  }
  if (payload) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload);
  }
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(10000);
    const req = client.request(target, { method, headers, signal, rejectUnauthorized: true }, res => {
      const socket = res.socket;
      const leaf = socket.encrypted ? socket.getPeerCertificate() : null;
      const certificate = leaf ? { authorized: socket.authorized, expiresAt: Date.parse(leaf.valid_to) } : null;
      const parts = [];
      let size = 0;
      res.on('data', part => {
        size += part.length;
        if (size > byteLimit) {
          const error = new Error('Response size limit exceeded');
          reject(error);
          res.destroy(error);
        } else parts.push(part);
      });
      res.on('error', reject);
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers, certificate, body: Buffer.concat(parts).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function getJson(url, options) {
  const response = await request(url, options);
  if (response.status !== 200) throw new Error('Remote API returned an unsuccessful response');
  return JSON.parse(response.body);
}

function repositoryFiles(directory) {
  // The index covers committed and staged files. Include new files for local development verification.
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: directory, encoding: 'utf8', maxBuffer: byteLimit })
    .split('\0').filter(Boolean);
}

function safePathLabel(file) {
  const fileName = file.split('/').at(-1);
  if (checks.scanSecrets(file, file).length || !/^[\w./-]+$/.test(file) || fileName.length > 64) {
    return 'a repository file';
  }
  return file;
}

function isSiteSource(file) {
  return !file.startsWith('.') && /\.(?:html|[cm]?js|css)$/i.test(file) &&
    !policy.regressionTests.includes(file);
}

async function inspectSource(directory = root) {
  const issues = [];
  const libraries = new Map();
  const sourceHashes = new Map();
  const popupFiles = new Set();
  for (const file of new Set(repositoryFiles(directory))) {
    const label = safePathLabel(file);
    let buffer;
    try {
      const absolute = path.join(directory, file);
      const fileInfo = lstatSync(absolute);
      if (!fileInfo.isFile() || fileInfo.size > byteLimit) throw new Error('Unsupported source file');
      buffer = readFileSync(absolute);
    } catch {
      issues.push(checks.findings.unverified('File could not be inspected: ' + label));
      continue;
    }
    const binary = buffer.includes(0);
    const text = binary ? '' : buffer.toString('utf8');
    const results = checks.scanSecrets(file, text);
    if (binary && isSiteSource(file)) results.push(checks.findings.unverified('Site source is not readable text'));
    if (isSiteSource(file)) {
      results.push(...checks.scanOrigins(file, text));
      sourceHashes.set(file, checks.sourceDigest(text));
      if (/\b(?:bindPopup|bindTooltip|setPopupContent|setTooltipContent|openPopup|openTooltip)\b/.test(text)) {
        popupFiles.add(file);
      }
    }
    if (isSiteSource(file) && /\.html$/i.test(file)) {
      const inventory = checks.libraryInventory(text);
      results.push(...inventory.issues);
      for (const entry of inventory.libraries) libraries.set(entry.name + '@' + entry.version, entry);
    }
    for (const result of results) issues.push({ ...result, message: label + ': ' + result.message });
  }
  const context = { sourceHashes, popupFiles };
  const advisoryResults = await Promise.all(Array.from(libraries.values(), library =>
    checks.checkLibrary(library, getJson, context)));
  return [...issues, ...advisoryResults.flat()];
}

function validateCandidate(directory, base, merge, head, git = execFileSync) {
  if (!directory || ![base, merge, head].every(value => /^[a-f0-9]{40}$/.test(value ?? ''))) {
    return [checks.findings.unverified('Required pull request revision metadata is missing')];
  }
  try {
    const readGit = (cwd, ...argv) => git('git', argv, { cwd, encoding: 'utf8', maxBuffer: byteLimit }).trim();
    const trusted = readGit(root, 'rev-parse', 'HEAD');
    const candidate = readGit(directory, 'rev-parse', 'HEAD');
    const metadata = readGit(directory, 'cat-file', 'commit', merge).split('\n\n', 1)[0];
    const parents = metadata.split('\n').filter(line => line.startsWith('parent ')).map(line => line.slice(7));
    if (trusted !== base || candidate !== merge || parents.length !== 2 || parents[0] !== base || parents[1] !== head) {
      return [checks.findings.unverified('The trusted base and candidate merge did not match pull request revisions')];
    }
    return [];
  } catch {
    return [checks.findings.unverified('The pull request revision metadata could not be read')];
  }
}

function runRegressions(spawn = spawnSync) {
  return checks.regressionResults(policy.regressionTests, file =>
    spawn(process.execPath, [...process.execArgv, file], {
      cwd: root, encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024, windowsHide: true,
      // The existing browser fixtures construct local date literals in Japan time.
      env: { ...process.env, TZ: 'Asia/Tokyo' },
    }));
}

async function inspectPage(pagePath, probe = request) {
  const secureUrl = policy.origin + pagePath;
  const [redirect, secure] = await Promise.allSettled([
    probe(secureUrl.replace(/^https:/, 'http:')), probe(secureUrl),
  ]);
  const issues = [];
  if (redirect.status === 'fulfilled') issues.push(...checks.checkRedirect(redirect.value, secureUrl));
  else issues.push(checks.findings.unverified('Could not check HTTP redirect at ' + pagePath));
  if (secure.status === 'rejected') {
    if (secure.reason?.code === 'CERT_HAS_EXPIRED') {
      issues.push(checks.findings.anomaly('TLS certificate is expired'));
    } else if (['ERR_TLS_CERT_ALTNAME_INVALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'CERT_NOT_YET_VALID',
      'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT'].includes(secure.reason?.code)) {
      issues.push(checks.findings.anomaly('TLS certificate verification failed at ' + pagePath));
    } else issues.push(checks.findings.unverified('Could not check HTTPS response at ' + pagePath));
    return issues;
  }
  if (secure.value.status !== 200) {
    issues.push(checks.findings.anomaly('HTTPS request was unsuccessful at ' + pagePath));
  } else {
    issues.push(...checks.checkHeaders(secure.value.headers, pagePath));
  }
  issues.push(...checks.checkCertificate(secure.value.certificate));
  return issues;
}

async function inspectBranch(fetchJson = getJson, today) {
  try {
    const [branch, rules] = await Promise.all([
      fetchJson(api + '/branches/main'), fetchJson(api + '/rules/branches/main'),
    ]);
    return checks.checkBranch(branch, rules, today);
  } catch {
    return [checks.findings.unverified('Could not check the public main protection APIs')];
  }
}

async function inspectWorkflowHealth(fetchJson = getJson, now = Date.now()) {
  const productionWorkflow = api + '/actions/workflows/security-production.yml';
  try {
    const workflow = await fetchJson(productionWorkflow);
    if (typeof workflow?.state !== 'string') {
      return [checks.findings.unverified('Production monitoring workflow state is unavailable')];
    }
    if (workflow.state !== 'active') return [checks.findings.anomaly('Production monitoring workflow is not active')];
    const response = await fetchJson(productionWorkflow + '/runs?event=schedule&branch=main&per_page=1');
    if (!Array.isArray(response?.workflow_runs)) {
      return [checks.findings.unverified('Scheduled monitoring run history is unavailable')];
    }
    const latest = response.workflow_runs[0];
    if (!latest) return [checks.findings.unverified('No scheduled production monitoring run has been recorded')];
    const createdAt = Date.parse(latest.created_at);
    if (!Number.isFinite(createdAt) || createdAt > now) {
      return [checks.findings.unverified('Scheduled monitoring run time could not be verified')];
    }
    if (now - createdAt > 9 * 86_400_000) {
      return [checks.findings.anomaly('Production monitoring has not run on schedule for more than nine days')];
    }
    if (latest.status !== 'completed' || latest.conclusion !== 'success') {
      return [checks.findings.unverified('The most recent scheduled monitoring run is not a verified success')];
    }
    return [];
  } catch {
    return [checks.findings.unverified('Could not check the public Actions workflow health APIs')];
  }
}

async function inspectDeploymentContent() {
  const sha = process.env.GITHUB_SHA ?? '';
  if (!/^[a-f0-9]{40}$/i.test(sha)) {
    return [checks.findings.unverified('Missing valid commit SHA for deployed content comparison')];
  }
  try {
    const expected = execFileSync('git', ['show', sha + ':index.html'],
      { cwd: root, encoding: 'utf8', maxBuffer: byteLimit });
    const url = policy.origin + '/?security-check=' + sha;
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await request(url);
      if (response.status !== 200) return [checks.findings.anomaly('Published index could not be retrieved')];
      if (response.body.replace(/\r\n/g, '\n') === expected.replace(/\r\n/g, '\n')) return [];
      if (attempt < 5) await delay(5000);
    }
    return [checks.findings.anomaly('Published index differs from the index at the deployed commit')];
  } catch {
    return [checks.findings.unverified('Could not compare the deployed index and target commit')];
  }
}

function report(title, results, notes = []) {
  const unique = Array.from(new Map(results.map(item => [item.kind + ' ' + item.message, item])).values());
  const failed = unique.some(item => item.blocking);
  const lines = [title, ...notes,
    ...unique.map(item => '[' + item.kind + '] ' + item.message),
    failed ? 'Result: action required.' : unique.length ? 'Result: known findings recorded.' : 'Result: checks passed.'];
  for (const line of lines) console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n\n', 'utf8');
  }
  return failed ? 1 : 0;
}

async function main(mode) {
  if (mode === 'wait-pages') {
    const issues = await checks.waitForDeployment({
      repository: policy.repository, sha: process.env.GITHUB_SHA, origin: policy.origin, getJson, pause: delay,
    });
    return report('GitHub Pages deployment for the target commit', issues);
  }
  if (mode === 'production') {
    const jobs = [...policy.paths.map(pagePath => inspectPage(pagePath)), inspectBranch()];
    if (process.env.GITHUB_EVENT_NAME === 'push') jobs.push(inspectDeploymentContent());
    return report('Production security monitoring', (await Promise.all(jobs)).flat(), [
      'Scope: public branch protection signals. Private Actions settings and bypass details were not queried.',
    ]);
  }
  if (mode === 'health') return report('Production monitoring health', await inspectWorkflowHealth());
  if (mode === 'regressions') {
    const regressions = runRegressions();
    const notes = regressions.filter(item => !item.issue)
      .map(item => item.file + ' passed' + (item.count === null ? '.' : ' (' + item.count + ' checks).'));
    return report('Regression checks', regressions.flatMap(item => item.issue ? [item.issue] : []), notes);
  }
  if (mode === 'gate' || mode === 'source') {
    const directory = mode === 'gate' ? process.env.SECURITY_CANDIDATE_ROOT : root;
    if (mode === 'gate') {
      const issues = validateCandidate(directory, process.env.SECURITY_BASE_SHA,
        process.env.SECURITY_MERGE_SHA, process.env.SECURITY_HEAD_SHA);
      if (issues.length) return report('Pre-merge security gate', issues);
    }
    try {
      return report(mode === 'gate' ? 'Pre-merge security gate (base-branch policy)' : 'Source security monitoring',
        await inspectSource(directory));
    } catch {
      return report('Source security checks', [checks.findings.unverified('Source inspection could not be completed')]);
    }
  }
  return report('Security monitoring', [checks.findings.unverified('Unknown monitoring mode')]);
}

if (require.main === module) {
  main(process.argv[2]).then(code => { process.exitCode = code; }).catch(() => {
    console.error('[UNVERIFIED] A security check could not be completed.');
    process.exitCode = 1;
  });
}

module.exports = { inspectPage, inspectBranch, inspectWorkflowHealth, validateCandidate, runRegressions, report };
