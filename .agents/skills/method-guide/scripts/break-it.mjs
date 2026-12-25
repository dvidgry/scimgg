#!/usr/bin/env node
/**
 * Checks that tests notice when a rule is taken out of a source file.
 *
 *   node .agents/skills/method-guide/scripts/break-it.mjs config.json      (from the repo root)
 *
 * {
 *   "source": "src/encounters/yamaP3/godflyAutoplay.ts",
 *   "test": "src/encounters/yamaP3/__tests__/godflyGuide.test.ts",
 *   "import": "../godflyAutoplay",             how the test imports the source
 *   "filter": "auto mode",                     optional: vitest -t
 *   "breaks": [{ "name": "no rests", "find": "REST_AT_HP = 90", "replace": "REST_AT_HP = -1" }]
 * }
 *
 * Each `find` must occur exactly once. Nothing is edited: every break gets its own copy of the source and
 * the test beside the originals (`zzbreak*`), all run at once, and the copies are removed at the end. A
 * break only reaches code the test imports through `import`. Exits 1 if one survives or the baseline fails.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const configPath = process.argv[2];
if (!configPath) {
  console.error('Usage: break-it.mjs <config.json>');
  process.exit(2);
}
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const source = readFileSync(config.source, 'utf8');
const test = readFileSync(config.test, 'utf8');

const count = (text, part) => text.split(part).length - 1;
const importOf = (specifier) => `from '${specifier}'`;
if (count(test, importOf(config.import)) !== 1) {
  console.error(`The test must import ${config.import} exactly once`);
  process.exit(2);
}
for (const { name, find, replace } of config.breaks) {
  const found = count(source, find);
  if (found !== 1 || find === replace) {
    console.error(`"${name}": its text occurs ${found} times, and must occur once and change`);
    process.exit(2);
  }
}

const runs = [{ name: 'baseline' }, ...config.breaks];
const extension = path.extname(config.source);
const files = runs.map((_, index) => ({
  source: path.join(path.dirname(config.source), `zzbreak${index}${extension}`),
  test: path.join(path.dirname(config.test), `zzbreak${index}.test${path.extname(config.test)}`),
}));
const taken = files.flatMap((file) => [file.source, file.test]).filter((file) => existsSync(file));
if (taken.length > 0) {
  console.error(`Left over from another run, or in use by one: ${taken.join(', ')}`);
  process.exit(2);
}

const reportDir = mkdtempSync(path.join(tmpdir(), 'break-it-'));
const report = path.join(reportDir, 'report.json');
const cleanUp = () => {
  for (const file of files) {
    rmSync(file.source, { force: true });
    rmSync(file.test, { force: true });
  }
  rmSync(reportDir, { recursive: true, force: true });
};
process.on('exit', cleanUp);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(130));

const importDir = path.posix.dirname(config.import);
runs.forEach(({ find, replace }, index) => {
  // A function, so `$` in the replacement is taken as written.
  writeFileSync(files[index].source, find === undefined ? source : source.replace(find, () => replace));
  const copy = `${importDir}/zzbreak${index}`;
  writeFileSync(
    files[index].test,
    test.replace(importOf(config.import), () => importOf(copy)),
  );
});

const args = ['vitest', 'run', ...files.map((file) => file.test), '--maxWorkers=6', '--testTimeout=60000'];
args.push('--reporter=json', `--outputFile=${report}`);
if (config.filter) args.push('-t', config.filter);
const vitest = spawnSync('npx', args, { encoding: 'utf8' });
if (!existsSync(report)) {
  console.error(vitest.stdout, vitest.stderr);
  process.exit(2);
}

const { testResults } = JSON.parse(readFileSync(report, 'utf8'));
let failed = false;
runs.forEach(({ name }, index) => {
  const result = testResults.find((file) => path.basename(file.name) === path.basename(files[index].test));
  const ran = result?.assertionResults.filter(({ status }) => status === 'passed' || status === 'failed') ?? [];
  const failures = ran.filter(({ status }) => status === 'failed').map(({ title }) => title);
  let verdict;
  if (ran.length === 0) verdict = `NO TESTS RAN ${result?.message ?? ''}`;
  else if (index === 0) verdict = failures.length === 0 ? 'passes' : `FAILS: ${failures.join(' / ')}`;
  else verdict = failures.length === 0 ? 'SURVIVED' : `caught by: ${failures[0]}`;
  if (ran.length === 0 || (index === 0 ? failures.length > 0 : failures.length === 0)) failed = true;
  console.log(`${name}: ${verdict}`);
});
process.exit(failed ? 1 : 0);
