import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const desktop = resolve(import.meta.dirname, '..');
const run = spawnSync(process.execPath, ['vendor/sigrid/bin/sigrid-check.mjs', 'src', '--json'], {
  cwd: desktop, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
});
if (run.error) throw run.error;
if (!run.stdout?.trim()) throw new Error(run.stderr?.trim() || 'Sigrid did not produce an audit report');
const report = JSON.parse(run.stdout);
if (!Array.isArray(report.findings)) throw new Error('Invalid Sigrid audit report');

// Grandfather only the exact existing class declarations, independent of line-number churn. The
// stock checker reports one own-class finding per stylesheet, so this also forbids new stylesheets.
const legacy = JSON.parse(readFileSync(join(desktop, 'sigrid-legacy-style.json'), 'utf8'));
const lines = new Map();
let inherited = 0;
const errors = report.findings.filter((finding) => {
  if (finding.known || !['error', 'warning'].includes(finding.severity)) return false;
  if (finding.rule !== 'own-class') return true;
  const file = finding.file.replaceAll('\\', '/');
  const allowances = legacy[file];
  if (!allowances) return true;
  let fingerprint = 'stylesheet';
  if (!/\.(css|scss|sass|less)$/.test(file)) {
    if (!lines.has(file)) lines.set(file, readFileSync(join(desktop, 'src', file), 'utf8').split(/\r?\n/));
    const line = lines.get(file)[finding.line - 1]?.trim();
    if (!line) return true;
    fingerprint = createHash('sha256').update(line).digest('hex').slice(0, 24);
  }
  const index = allowances.indexOf(fingerprint);
  if (index < 0) return true;
  allowances.splice(index, 1);
  inherited += 1;
  return false;
});

for (const finding of errors) console.error(`${finding.file}:${finding.line}:${finding.column} ${finding.rule} ${finding.message}`);
console.log(`Sigrid: ${errors.length} new or unapproved findings, ${inherited} existing own-class findings`);
if (errors.length || (run.status !== 0 && !inherited)) process.exitCode = 1;
