// Meridian Token Launch Radar v3 — deterministic Node 22 entrypoint (stdlib only).
// Loads dashboard/model.js directly via node:vm so the exact statistical valuation,
// 2-test held-out CV ablation, age-decay odds, and 6-step farm schedules run identically in Node & browser.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildDossier } from './vendor/makefun-board.ts';
import { buildBoardFromModel, validateBoardRows } from './lib/build.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };

function loadUnifiedModel(): any {
  const src = readFileSync(join(repoRoot, 'dashboard', 'model.js'), 'utf8');
  const ctx: Record<string, any> = {};
  ctx.globalThis = ctx;
  runInNewContext(src, ctx, { filename: 'dashboard/model.js' });
  if (!ctx.MeridianModel) throw new Error('MeridianModel failed to initialize');
  return ctx.MeridianModel;
}

function cliArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

function copyFlatDir(srcDir: string, dstDir: string): string[] {
  if (!existsSync(srcDir)) return [];
  mkdirSync(dstDir, { recursive: true, mode: 0o755 });
  const names: string[] = [];
  for (const name of readdirSync(srcDir).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(srcDir, name);
    if (!statSync(src).isFile()) continue;
    const dst = join(dstDir, name);
    copyFileSync(src, dst);
    try { chmodSync(dst, 0o644); } catch {}
    names.push(name);
  }
  return names;
}

const inputArg = cliArg('input', '/input');
const inputPath = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputPath)) {
  process.stderr.write(`meridian: snapshot not found at ${inputPath}\n`);
  process.exit(2);
}

const outDir = cliArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = JSON.parse(readFileSync(inputPath, 'utf8'));
const meridianModel = loadUnifiedModel();
const result = buildBoardFromModel(snapshot, meridianModel);
const checkErr = validateBoardRows(result.boardRows, snapshot);
if (checkErr) {
  process.stderr.write(`meridian: board validation failed: ${checkErr}\n`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true, mode: 0o755 });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: result.boardRows })}\n`, { mode: 0o644 });
writeFileSync(
  join(outDir, 'data.js'),
  `window.__MERIDIAN_RADAR__ = ${JSON.stringify(result.dashboardPayload)};\n`,
  { mode: 0o644 },
);

const dashFiles = copyFlatDir(join(repoRoot, 'dashboard'), join(outDir, 'dashboard'));
const shotFiles = copyFlatDir(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

if (shotFiles.length >= 3) {
  const dossier = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier, { mode: 0o644 });
}

try {
  chmodSync(outDir, 0o755);
  chmodSync(join(outDir, 'dashboard'), 0o755);
  if (existsSync(join(outDir, 'screenshots'))) chmodSync(join(outDir, 'screenshots'), 0o755);
} catch {}

process.stdout.write(
  `meridian: ${result.summary.reconciledSum}/${result.summary.totalProtocols} reconciled ` +
  `(${result.summary.watchlistCovered}/${result.summary.watchlistTotal} watchlist, ${result.boardRows.length} scored, ` +
  `${result.summary.tradedTotal} traded, ${result.summary.excludedPreTotal} excluded)\n` +
  `meridian: model="${result.summary.chosenModel}" | LOO=${result.summary.cv.loocvMedMult}x | WF=${result.summary.cv.walkFwdMedMult}x | WF-MAE=${result.summary.cv.walkFwdMae} | rho=${result.summary.cv.spearmanRho} | SectorWF-cov60=${result.summary.conformal.wfCovKindPct}%\n` +
  `meridian: verdicts FARM=${result.summary.farmCount}, SELECTIVE=${result.summary.selectiveCount}, WATCH=${result.summary.watchCount}, SKIP=${result.summary.skipCount} | dash=${dashFiles.length} | shots=${shotFiles.length}\n`,
);
