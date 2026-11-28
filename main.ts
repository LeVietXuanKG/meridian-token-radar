// Meridian Launch Radar v10 — deterministic Node 22 entrypoint (standard library only).
// Executes dashboard/model.js verbatim via node:vm so 100% of exclusion, valuation, 4-way CV,
// survival odds, and costed farm logic runs identically in Node and the browser ($0 drift).

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { buildDossier } from './vendor/makefun-board.ts';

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

function assembleRadarOutput(snapshot: any, M: any) {
  const asOfMs = Date.parse(`${snapshot.as_of}T00:00:00Z`);
  const { watchlistSet, preToken, traded, excluded } = M.classifyProtocolUniverse(snapshot);
  const cleanAll = [...preToken, ...traded.filter((p: any) => !M.isExcludedProduct(p))];

  const cleanPeers = cleanAll
    .filter((p: any) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a: any, b: any) => a.slug.localeCompare(b.slug))
    .map((p: any) => {
      const ageDays = p.listed_at ? Math.max(14, (asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000) : null;
      return {
        slug: p.slug, name: p.name, symbol: p.symbol, category: p.category || 'Other',
        sector: M.mapSectorKind(p.category || 'Other'), chains: p.chains,
        tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d, listedAt: p.listed_at,
        y: Math.log(p.mcap_usd), logTvl: Math.log(Math.max(1, p.tvl_usd)),
        isMultiChain: p.chains.length >= 3 ? 1 : 0,
        momentum: p.change_7d !== null ? Math.tanh(p.change_7d / 35) : 0,
        logAge: ageDays !== null ? Math.log(ageDays) : null,
      };
    });

  const valuationAblation = M.VALUATION_SPECS.map((spec: any) => M.evaluateValuationSpec(cleanPeers, spec));
  const selectedSpec = M.VALUATION_SPECS.find((s: any) => s.role === 'selected');
  const selectedCv = valuationAblation.find((r: any) => r.id === selectedSpec.id);
  const fullFit = M.fitHuberRidge(cleanPeers.map((r: any) => selectedSpec.fn(r, 0, 0)), cleanPeers.map((r: any) => r.y), 0.5, selectedSpec.lam, 30);
  const catAdj = M.computeCategoryEbMap(cleanPeers, fullFit, selectedSpec, 0);
  const oddsModel = M.fitSurvivalOddsModel(cleanAll, asOfMs);

  const fittedParams = { beta: fullFit.beta, means: fullFit.means, stds: fullFit.stds, catAdj, bands: selectedCv.bands, odds: oddsModel };
  const p05DropPct = M.round2(M.quantile(snapshot.protocols.filter((p: any) => p.change_7d !== null).map((p: any) => p.change_7d), 0.05));

  const preRows = preToken.map((p: any) => {
    const ageDays = p.listed_at ? Math.max(14, Math.round((asOfMs - Date.parse(`${p.listed_at}T00:00:00Z`)) / 86_400_000)) : null;
    const base = {
      slug: p.slug, name: p.name, category: p.category || 'Other', sector: M.mapSectorKind(p.category || 'Other'),
      chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, listed_at: p.listed_at, age_days: ageDays,
      on_watchlist: watchlistSet.has(p.slug),
      tier: watchlistSet.has(p.slug) ? 'Watchlist' : (p.tvl_usd >= snapshot.floor_usd ? 'Above Floor' : 'Early Gem'),
    };
    const val = M.recomputeRowValuation(base, fittedParams);
    const dec = fullFit.decompose([Math.log(Math.max(1, p.tvl_usd)), p.chains.length >= 3 ? 1 : 0]);
    const row: any = {
      ...base,
      if_launched_usd: val.ifLaunchedUsd, token_odds: M.round3(val.odds), token_odds_pct: Math.round(val.odds * 100),
      survival: val.survival, implied_value_usd: val.impliedValueUsd,
      p25_usd: Math.max(10_000, Math.round(val.impliedValueUsd * Math.exp(selectedCv.bands.p25))),
      p75_usd: Math.round(val.impliedValueUsd * Math.exp(selectedCv.bands.p75)),
      p10_usd: Math.max(5_000, Math.round(val.impliedValueUsd * Math.exp(selectedCv.bands.p10))),
      p90_usd: Math.round(val.impliedValueUsd * Math.exp(selectedCv.bands.p90)),
      factors: { intercept: M.round3(dec.intercept), tvl: M.round3(dec.terms[0]), multiChain: M.round3(dec.terms[1]), catEb: M.round3(catAdj[base.category] || 0) },
    };
    row.farm = M.buildProtocolFarmPlan(row, { p05DropPct });
    return row;
  });

  preRows.sort((a: any, b: any) => (b.implied_value_usd - a.implied_value_usd) || a.slug.localeCompare(b.slug));
  preRows.forEach((row: any, idx: number) => { row.rank = idx + 1; });

  const bootstrap = M.runBootstrapStability(
    cleanPeers, preRows.map((r: any) => [Math.log(Math.max(1, r.tvl_usd)), r.chains.length >= 3 ? 1 : 0]),
    preRows.map((r: any) => r.category), preRows.map((r: any) => r.token_odds), selectedSpec, 200,
  );
  preRows.forEach((row: any, idx: number) => { row.rank_range = bootstrap.rankRanges[idx]; });

  const peerLookup = new Map<string, any>();
  cleanPeers.forEach((peer: any, i: number) => {
    peerLookup.set(peer.slug, { oosMult: M.round2(peer.mcap_usd / Math.exp(selectedCv.looPreds[i])), huberW: M.round2(fullFit.weights[i]) });
  });

  const tradedRows = traded.slice().sort((a: any, b: any) => b.tvl_usd - a.tvl_usd).map((p: any) => {
    const comp = peerLookup.get(p.slug);
    return {
      slug: p.slug, name: p.name, symbol: p.symbol || (p.gecko_id ? p.gecko_id.toUpperCase() : 'TOKEN'),
      category: p.category || 'Other', sector: M.mapSectorKind(p.category || 'Other'), chains: p.chains,
      tvl_usd: p.tvl_usd, change_7d: p.change_7d, mcap_usd: p.mcap_usd,
      ratio: p.mcap_usd ? M.round3(p.mcap_usd / Math.max(1, p.tvl_usd)) : null,
      is_comp: Boolean(comp), oos_mult: comp ? comp.oosMult : null, huber_w: comp ? comp.huberW : null,
      role: comp ? 'Priced Comp' : 'Separated',
    };
  });

  const excludedRows = excluded.map(({ protocol: p, reason }: any) => ({
    slug: p.slug, name: p.name, category: p.category || 'Other', chains: p.chains, tvl_usd: p.tvl_usd, change_7d: p.change_7d, reason,
  })).sort((a: any, b: any) => b.tvl_usd - a.tvl_usd);

  const scatterPeers = cleanPeers.map((p: any, i: number) => ({ slug: p.slug, tvl: p.tvl_usd, mcap: p.mcap_usd, w: M.round2(fullFit.weights[i]) }));
  const boardRows = preRows.map((r: any) => ({ slug: r.slug, name: r.name, rank: r.rank, implied_value_usd: r.implied_value_usd, farm_steps: r.farm.steps }));

  const summary = {
    asOf: snapshot.as_of, floorUsd: snapshot.floor_usd, totalProtocols: snapshot.protocols.length,
    preTotal: preRows.length, watchlistCovered: preRows.filter((r: any) => r.on_watchlist).length,
    watchlistTotal: snapshot.watchlist.length, earlyTotal: preRows.filter((r: any) => r.tier === 'Early Gem').length,
    aboveFloorTotal: preRows.filter((r: any) => r.tier === 'Above Floor').length,
    tradedTotal: tradedRows.length, pricedCompsTotal: cleanPeers.length,
    dampedCompsTotal: cleanPeers.filter((_: any, i: number) => fullFit.weights[i] < 0.99).length,
    medianCompRatio: M.round2(M.median(cleanPeers.map((p: any) => p.mcap_usd / Math.max(1, p.tvl_usd)))),
    excludedTotal: excludedRows.length, reconciledSum: preRows.length + tradedRows.length + excludedRows.length,
    totalPreTvlUsd: preRows.reduce((s: number, r: any) => s + r.tvl_usd, 0),
    totalPreEvUsd: preRows.reduce((s: number, r: any) => s + r.implied_value_usd, 0),
    farmCount: preRows.filter((r: any) => r.farm.verdict === 'FARM').length,
    thinCount: preRows.filter((r: any) => r.farm.verdict === 'THIN').length,
    skipCount: preRows.filter((r: any) => r.farm.verdict === 'SKIP').length,
    p05DropPct, chosenModel: selectedSpec.label, cv: selectedCv, flatCv: valuationAblation[0],
    oddsSelected: oddsModel.ablation.find((a: any) => a.selected), oddsBase: oddsModel.ablation[0],
    bootstrap: { refits: bootstrap.refits, se: bootstrap.se },
    medianPeerTvlUsd: Math.round(M.median(cleanPeers.map((p: any) => p.tvl_usd))),
  };

  return {
    boardRows, summary,
    dashboardPayload: {
      summary, fittedParams, valuationAblation: valuationAblation.map(({ looPreds, ...rest }: any) => rest),
      oddsAblation: oddsModel.ablation, ageCohorts: oddsModel.ageCohorts, scatterPeers, preRows, tradedRows, excludedRows,
    },
  };
}

