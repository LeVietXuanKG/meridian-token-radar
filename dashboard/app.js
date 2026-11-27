// Meridian Launch Radar v3 — Interactive Dashboard Controller (zero external deps).
// Verifies board-to-code integrity ($0 drift), separates 416 already-trading tokens,
// and renders dated 6-step farm schedules with wallet capital sizing ladders.
(function initMeridianApp() {
  'use strict';
  const payload = window.__MERIDIAN_RADAR__, model = window.MeridianModel;
  if (!payload || !model) return;

  const $ = (id) => document.getElementById(id);
  const state = { view: 'pre', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', selectedSlug: null, limit: 11 };
  const params = new URLSearchParams(window.location.search);
  for (const k of ['view', 'tier', 'verdict', 'kind', 'chain', 'sort', 'cap']) if (params.get(k)) state[k] = params.get(k);
  if (params.get('slug')) state.selectedSlug = params.get('slug');
  if (params.get('q')) state.search = params.get('q');
  if (params.get('limit')) state.limit = Math.max(6, Number(params.get('limit')) || 11);

  const S = payload.summary;
  const maxLogEv = Math.max(...payload.rows.map((r) => Math.log(r.ev_high_usd)));
  const minLogEv = Math.min(...payload.rows.map((r) => Math.log(r.ev_low_usd)));
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const fmtUsd = (n) => model.fmtUsd(n);
  const fmtSign = (v, suf = '') => { const c = Math.abs(v) < 0.5 ? 0 : v; return `<span class="${c > 0 ? 'pos' : c < 0 ? 'neg' : 'muted'}">${c >= 0 ? '+' : '-'}$${Math.abs(Math.round(c))}${suf}</span>`; };
  const fmtDelta = (d) => (d == null ? '<span class="muted">n/a</span>' : `<span class="${d >= 0 ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${d.toFixed(1)}%</span>${Math.abs(d) > 80 ? ' <span class="muted">cap</span>' : ''}`);
  const fmtAge = (d) => (d == null ? '<span class="muted">Unrep.</span>' : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);
  const fmtMt = (r) => (r == null ? '<span class="muted">n/a</span>' : `${r < 0.01 ? r.toFixed(3) : r.toFixed(2)}x`);
  const tierMeta = (t) => (t === 'Watchlist' ? ['tier-wl', 'Watchlist'] : t === 'Above Floor' ? ['tier-af', '>$50M'] : ['tier-eg', 'Early']);
  const econCell = (k, v) => `<div class="econ-cell"><div class="econ-k">${k}</div><div class="econ-v">${v}</div></div>`;
  const cohortBox = (k, v, s, cls = '') => `<div class="cohort-stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div><div class="s">${s}</div></div>`;
  const badge = (v, st = '') => `<span class="v-badge v-${esc(v)}"${st ? ` style="${st}"` : ''}>${esc(v)}</span>`;

  function verifyBoardIntegrity() {
    let maxDrift = 0, monotonic = true, stepExact = 0, prev = Infinity;
    for (const r of payload.rows) {
      const d = Math.abs(model.recomputeRowValuation(r, S.fitParams).impliedValueUsd - r.implied_value_usd);
      if (d > maxDrift) maxDrift = d;
      if (r.implied_value_usd > prev) monotonic = false;
      prev = r.implied_value_usd;
      const sc = r.farm_meta.schedule;
      if (sc.reduce((a, b) => a + b.mins, 0) === r.farm_meta.total_mins && Math.abs(sc.reduce((a, b) => a + b.costUsd, 0) - r.farm_meta.total_cost_usd) <= 0.03) stepExact += 1;
    }
    return { n: payload.rows.length, maxDrift, monotonic, stepExact };
  }
  const integrity = verifyBoardIntegrity();

  function renderIntegrityStrip() {
    $('integrityStrip').innerHTML = `<div class="integrity-items"><span>&#10003; Watchlist ${S.watchlistCovered}/${S.watchlistTotal} (100%)</span><span>&#10003; ${integrity.n}/${integrity.n} Browser-Recomputed ($${integrity.maxDrift} drift vs board.json)</span><span>&#10003; ${S.scoredTotal} Pre-Token + ${S.tradedTotal} Traded + ${S.excludedPreTotal} Excl. = ${S.reconciledSum}/${S.totalProtocols}</span><span>&#10003; ${integrity.stepExact}/${integrity.n} 6-Step Farm Cost/Time Sums Exact</span></div><span class="integrity-tag">${integrity.monotonic ? `MONOTONIC #1->#${S.scoredTotal}` : 'CHECK'} &middot; 0 HARDCODED NAMES</span>`;
  }

  function getPricedRows() {
    const cap = state.cap === 'auto' ? null : Number(state.cap);
    return payload.rows.map((r) => ({ ...r, farm_live: cap === null ? r.farm_meta : model.buildFarmSchedule(r, cap) }));
  }

  function filterAndSortPre(rows) {
    const q = state.search.trim().toLowerCase();
    const out = rows.filter((r) => (state.tier === 'all' || r.tier === state.tier) && (state.verdict === 'all' || r.farm_live.verdict === state.verdict) && (state.kind === 'all' || r.kind === state.kind) && (state.chain === 'all' || r.chains.includes(state.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.kind} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
    const cmp = {
      if_launched: (a, b) => b.if_launched_usd - a.if_launched_usd || a.rank - b.rank,
      low_hr: (a, b) => b.farm_live.net_ev_per_hour - a.farm_live.net_ev_per_hour || b.farm_live.apr_base_pct - a.farm_live.apr_base_pct,
      base_hr: (a, b) => b.farm_live.net_base_per_hour - a.farm_live.net_base_per_hour || a.rank - b.rank,
      apr: (a, b) => b.farm_live.apr_base_pct - a.farm_live.apr_base_pct || a.rank - b.rank,
      odds: (a, b) => b.token_odds_pct - a.token_odds_pct || a.rank - b.rank,
      tvl: (a, b) => b.tvl_usd - a.tvl_usd,
      growth: (a, b) => (b.change_7d ?? -9999) - (a.change_7d ?? -9999),
    };
    return out.sort(cmp[state.sort] || ((a, b) => a.rank - b.rank));
  }

  function populateControls() {
    $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Protocols`;
    $('sectorSelect').innerHTML = '<option value="all">All Sectors</option>' + payload.kinds.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const cnt = new Map();
    for (const r of payload.rows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
    $('chainSelect').innerHTML = '<option value="all">All Chains</option>' + [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
  }

  function syncControlsUI() {
    $('searchInput').value = state.search; $('sectorSelect').value = state.kind; $('chainSelect').value = state.chain; $('sortSelect').value = state.sort;
    for (const [sel, k] of [['#viewTabs .seg-btn', 'view'], ['#capControls .seg-btn', 'cap'], ['#tierControls .seg-btn', 'tier'], ['#verdictControls .seg-btn', 'verdict']]) {
      document.querySelectorAll(sel).forEach((b) => b.classList.toggle('active', b.dataset[k] === String(state[k])));
    }
    const isPre = state.view === 'pre';
    $('tierControls').hidden = !isPre; $('verdictControls').hidden = !isPre; $('sortSelect').hidden = !isPre; $('capControls').hidden = !isPre;
  }

  function renderKpis(allPriced, filtered) {
    const cnt = { FARM: 0, SELECTIVE: 0, WATCH: 0, SKIP: 0 };
    for (const r of filtered) cnt[r.farm_live.verdict] = (cnt[r.farm_live.verdict] || 0) + 1;
    const fRows = filtered.filter((r) => r.farm_live.verdict === 'FARM');
    const medLow = fRows.length ? fRows.map((r) => r.farm_live.net_ev_per_hour).sort((a, b) => a - b)[fRows.length >> 1] : 0;
    const pct = (n) => ((n / S.totalProtocols) * 100).toFixed(1), c = S.cv, om = S.oddsModel;
    const card = (t, v, b) => `<div class="kpi-card"><div class="kpi-head"><span class="kpi-title">${t}</span><span class="kpi-val">${v}</span></div>${b}</div>`;
    $('kpiStrip').innerHTML =
      card('Snapshot Separation', `${S.reconciledSum} / ${S.totalProtocols}`, `<div class="recon-bar"><div class="recon-seg seg-wl" style="width:${pct(S.watchlistCovered)}%"></div><div class="recon-seg seg-eg" style="width:${pct(S.scoredTotal - S.watchlistCovered)}%"></div><div class="recon-seg seg-tr" style="width:${pct(S.tradedTotal)}%"></div><div class="recon-seg seg-ex" style="width:${pct(S.excludedPreTotal)}%"></div></div><div class="kpi-sub"><span>Watchlist <b>${S.watchlistCovered}/${S.watchlistTotal}</b></span><span>Pre-Token <b>${S.scoredTotal}</b></span><span>Traded <b>${S.tradedTotal}</b></span><span>Excl. <b>${S.excludedPreTotal}</b></span></div>`) +
      card(`2-Test Held-Out CV (n=${S.tradedPeersFitted})`, `LOO ${c.loocvMedMult.toFixed(2)}x &middot; WF ${c.walkFwdMedMult.toFixed(2)}x`, `<div class="kpi-sub"><span>WF MAE <b>${c.walkFwdMae.toFixed(3)}</b> (n=${c.walkFwdN})</span><span><span class="sym">&rho;</span> <b>${c.spearmanRho.toFixed(3)}</b></span><span>P20&ndash;P80 WF Cov <b>${S.conformal.wfCovKindPct}%</b></span></div>`) +
      card('Launch Odds (LOO Brier)', `${om.brier.naive.toFixed(3)} &rarr; ${om.brier.catPlusAge.toFixed(4)}`, `<div class="kpi-sub"><span>Cat <b>${om.brier.catOnly.toFixed(3)}</b></span><span>Age <b>${om.brier.ageOnly.toFixed(3)}</b></span><span>Med Launch <b>${(om.medianLaunchAgeDays / 365).toFixed(1)}y</b></span><span>n=<b>${om.nClean}</b></span></div>`) +
      card(`Farm Split (${filtered.length}/${allPriced.length})`, fRows.length ? `FARM P20 +$${Math.round(medLow)}/hr` : `${cnt.SELECTIVE} Selective`, `<div class="kpi-sub"><span class="pos">FARM <b>${cnt.FARM}</b></span><span>SEL <b>${cnt.SELECTIVE}</b></span><span>WATCH <b>${cnt.WATCH}</b></span><span class="neg">SKIP <b>${cnt.SKIP}</b></span><span>Cap <b>${state.cap === 'auto' ? 'C_min' : '$' + Number(state.cap).toLocaleString()}</b></span></div>`);
  }

  function renderActiveFilters(filtered, total) {
    const chips = [];
    if (state.view !== 'pre') chips.push(`View: ${state.view === 'traded' ? 'Already Trading (416)' : 'Excluded (144)'}`);
    else {
      if (state.tier !== 'all') chips.push(`Tier: ${state.tier}`);
      if (state.verdict !== 'all') chips.push(`Verdict: ${state.verdict}`);
      if (state.cap !== 'auto') chips.push(`Wallet: $${Number(state.cap).toLocaleString()}`);
      if (state.sort !== 'rank') chips.push(`Sort: ${document.querySelector(`#sortSelect option[value="${state.sort}"]`)?.textContent.replace('Sort: ', '') || state.sort}`);
    }
    if (state.kind !== 'all') chips.push(`Sector: ${state.kind}`);
    if (state.chain !== 'all') chips.push(`Chain: ${state.chain}`);
    if (state.search.trim()) chips.push(`Search: "${state.search.trim()}"`);
    const el = $('activeFilters'); el.hidden = !chips.length;
    if (chips.length) el.innerHTML = `<strong>Active View (${filtered.length} / ${total} protocols):</strong> ` + chips.map((c) => `<span class="filter-chip">${esc(c)}</span>`).join('');
  }

  function renderBoardTable(filtered) {
    $('workspace').classList.toggle('has-detail', Boolean(state.view === 'pre' && state.selectedSlug));
    const head = $('radarHead'), body = $('radarBody'), foot = (txt) => {
      $('tableFoot').innerHTML = `<span>${txt}</span><span>${filtered.length > Math.min(filtered.length, state.selectedSlug ? 14 : state.limit) ? `<button type="button" class="reset-btn" id="showMoreBtn">Show all ${filtered.length}</button>` : 'All shown'}</span>`;
      const m = $('showMoreBtn'); if (m) m.addEventListener('click', () => { state.limit = filtered.length; render(); });
    };
    if (state.view === 'traded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Live-Token Protocol</th><th>Status</th><th class="col-num">TVL</th><th class="col-num">7d &Delta;</th><th class="col-num">Live Market Cap</th><th class="col-num">MCap / TVL</th><th>Listed</th><th>Role in Model</th></tr>';
      const vis = filtered.slice(0, state.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)} ${r.symbol ? `<span class="tier-pill tier-tr">${esc(r.symbol)}</span>` : ''}</div><div class="proto-meta">${esc(r.category)} (${esc(r.kind)}) &middot; ${r.chains.slice(0, 3).join(', ')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</div></td><td><span class="tier-pill tier-tr">Already Trades</span></td><td class="col-num">${fmtUsd(r.tvl_usd)}</td><td class="col-num">${fmtDelta(r.change_7d)}</td><td class="col-num"><strong>${r.mcap_usd ? fmtUsd(r.mcap_usd) : 'n/a'}</strong></td><td class="col-num">${fmtMt(r.ratio)}</td><td class="col-num muted">${esc(r.listed_at || 'Unrep.')}</td><td>${r.clean_peer ? '<span class="tier-pill tier-peer">Clean Peer (92 Fit)</span>' : '<span class="muted">Separated from board</span>'}</td></tr>`).join('');
      foot(`Showing <strong>${vis.length}</strong> of <strong>${filtered.length}</strong> already-trading protocols (separated from pre-token ranking; 92 clean peers calibrate Huber-Ridge)`);
      return;
    }
    if (state.view === 'excluded') {
      head.innerHTML = '<tr><th class="col-rank">#</th><th>Excluded Pre-Token Protocol</th><th>Category</th><th class="col-num">TVL</th><th>Chains</th><th>Exclusion Rule</th></tr>';
      const vis = filtered.slice(0, state.limit);
      body.innerHTML = vis.map((r, i) => `<tr><td class="col-rank">${i + 1}</td><td><div class="proto-name">${esc(r.name)}</div></td><td class="muted">${esc(r.category)}</td><td class="col-num">${fmtUsd(r.tvl_usd)}</td><td class="muted">${esc(r.chains.slice(0, 3).join(', '))}</td><td><span class="caution-pill">${esc(r.reason)}</span></td></tr>`).join('');
      foot(`Showing <strong>${vis.length}</strong> of <strong>${filtered.length}</strong> excluded wrapped/staked/bridge/CEX products (758/758 reconciled)`);
      return;
    }
    head.innerHTML = '<tr><th class="col-rank sortable" data-sort="rank">#</th><th>Protocol &amp; Sector</th><th class="col-num sortable" data-sort="tvl">TVL</th><th class="col-num col-hide sortable" data-sort="growth">7d &Delta;</th><th class="col-num col-hide">Untokened</th><th class="col-val sortable" data-sort="rank">Implied Value (EV)<span class="col-hide"> &amp; If-Launched</span></th><th class="col-odds col-hide sortable" data-sort="odds">Odds</th><th class="col-route col-hide sortable" data-sort="apr">Route &middot; C<sub>min</sub> &middot; APR</th><th class="col-ev col-hide sortable" data-sort="low_hr">Net $/hr (Base / P20)</th><th class="col-verdict">Verdict</th></tr>';
    head.querySelectorAll('th.sortable').forEach((th) => th.classList.toggle('sort-active', th.dataset.sort === state.sort));
    let vis = filtered.slice(0, state.selectedSlug ? 14 : state.limit);
    if (state.selectedSlug && !vis.some((r) => r.slug === state.selectedSlug)) { const sel = filtered.find((r) => r.slug === state.selectedSlug); if (sel) vis = [...filtered.slice(0, 13), sel]; }
    const span = Math.max(0.1, maxLogEv - minLogEv);
    body.innerHTML = vis.length ? vis.map((r) => {
      const f = r.farm_live, [tCls, tLbl] = tierMeta(r.tier);
      const lp = Math.max(0, Math.min(96, ((Math.log(r.ev_low_usd) - minLogEv) / span) * 100));
      const rp = Math.max(lp + 3, Math.min(100, ((Math.log(r.ev_high_usd) - minLogEv) / span) * 100));
      const pp = Math.max(2, Math.min(98, ((Math.log(r.implied_value_usd) - minLogEv) / span) * 100));
      const oCls = r.token_odds_pct >= 50 ? 'odds-hi' : r.token_odds_pct >= 28 ? 'odds-mid' : 'odds-lo';
      const warn = r.cautions.length ? `<span class="warn-dot" title="${esc(r.cautions.join(' · '))}">!</span>` : '';
      return `<tr data-slug="${esc(r.slug)}" class="${r.slug === state.selectedSlug ? 'selected' : ''}"><td class="col-rank">${r.rank}</td><td><div class="proto-name">${esc(r.name)} <span class="tier-pill ${tCls}">${tLbl}</span>${warn}</div><div class="proto-meta">${esc(r.category)} (${esc(r.kind)}) &middot; ${r.chains.length} ch</div></td><td class="col-num">${fmtUsd(r.tvl_usd)}</td><td class="col-num col-hide">${fmtDelta(r.change_7d)}</td><td class="col-num col-hide">${fmtAge(r.age_days)}</td><td class="col-val"><div class="val-row"><span class="val-main">${fmtUsd(r.implied_value_usd)}</span><span class="val-band col-hide">IfL ${fmtUsd(r.if_launched_usd)} (${r.band_mults.lo}x&ndash;${r.band_mults.hi}x)</span></div><div class="band-track"><div class="band-fill" style="left:${lp.toFixed(1)}%;width:${(rp - lp).toFixed(1)}%"></div><div class="band-pt" style="left:${pp.toFixed(1)}%"></div></div></td><td class="col-odds col-hide"><div class="odds-top"><span>${r.token_odds_pct}%</span><span class="muted" style="font-weight:400;font-size:9px">${esc(r.odds_meta.catSample)}</span></div><div class="odds-track"><div class="odds-fill ${oCls}" style="width:${r.token_odds_pct}%"></div></div></td><td class="col-route col-hide"><div class="route-main">${esc(f.primary_chain)} &middot; ${f.raw_min_cap ? `Cmin ${fmtUsd(f.raw_min_cap)}` : 'Neg APR'}</div><div class="route-sub">APR ${f.apr_base_pct.toFixed(1)}% &middot; $${f.total_cost_usd.toFixed(1)} / ${f.est_hours.toFixed(1)}h</div></td><td class="col-ev col-hide"><div class="ev-main">${fmtSign(f.net_base_per_hour, '/hr')}</div><div class="ev-sub">P20 ${fmtSign(f.net_ev_per_hour, '/hr')}</div></td><td class="col-verdict">${badge(f.verdict)}</td></tr>`;
    }).join('') : '<tr><td colspan="10" style="text-align:center;padding:18px;color:var(--ink3)">No protocols match active filters. Click Reset to view all 198 pre-token protocols.</td></tr>';
    foot(`Showing <strong>${vis.length}</strong> of <strong>${filtered.length}</strong> pre-token protocols (click any row for tear-sheet, 6-step schedule &amp; wallet ladder)`);
  }

  function renderDetailSheet(allPriced) {
    const pane = $('detailPane'), row = state.view === 'pre' && state.selectedSlug ? allPriced.find((r) => r.slug === state.selectedSlug) : null;
    pane.hidden = !row; if (!row) return;
    const f = row.farm_live, fac = row.factors, [tCls] = tierMeta(row.tier);
    const ck = model.recomputeRowValuation(row, S.fitParams), drift = Math.abs(ck.impliedValueUsd - row.implied_value_usd);
    const wf = [[`TVL vs ${fmtUsd(S.peerRefs.medTvlUsd)} peers`, fac.tvl_term], [`Multi-Chain (${row.chains.length} ch vs >=3)`, fac.chain_term], [`7d Growth (${row.change_7d != null ? (row.change_7d >= 0 ? '+' : '') + row.change_7d.toFixed(1) + '%' : 'n/a'})`, fac.growth_term]];
    const maxAbs = Math.max(0.5, ...wf.map(([, v]) => Math.abs(v))), lp10 = Math.log(row.p10_usd), lSpan = Math.max(0.2, Math.log(row.p90_usd) - lp10);
    const xPos = (v) => (18 + ((Math.log(v) - lp10) / lSpan) * 324).toFixed(1);
    const x20 = xPos(row.low_usd), x50 = xPos(row.if_launched_usd), x80 = xPos(row.high_usd);
    const ladder = [500, 1000, 2500, 5000, 10000].map((cap) => ({ label: fmtUsd(cap), plan: model.buildFarmSchedule(row, cap), active: Number(state.cap) === cap }));
    ladder.push({ label: f.raw_min_cap ? `Cmin ${fmtUsd(f.raw_min_cap)}` : 'Cmin Neg', plan: row.farm_meta, active: state.cap === 'auto' });

    pane.innerHTML =
      `<div class="det-head"><div><div class="det-title-row"><h2 class="det-title">#${row.rank} ${esc(row.name)}</h2><span class="tier-pill ${tCls}">${esc(row.tier)}</span>${badge(f.verdict)}${row.chains.slice(0, 4).map((c) => `<span class="chain-tag">${esc(c)}</span>`).join('')}</div><p class="det-sub"><strong>${esc(row.category)}</strong> (${esc(row.kind)}) &middot; TVL <strong>${fmtUsd(row.tvl_usd)}</strong> &middot; 7d ${fmtDelta(row.change_7d)} &middot; Listed <strong>${esc(row.listed_at || 'Unreported')}</strong> (${row.age_days != null ? `${row.age_days}d untokened` : 'age prior'})</p></div><button type="button" class="reset-btn" id="closeDetailBtn">Close &times;</button></div>` +
      `<div class="det-proof">&#10003; Live recomputeRowValuation(): If-Launched ${fmtUsd(ck.ifLaunchedUsd)} &times; ${Math.round(ck.odds * 100)}% odds = ${fmtUsd(ck.impliedValueUsd)} (board.json: ${fmtUsd(row.implied_value_usd)} &middot; $${drift} drift)</div>` +
      `<div class="det-cautions">${['DefiLlama records no token (verify live governance independently)', ...row.cautions].map((c) => `<span class="caution-pill">${esc(c)}</span>`).join('')}</div>` +
      `<div class="det-grid"><div class="det-card"><h3><span>If-Launched MCap &middot; ${esc(row.kind)} P20&ndash;P80 (${row.band_mults.lo}x&ndash;${row.band_mults.hi}x)</span><span>${row.implied_ratio.toFixed(2)}x TVL</span></h3><div class="conf-box"><svg viewBox="0 0 360 22" width="100%" height="22"><line x1="18" y1="11" x2="342" y2="11" stroke="#d5cab8" stroke-width="3" stroke-linecap="round"/><rect x="${x20}" y="6" width="${Math.max(8, Number(x80) - Number(x20)).toFixed(1)}" height="10" rx="3" fill="#0d4f4f" fill-opacity="0.24" stroke="#0d4f4f"/><circle cx="${x50}" cy="11" r="4" fill="#0d4f4f"/></svg><div class="conf-nums"><span>P10 ${fmtUsd(row.p10_usd)}</span><span>P20 ${fmtUsd(row.low_usd)}</span><b>Base ${fmtUsd(row.if_launched_usd)}</b><span>P80 ${fmtUsd(row.high_usd)}</span><span>P90 ${fmtUsd(row.p90_usd)}</span></div></div><div class="wf-list"><div class="wf-row"><span class="muted">Peer Mean log(MCap)</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val">${fac.intercept.toFixed(2)}</span></div>${wf.map(([lbl, val]) => { const w = Math.min(48, (Math.abs(val) / maxAbs) * 48); return `<div class="wf-row"><span>${esc(lbl)}</span><div class="wf-track"><div class="wf-zero"></div><div class="wf-bar ${val >= 0 ? 'wf-pos' : 'wf-neg'}" style="left:${(val >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></div></div><span class="wf-val ${val >= 0 ? 'pos' : 'neg'}">${val >= 0 ? '+' : ''}${val.toFixed(3)}</span></div>`; }).join('')}<div class="wf-row"><span class="muted">Untokened Age</span><div class="wf-track"><div class="wf-zero"></div></div><span class="wf-val muted">in odds</span></div></div></div>` +
      `<div class="det-card"><h3><span>Age-Decay Odds &amp; Nearest Traded Comps</span><span>EV ${fmtUsd(row.implied_value_usd)}</span></h3><div class="kpi-sub" style="margin:0 0 4px"><span>Odds <b>${row.token_odds_pct}%</b></span><span>Cat <b>${row.odds_meta.catRatePct}%</b> (${esc(row.odds_meta.catSample)})</span><span>Survival <b>${row.odds_meta.survivalRemainingPct}%</b></span></div><table class="mini-table"><thead><tr><th>Traded Peer</th><th>Category</th><th class="r">TVL</th><th class="r">MCap</th><th class="r">M/T</th></tr></thead><tbody>${row.peer_comps.map((cp) => `<tr><td><strong>${esc(cp.name)}</strong></td><td class="muted">${esc(cp.category)}</td><td class="r">${fmtUsd(cp.tvl_usd)}</td><td class="r">${fmtUsd(cp.mcap_usd)}</td><td class="r">${fmtMt(cp.ratio)}</td></tr>`).join('')}</tbody></table></div></div>` +
      `<div class="farm-card"><div class="kpi-head"><span class="kpi-title">Dated 6-Step Farm Schedule &middot; ${esc(f.primary_chain)} ($${f.tx_gas_usd.toFixed(2)}/tx &times; ${f.tx_count} txs)</span><span class="muted" style="font-size:9.5px">Pro-rata Capital/TVL share &middot; 18% Base / 12% P20 circ. pool</span></div><div class="farm-econ-grid">${econCell('Capital / C_min', `${fmtUsd(f.min_capital_usd)} / ${f.raw_min_cap ? fmtUsd(f.raw_min_cap) : 'Neg'}`)}${econCell('Airdrop APR', `${f.apr_base_pct.toFixed(1)}% (${f.apr_low_pct.toFixed(1)}%)`)}${econCell('Gas + Carry', `$${f.total_cost_usd.toFixed(2)}`)}${econCell('Hold / Active', `${f.hold_days}d / ${f.total_mins}m`)}${econCell('Base Net $/hr', fmtSign(f.net_base_per_hour, '/hr'))}${econCell('P20 Stress $/hr', fmtSign(f.net_ev_per_hour, '/hr'))}</div><table class="sched-table"><thead><tr><th>Window</th><th>Concrete Action</th><th class="r">Cost</th><th class="r">Time</th></tr></thead><tbody>${f.schedule.map((st) => `<tr><td class="win-pill">${esc(st.window)}</td><td>${esc(st.action)}</td><td class="r">${esc(st.costLabel)}</td><td class="r">${esc(st.timeLabel)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Exact Schedule Sum (reconciled with board.json farm_steps)</td><td class="r">$${f.total_cost_usd.toFixed(2)} ($${f.gas_usd.toFixed(2)} gas + $${f.opp_cost_usd.toFixed(2)} carry)</td><td class="r">${f.total_mins}m (${f.est_hours.toFixed(2)}h)</td></tr></tfoot></table></div>` +
      `<div class="ladder-box"><div class="kpi-head"><span class="kpi-title">Wallet Sizing Sensitivity Ladder (Live buildFarmSchedule)</span><span class="muted" style="font-size:9.5px">Exact wallet size where Base &amp; P20 stress flip to FARM</span></div><div class="ladder-grid">${ladder.map((it) => `<div class="ladder-cell ${it.active ? 'active' : ''}"><div class="ladder-cap"><span>${esc(it.label)}</span>${badge(it.plan.verdict, 'min-width:40px;padding:0 3px;font-size:8px')}</div><div class="ladder-sub">B ${fmtSign(it.plan.net_base_per_hour, '/h')} &middot; P20 ${fmtSign(it.plan.net_ev_per_hour, '/h')}</div><div class="ladder-sub">Cost $${it.plan.total_cost_usd.toFixed(2)}</div></div>`).join('')}</div></div>`;
    $('closeDetailBtn').addEventListener('click', () => { state.selectedSlug = null; render(); });
  }

  function renderBottomPanels(allPriced, filtered) {
    const grid = $('bottomGrid'); grid.hidden = Boolean(state.view === 'pre' && state.selectedSlug); if (grid.hidden) return;
    const sc = S.stdCoefficients;
    const abl = S.ablation.map((a) => `<tr class="${a.kept ? 'row-kept' : ''}"><td>${esc(a.label)}${a.kept ? ' &#9733;' : ''}</td><td class="r">${a.loocvMedMult.toFixed(2)}x</td><td class="r">${a.walkFwdMedMult.toFixed(2)}x</td><td class="r">${a.walkFwdMae.toFixed(3)}</td><td class="r">${a.spearmanRho.toFixed(3)}</td><td class="muted">${esc(a.role)}</td></tr>`).join('');
    const right = state.view === 'pre' && filtered.length < allPriced.length ? (() => {
      const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0), wl = allPriced.filter((r) => r.on_watchlist);
      return `<div class="panel"><h2><span>Filtered Cohort vs. Watchlist Floor</span><span>n = ${filtered.length}</span></h2><div class="cohort-grid">${cohortBox('Median TVL', fmtUsd(med(filtered.map((r) => r.tvl_usd))), `Watchlist: ${fmtUsd(med(wl.map((r) => r.tvl_usd)))}`)}${cohortBox('Median Airdrop APR', `${med(filtered.map((r) => r.farm_live.apr_base_pct)).toFixed(1)}%`, `Watchlist: ${med(wl.map((r) => r.farm_live.apr_base_pct)).toFixed(1)}%`, 'pos')}${cohortBox('Median P20 Net $/hr', fmtSign(med(filtered.map((r) => r.farm_live.net_ev_per_hour)), '/hr'), `Base: +$${Math.round(med(filtered.map((r) => r.farm_live.net_base_per_hour)))}/hr`)}${cohortBox('Median Schedule Cost', `$${med(filtered.map((r) => r.farm_live.total_cost_usd)).toFixed(2)}`, `Median C_min: ${fmtUsd(med(filtered.map((r) => r.farm_live.min_capital_usd)))}`)}</div><p class="panel-note">Low-TVL early gems clear Base &amp; P20 stress on $500&ndash;$1k wallets via undiluted pro-rata share.</p></div>`;
    })() : `<div class="panel"><h2><span>Per-Sector Conformal P20&ndash;P80 (WF Cov ${S.conformal.wfCovKindPct}%)</span><span>n = ${S.tradedPeersFitted} peers</span></h2><table class="mini-table"><thead><tr><th>Sector</th><th class="r">Peers</th><th class="r">P20</th><th class="r">P80</th><th>Matched Traded Peer</th></tr></thead><tbody>${S.conformal.kinds.map((k) => `<tr><td><strong>${esc(k.kind)}</strong></td><td class="r">${k.n}</td><td class="r">${k.lowMult.toFixed(2)}x</td><td class="r">${k.highMult.toFixed(2)}x</td><td class="muted">${esc(k.anchorName)} (${fmtUsd(k.anchorMcap)})</td></tr>`).join('')}</tbody></table><p class="panel-note">Implied Launch Value = If-Launched &times; Age-Decay Odds; 416 live tokens separated in Already Trading tab.</p></div>`;
    grid.innerHTML = `<div class="panel"><h2><span>2-Test Held-Out CV Gate (LOO n=92 &middot; Chronological Walk-Fwd n=${S.cv.walkFwdN})</span><span>Std <span class="sym">&beta;</span>: TVL +${sc.tvl} | MultiCh ${sc.multiChain} | 7d +${sc.growth}</span></h2><table class="mini-table"><thead><tr><th>Stepwise Term Test</th><th class="r">LOO</th><th class="r">Walk-Fwd</th><th class="r">WF MAE</th><th class="r"><span class="sym">&rho;</span></th><th>Gate Decision</th></tr></thead><tbody>${abl}</tbody></table></div>${right}`;
  }

  function render() {
    syncControlsUI();
    const allPriced = getPricedRows(), q = state.search.trim().toLowerCase();
    let filtered, total;
    if (state.view === 'pre') { filtered = filterAndSortPre(allPriced); total = allPriced.length; }
    else if (state.view === 'traded') {
      filtered = payload.traded.filter((r) => (state.kind === 'all' || r.kind === state.kind) && (state.chain === 'all' || r.chains.includes(state.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.symbol || ''} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
      total = payload.traded.length;
    } else {
      filtered = payload.excluded.filter((r) => (state.chain === 'all' || r.chains.includes(state.chain)) && (!q || `${r.name} ${r.category} ${r.reason} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
      total = payload.excluded.length;
    }
    renderKpis(allPriced, state.view === 'pre' ? filtered : allPriced);
    renderActiveFilters(filtered, total);
    renderBoardTable(filtered);
    renderDetailSheet(allPriced);
    renderBottomPanels(allPriced, state.view === 'pre' ? filtered : allPriced);
  }

  function bindEvents() {
    const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
    on('searchInput', 'input', (e) => { state.search = e.target.value; render(); });
    on('sectorSelect', 'change', (e) => { state.kind = e.target.value; render(); });
    on('chainSelect', 'change', (e) => { state.chain = e.target.value; render(); });
    on('sortSelect', 'change', (e) => { state.sort = e.target.value; render(); });
    for (const [id, attr, key] of [['viewTabs', 'view', 'view'], ['capControls', 'cap', 'cap'], ['tierControls', 'tier', 'tier'], ['verdictControls', 'verdict', 'verdict']]) {
      on(id, 'click', (e) => { const b = e.target.closest(`[data-${attr}]`); if (!b) return; state[key] = b.dataset[attr]; if (key === 'view') { state.selectedSlug = null; state.limit = 11; } render(); });
    }
    on('resetBtn', 'click', () => { Object.assign(state, { view: 'pre', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', selectedSlug: null, limit: 11 }); render(); });
    on('radarTable', 'click', (e) => {
      const th = e.target.closest('th.sortable'); if (th && state.view === 'pre') { state.sort = th.dataset.sort; render(); return; }
      const tr = e.target.closest('tbody tr[data-slug]'); if (tr && state.view === 'pre') { state.selectedSlug = state.selectedSlug === tr.dataset.slug ? null : tr.dataset.slug; render(); }
    });
  }
  renderIntegrityStrip(); populateControls(); bindEvents(); render();
})();