function validateBoardRows(rows: any[], snapshot: any): string | null {
  if (!Array.isArray(rows) || rows.length < 100 || rows.length > 4000) return `row count ${rows?.length} outside [100, 4000]`;
  const validSlugs = new Set(snapshot.protocols.map((p: any) => p.slug));
  const seen = new Set<string>();
  let prev = Infinity;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!validSlugs.has(r.slug) || seen.has(r.slug)) return `invalid/dup slug: ${r.slug}`;
    seen.add(r.slug);
    if (r.rank !== i + 1 || !Number.isInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > prev) {
      return `rank/value violation at ${r.slug}`;
    }
    prev = r.implied_value_usd;
    if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `bad farm_steps at ${r.slug}`;
    for (const s of r.farm_steps) {
      const len = String(s).trim().length;
      if (len < 20 || len > 600) return `bad step len ${len} at ${r.slug}`;
    }
  }
  for (const slug of snapshot.watchlist) if (!seen.has(slug)) return `missing watchlist slug ${slug}`;
  return null;
}

function cliArg(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((arg) => arg.startsWith(`--${name}=`));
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
if (!existsSync(inputPath)) { process.stderr.write(`meridian: snapshot not found at ${inputPath}\n`); process.exit(2); }

const outDir = cliArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = JSON.parse(readFileSync(inputPath, 'utf8'));
const model = loadUnifiedModel();
const result = assembleRadarOutput(snapshot, model);
const checkErr = validateBoardRows(result.boardRows, snapshot);
if (checkErr) { process.stderr.write(`meridian: board validation failed: ${checkErr}\n`); process.exit(1); }

mkdirSync(outDir, { recursive: true, mode: 0o755 });
writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: result.boardRows })}\n`, { mode: 0o644 });
writeFileSync(join(outDir, 'data.js'), `window.__MERIDIAN_RADAR__ = ${JSON.stringify(result.dashboardPayload)};\n`, { mode: 0o644 });

const dashFiles = copyFlatDir(join(repoRoot, 'dashboard'), join(outDir, 'dashboard'));
const shotFiles = copyFlatDir(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'));

if (shotFiles.length >= 3) {
  const dossier = buildDossier(outDir, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: DASHBOARD_CAPS });
  writeFileSync(join(outDir, 'dossier.json'), dossier, { mode: 0o644 });
}
try {
  chmodSync(outDir, 0o755);
  chmodSync(join(outDir, 'dashboard'), 0o755);
  if (existsSync(join(outDir, 'screenshots'))) chmodSync(join(outDir, 'screenshots'), 0o755);
} catch {}

const s = result.summary;
process.stdout.write(
  `meridian v10: ${s.reconciledSum}/${s.totalProtocols} reconciled (${s.watchlistCovered}/${s.watchlistTotal} watchlist, ${s.preTotal} pre-token, ${s.tradedTotal} traded, ${s.excludedTotal} excluded)\n` +
  `meridian v10: model="${s.chosenModel}" | LOO=${s.cv.looMult}x (MAE ${s.cv.looMae}) | WF=${s.cv.wfMult}x (MAE ${s.cv.wfMae}) | LOCO=${s.cv.locoMae} | P25-75=${s.cv.calib.wfIn50}% | P10-90=${s.cv.calib.wfIn80}%\n` +
  `meridian v10: odds 10F Brier=${s.oddsSelected.b10} (${s.oddsSelected.acc10}%), WF Brier=${s.oddsSelected.bwf} (${s.oddsSelected.accWf}%) | FARM=${s.farmCount}, THIN=${s.thinCount}, SKIP=${s.skipCount} | dash=${dashFiles.length} | shots=${shotFiles.length}\n`,
);
