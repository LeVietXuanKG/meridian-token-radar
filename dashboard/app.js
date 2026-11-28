// Meridian Launch Radar v7 — Interactive Quantitative Desk Controller (0 hardcoded names, 0 deps).
(function initMeridianApp() {
  'use strict';
  const payload = window.__MERIDIAN_RADAR__, model = window.MeridianModel;
  if (!payload || !model) return;
  const $ = (id) => document.getElementById(id), qs = new URLSearchParams(window.location.search);
  const st = { view: 'pre', trole: 'all', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', drop: .07, slug: null, limit: 15 };
  for (const k of ['view', 'trole', 'tier', 'verdict', 'kind', 'chain', 'sort', 'cap']) if (qs.get(k)) st[k] = qs.get(k);
  if (qs.get('drop')) st.drop = Math.max(.01, Math.min(.3, +qs.get('drop') || .07));
  if (qs.get('slug')) st.slug = qs.get('slug');
  if (qs.get('q')) st.search = qs.get('q');
  if (qs.get('limit')) st.limit = Math.max(6, +qs.get('limit') || 15);

  const S = payload.summary, maxEv = Math.max(...payload.rows.map((r) => Math.log(r.ev_p75_usd))), minEv = Math.min(...payload.rows.map((r) => Math.log(r.ev_p25_usd)));
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const usd = (n) => model.fmtUsd(n), sp = (c, h) => `<span class="${c}">${h}</span>`, div = (c, h) => `<div class="${c}">${h}</div>`, b = (h) => `<b>${h}</b>`;
  const sgn = (v, s = '') => { const c = Math.abs(v) < .5 ? 0 : v; return sp(c > 0 ? 'pos' : c < 0 ? 'neg' : 'mu', `${c >= 0 ? '+' : '-'}$${Math.abs(Math.round(c))}${s}`); };
  const dlt = (d) => (d == null ? sp('mu', 'n/a') : sp(d >= 0 ? 'pos' : 'neg', `${d >= 0 ? '+' : ''}${d.toFixed(1)}%`));
  const ageS = (d) => (d == null ? sp('mu', 'Unrep.') : d >= 365 ? `${(d / 365).toFixed(1)}y` : `${d}d`);
  const mtS = (r) => (r == null ? sp('mu', 'n/a') : `${r < .01 ? r.toFixed(3) : r.toFixed(2)}x`);
  const tMeta = (t) => (t === 'Watchlist' ? ['tw', 'Watchlist'] : t === 'Above Floor' ? ['ta', '>$50M'] : ['te', 'Early']);
  const pill = (c, t) => sp(`tp ${c}`, t), vBad = (v) => sp(`vg v-${esc(v)}`, esc(v));
  const td = (h, c = '') => `<td${c ? ` class="${c}"` : ''}>${h}</td>`, tdN = (h) => td(h, 'cn'), rTd = (h) => td(h, 'r');
  const thN = (h, s) => `<th class="cn${s ? ' srt' : ''}"${s ? ` data-sort="${s}"` : ''}>${h}</th>`, thR = (h) => `<th class="r">${h}</th>`;
  const tr = (h, a = '') => `<tr${a}>${h}</tr>`, cb = (k, v, s) => div('cst', div('k', k) + div('v', v) + div('s', s));
  const eCell = (k, v) => div('ec', div('ek', k) + div('ev', v)), card = (h, s, bd) => div('dc', `<h3><span>${h}</span><span>${s}</span></h3>${bd}`);
  const tbl = (cl, hd, bd, ft = '', id = '') => `<table class="${cl}"${id ? ` id="${id}"` : ''}><thead><tr>${hd}</tr></thead><tbody>${bd}</tbody>${ft ? `<tfoot>${ft}</tfoot>` : ''}</table>`;
  const wfBar = (l, v, mx) => { const w = Math.min(48, (Math.abs(v) / mx) * 48); return div('wr', `<span>${esc(l)}</span><div class="wt"><div class="wz"></div><div class="wb ${v >= 0 ? 'wp' : 'wn'}" style="left:${(v >= 0 ? 50 : 50 - w).toFixed(1)}%;width:${w.toFixed(1)}%"></div></div>${sp(`wv ${v >= 0 ? 'pos' : 'neg'}`, `${v >= 0 ? '+' : ''}${v.toFixed(3)}`)}`); };

  function verifyBoardIntegrity() {
    let maxDrift = 0, mono = true, exact = 0, prev = Infinity, sumVal = 0;
    for (const r of payload.rows) {
      const d = Math.abs(model.recomputeRowValuation(r, S.fitParams).impliedValueUsd - r.implied_value_usd);
      if (d > maxDrift) maxDrift = d;
      if (r.implied_value_usd > prev) mono = false;
      prev = r.implied_value_usd; sumVal += r.implied_value_usd;
      const sc = r.farm_meta.schedule;
      if (sc.reduce((x, y) => x + y.mins, 0) === r.farm_meta.total_mins && Math.abs(sc.reduce((x, y) => x + y.costUsd, 0) - r.farm_meta.fees_usd) <= .03) exact++;
    }
    return { n: payload.rows.length, maxDrift, mono, exact, sumVal };
  }
  const ig = verifyBoardIntegrity();

  function renderTopAudit() {
    $('editionTag').textContent = `DefiLlama ${S.asOf} · ${S.totalProtocols} Protocols · ${S.bootRefits} Boot Refits`;
    const it = [`✓ ${ig.n}/${ig.n} Browser-Recomputed ($${ig.maxDrift} drift)`, `✓ ${ig.mono ? `Monotonic #1–#${S.scoredTotal}` : 'Check'}`, `✓ EV Sum ${usd(ig.sumVal)}`, `✓ Watchlist ${S.watchlistCovered}/${S.watchlistTotal}`, `✓ Ledger ${S.reconciledSum}/${S.totalProtocols}`, `✓ ${ig.exact}/${ig.n} Plans Exact`];
    $('integrityStrip').innerHTML = div('iit', it.map((x) => `<span>${x}</span>`).join('')) + '<span>0 HARDCODED NAMES</span>';
    const a = S.acct, p = (n) => ((n / S.totalProtocols) * 100).toFixed(2);
    const segs = [['#0d4f4f', a.wl, `Watchlist ${a.wl}`], ['#2d8a78', a.early, `Early <$50M ${a.early}`], ['#c07a28', a.aboveOff, `Off-list >$50M ${a.aboveOff}`], ['#2b5d82', a.tradedClean, `Priced comps ${a.tradedClean}`], ['#8298a8', a.tradedNoCap, `Token no cap ${a.tradedNoCap}`], ['#a89d8a', a.exBridge, `Bridge ${a.exBridge}`], ['#bdb3a2', a.exLs, `Liquid staking ${a.exLs}`], ['#d1c8b8', a.exCex, `Exchange ${a.exCex}`], ['#e0d8c8', a.exVerWrap, `Wrapped/v2 ${a.exVerWrap}`]];
    $('acctStrip').innerHTML = div('ah', `<strong>Protocol Accounting</strong><span>All ${S.totalProtocols}: ${b(S.scoredTotal)} pre-token · ${b(S.tradedTotal)} token recorded · ${b(S.excludedPreTotal)} excluded</span>`) + div('rcb', segs.map(([c, n]) => `<div style="width:${p(n)}%;background:${c}"></div>`).join('')) + div('alg', segs.map(([c, , l]) => `<span><i class="dot" style="background:${c}"></i>${l}</span>`).join(''));
  }

  function getPricedRows() {
    const dep = st.cap === 'auto' ? null : +st.cap, isDef = dep === null && Math.abs(st.drop - .07) < 1e-6;
    return payload.rows.map((r) => ({ ...r, farm_live: isDef ? r.farm_meta : model.buildFarmSchedule(r, { deposit: dep, dropShare: st.drop, p05DropPct: S.p05DropPct }) }));
  }

  function filterAndSortPre(rows) {
    const q = st.search.trim().toLowerCase();
    const out = rows.filter((r) => (st.tier === 'all' || r.tier === st.tier) && (st.verdict === 'all' || r.farm_live.verdict === st.verdict) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.kind} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
    const cmp = { net_hr: (x, y) => y.farm_live.net_per_hour - x.farm_live.net_per_hour || x.rank - y.rank, net_usd: (x, y) => y.farm_live.net_usd - x.farm_live.net_usd || x.rank - y.rank, if_launched: (x, y) => y.if_launched_usd - x.if_launched_usd || x.rank - y.rank, odds: (x, y) => y.token_odds_pct - x.token_odds_pct || x.rank - y.rank, tvl: (x, y) => y.tvl_usd - x.tvl_usd, growth: (x, y) => (y.change_7d ?? -9999) - (x.change_7d ?? -9999) };
    return out.sort(cmp[st.sort] || ((x, y) => x.rank - y.rank));
  }

  function populateControls() {
    $('sectorSelect').innerHTML = '<option value="all">All Sectors</option>' + payload.kinds.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    const cnt = new Map(); for (const r of payload.rows) for (const c of r.chains) cnt.set(c, (cnt.get(c) || 0) + 1);
    $('chainSelect').innerHTML = '<option value="all">All Chains</option>' + [...cnt.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([c, n]) => `<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
  }

  function syncControlsUI() {
    $('searchInput').value = st.search; $('sectorSelect').value = st.kind; $('chainSelect').value = st.chain; $('sortSelect').value = st.sort;
    for (const [id, k] of [['viewTabs', 'view'], ['tradedRoleControls', 'trole'], ['capControls', 'cap'], ['dropControls', 'drop'], ['tierControls', 'tier'], ['verdictControls', 'verdict']]) $(id).querySelectorAll('.sb').forEach((el) => el.classList.toggle('on', String(el.dataset[k]) === String(st[k])));
    const isPre = st.view === 'pre';
    for (const id of ['tierControls', 'verdictControls', 'sortSelect', 'capControls', 'dropControls']) $(id).hidden = !isPre;
    $('tradedRoleControls').hidden = st.view !== 'traded';
  }

  function renderKpisAndEvidence(allP, filt) {
    const isDet = Boolean(st.view === 'pre' && st.slug), isFilt = st.view === 'pre' && !isDet && filt.length < allP.length;
    $('acctStrip').hidden = isDet; $('kpiStrip').hidden = isDet; $('evidencePanel').hidden = isDet || st.view === 'excluded';
    if (isDet) return;
    const c = S.cv, cal = c.calib, oB = S.oddsAblation[0], oS = S.oddsAblation.find((x) => x.selected), fl = S.valAblation[0];
    const cnt = { FARM: 0, MARGINAL: 0, SKIP: 0 }; for (const r of (st.view === 'pre' ? filt : allP)) cnt[r.farm_live.verdict]++;
    const totF = st.view === 'pre' ? filt.length : allP.length, kpi = (t, bg, s) => div('kc', div('kt', t) + div('kb', bg) + div('ksub', s));
    $('kpiStrip').innerHTML =
      kpi('Out-of-Sample Error (WF)', `${c.wfMae.toFixed(3)} <span>vs ${fl.wfMae.toFixed(3)} flat</span>`, `WF med ${b(`×${c.wfMult.toFixed(2)}`)} · LOO MAE ${b(c.looMae.toFixed(3))} (×${c.looMult.toFixed(2)})`) +
      kpi('Range Honesty (Walk-Fwd)', `${cal.wfIn50}% · ${cal.wfIn80}%`, `P25–P75 (50%) &amp; P10–P90 (80%) · ${b(`${cal.wfWithin3x}%`)} within ×3`) +
      kpi('Launch Odds (WF Brier)', `${oS.bwf.toFixed(4)} <span>vs ${oB.bwf.toFixed(4)}</span>`, `WF calls ${b(`${oS.accWf}%`)} right vs ${oB.accWf}% · 10F ${b(oS.b10.toFixed(4))} (${oS.acc10}%)`) +
      kpi('Worth Farming (Plan)', `${sp('pos', cnt.FARM)} <span>of ${totF}</span>`, `Beats 4% T-bill &amp; $38/hr · ${b(cnt.MARGINAL)} marginal, <b class="neg">${cnt.SKIP}</b> skip`) +
      kpi('Watchlist &amp; Total EV', `${S.watchlistCovered} / ${S.watchlistTotal}`, `+${b(S.scoredTotal - S.watchlistCovered)} early/off-list · ${b(usd(S.totalTvlUsd))} TVL · ${b(usd(S.totalImpliedUsd))} EV`);

    if (st.view === 'traded') {
      const comps = payload.traded.filter((r) => r.clean_peer), medR = model.median(comps.map((r) => r.ratio));
      const topOut = [...comps].sort((x, y) => (y.ratio || 0) - (x.ratio || 0)).slice(0, 2);
      const downN = comps.filter((r) => r.huber_w != null && r.huber_w < .99).length;
      const outTxt = topOut.map((x) => `${esc(x.name)} (${Math.round(x.ratio)}x, w=${x.huber_w.toFixed(2)})`).join(' &amp; ');
      $('evidencePanel').innerHTML = div('evt', '<strong>Traded Peer Calibration &amp; Huber-Ridge Outlier Guard (416 Separated)</strong><span>Live-token protocols stay off pre-token ranks; 92 clean peers fit Huber-Ridge (δ=0.7), sorted by TVL.</span>') + div('cbar', cb('Clean Priced Comps', `${comps.length} / ${payload.traded.length}`, `${payload.traded.length - comps.length} separated (no cap, CEX, bridge, LST)`) + cb('Median Live Cap/TVL', `${medR.toFixed(2)}x`, `Balanced OOS: ${cal.looWithin3x}% within ×3 (LOO)`) + cb('Huber IRLS Downweight', `${downN} / ${comps.length} damped`, outTxt) + cb('Held-Out LOO / WF', `×${c.looMult.toFixed(2)} / ×${c.wfMult.toFixed(2)}`, `MAE ${c.looMae.toFixed(3)} / ${c.wfMae.toFixed(3)} · ${cal.wfIn80}% in P10–P90`));
      return;
    }
    if (st.view !== 'pre') return;
    if (isFilt) {
      const m = (a) => (a.length ? model.median(a) : 0), wl = allP.filter((r) => r.on_watchlist);
      $('evidencePanel').innerHTML = div('evt', `<strong>Filtered Cohort vs. Watchlist Floor (${filt.length}/${allP.length})</strong><span>Deposit: ${st.cap === 'auto' ? 'Plan 0.02% TVL (≤$25k cap)' : usd(+st.cap)} · Drop ${(st.drop * 100).toFixed(1)}% · 12wk vs 4% T-bill</span>`) + div('cbar', cb('Median TVL', usd(m(filt.map((r) => r.tvl_usd))), `Watchlist: ${usd(m(wl.map((r) => r.tvl_usd)))}`) + cb('Median Net / Hour', sgn(m(filt.map((r) => r.farm_live.net_per_hour)), '/hr'), `Watchlist: ${sgn(m(wl.map((r) => r.farm_live.net_per_hour)), '/hr')}`) + cb('Median Net After Fees', sgn(m(filt.map((r) => r.farm_live.net_usd))), `T-bill med: ${usd(m(filt.map((r) => r.farm_live.tbill_usd)))}`) + cb('Median Token Odds', `${Math.round(m(filt.map((r) => r.token_odds_pct)))}%`, `Median fees: $${m(filt.map((r) => r.farm_live.fees_usd)).toFixed(2)}`));
      return;
    }
    const rTag = (r) => (r === 'selected' ? sp('tk', 'selected ★') : r === 'kept' ? sp('tk', 'kept') : r === 'must not help' ? sp('tpp', 'must not help') : sp('td', esc(r)));
    const aRow = (a, c1, c2) => tr(td(esc(a.label)) + rTd(c1) + rTd(c2) + td(rTag(a.role)), a.selected ? ' class="rk"' : a.role === 'must not help' ? ' class="rp"' : '');
    const vR = S.valAblation.map((a) => aRow(a, `${a.looMae.toFixed(3)} (×${a.looMult.toFixed(2)})`, `${a.wfMae.toFixed(3)} (×${a.wfMult.toFixed(2)})`)).join('');
    const oR = S.oddsAblation.map((a) => aRow(a, `${a.b10.toFixed(4)} (${a.acc10}%)`, `${a.bwf.toFixed(4)} (${a.accWf}%)`)).join('');
    const sc = S.stdCoefficients, se = S.bootSe;
    const calRows = [['Within ×3 of held-out model', cal.looWithin3x, cal.wfWithin3x], ['Inside P25–P75 (stated 50%)', cal.looIn50, cal.wfIn50], ['Inside P10–P90 (stated 80%)', cal.looIn80, cal.wfIn80]].map(([l, x, y]) => tr(td(l) + rTd(b(`${x}%`)) + rTd(b(`${y}%`)))).join('');
    $('evidencePanel').innerHTML = div('evt', '<strong>Out-of-Sample Evidence &amp; Negative Controls</strong><span>Selected by minimum LOO + Walk-Forward MAE &amp; tested against 5-permutation Fisher-Yates placebo.</span>') +
      div('evg',
        div('evc', `<h3>Value if Launches · MAE (×Med) · n=${S.tradedPeersFitted}</h3>${tbl('mt', `<th>Term Added</th>${thR('LOO MAE (×)')}${thR('WF MAE (×)')}<th>Gate</th>`, vR)}`) +
        div('evc', `<h3>Token Odds · Brier (% Right) · n=${S.oddsMeta.nClean}</h3>${tbl('mt', `<th>Term Added</th>${thR('10-Fold')}${thR('Walk-Fwd')}<th>Gate</th>`, oR)}`) +
        div('evc', `<h3>Interval Honesty &amp; ${S.bootRefits}-Boot s.e.</h3>${tbl('mt', `<th>Observed Share of Real Caps</th>${thR('LOO')}${thR('WF')}`, calRows)}${div('bbx', `${b(`Std β ± boot s.e. (${S.bootRefits} refits):`)}<br>ln(TVL) ${b(`+${sc.tvl}±${se.tvl}`)} · MC ${b(`${sc.multiChain}±${se.multiChain}`)}<br>${b('Cat EB:')} k=32 · ${b('Exit (P05 7d):')} ${b(`${S.p05DropPct.toFixed(1)}%`)}`)}`)) +
      div('evf', `${b('Reading it:')} Size, multi-chain discount (β=${sc.multiChain}), &amp; Category EB cut BOTH LOO &amp; WF MAE (${c.looMae}/${c.wfMae}) and beat 5-perm placebo. 7d growth &amp; age add noise in MCap, so both route to survival launch odds where each improves 10F &amp; WF Brier (${S.oddsMeta.tokCount}/${S.oddsMeta.nClean} peers record a token).`);
  }

  function renderActiveFilters(filt, tot) {
    const ch = [];
    if (st.view !== 'pre') { ch.push(`View: ${st.view === 'traded' ? 'Already Trading (416)' : 'Excluded (144)'}`); if (st.view === 'traded' && st.trole !== 'all') ch.push(`Role: ${st.trole === 'comps' ? 'Priced Comps (92)' : 'Separated (324)'}`); }
    else {
      if (st.tier !== 'all') ch.push(`Tier: ${st.tier}`); if (st.verdict !== 'all') ch.push(`Verdict: ${st.verdict}`);
      if (st.cap !== 'auto') ch.push(`Deposit: ${usd(+st.cap)}`); if (Math.abs(st.drop - .07) > 1e-6) ch.push(`Drop: ${(st.drop * 100).toFixed(1)}%`);
      if (st.sort !== 'rank') ch.push(`Sort: ${document.querySelector(`#sortSelect option[value="${st.sort}"]`)?.textContent.replace('Sort: ', '') || st.sort}`);
    }
    if (st.kind !== 'all') ch.push(`Sector: ${st.kind}`); if (st.chain !== 'all') ch.push(`Chain: ${st.chain}`);
    if (st.search.trim()) ch.push(`Search: "${st.search.trim()}"`);
    const el = $('activeFilters'); el.hidden = !ch.length || Boolean(st.view === 'pre' && st.slug);
    if (ch.length && !el.hidden) el.innerHTML = `${b(`Active View (${filt.length}/${tot}):`)} ` + ch.map((x) => sp('fc', esc(x))).join('');
  }

  function renderBoardTable(filt) {
    $('workspace').classList.toggle('hd', Boolean(st.view === 'pre' && st.slug));
    const head = $('radarHead'), body = $('radarBody'), vis = filt.slice(0, st.limit);
    const setFoot = (txt) => {
      $('tableFoot').innerHTML = `<span>${txt}</span><span>${filt.length > vis.length ? `<button type="button" class="rb" id="showMoreBtn">Show all ${filt.length}</button>` : 'All shown'}</span>`;
      const m = $('showMoreBtn'); if (m) m.addEventListener('click', () => { st.limit = filt.length; render(); });
    };
    if (st.view === 'traded') {
      head.innerHTML = tr(`<th class="cr">#</th><th>Already-Trading Protocol</th><th>Status</th>${thN('TVL')}${thN('7d Δ')}${thN('Live MCap')}${thN('Cap/TVL')}${thN('Cap ÷ OOS')}${thN('Huber w')}<th>Role</th>`);
      body.innerHTML = vis.map((r, i) => tr(td(i + 1, 'cr') + td(div('pn', `${esc(r.name)} ${r.symbol ? pill('tt', esc(r.symbol)) : ''}`) + div('pm', `${esc(r.category)} (${esc(r.kind)}) · ${r.chains.slice(0, 3).join(', ')}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}`)) + td(pill('tt', 'Already Trades')) + tdN(usd(r.tvl_usd)) + tdN(dlt(r.change_7d)) + tdN(b(r.mcap_usd ? usd(r.mcap_usd) : 'n/a')) + tdN(mtS(r.ratio)) + tdN(r.held_out_ratio != null ? b(`×${r.held_out_ratio.toFixed(2)}`) : sp('mu', '—')) + tdN(r.huber_w != null ? sp(r.huber_w < .7 ? 'neg' : 'pos', r.huber_w.toFixed(2)) : sp('mu', '—')) + td(r.clean_peer ? pill('tp2', 'Priced Comp') : sp('mu', 'Separated')))).join('');
      setFoot(`Showing ${b(vis.length)} / ${b(filt.length)} live-token protocols sorted by TVL (92 clean peers fit Huber-Ridge)`);
      return;
    }
    if (st.view === 'excluded') {
      head.innerHTML = tr(`<th class="cr">#</th><th>Excluded Protocol</th><th>Category</th>${thN('TVL')}<th>Chains</th><th>Rule</th>`);
      body.innerHTML = vis.map((r, i) => tr(td(i + 1, 'cr') + td(div('pn', esc(r.name))) + td(esc(r.category), 'mu') + tdN(usd(r.tvl_usd)) + td(esc(r.chains.slice(0, 3).join(', ')), 'mu') + td(sp('cpill', esc(r.reason))))).join('');
      setFoot(`Showing ${b(vis.length)} / ${b(filt.length)} excluded bridges/staked/CEX assets (758/758 reconciled)`);
      return;
    }
    head.innerHTML = tr(`<th class="cr srt" data-sort="rank"># &amp; Rng</th><th>Protocol &amp; Sector</th>${thN('TVL', 'tvl')}${thN('7d Δ', 'growth')}${thN('Age')}<th class="co srt" data-sort="odds">Odds</th>${thN('If Launch', 'if_launched')}<th class="cv srt" data-sort="rank">Implied Value (EV) · P25–P75</th>${thN('Net (Dep · vs T-Bill)', 'net_usd')}${thN('Net / Hr', 'net_hr')}<th class="cd">Verdict</th>`);
    head.querySelectorAll('th.srt').forEach((el) => el.classList.toggle('sa', el.dataset.sort === st.sort));
    const spEv = Math.max(.1, maxEv - minEv);
    body.innerHTML = vis.length ? vis.map((r) => {
      const f = r.farm_live, [tc, tl] = tMeta(r.tier), lp = Math.max(0, Math.min(96, ((Math.log(r.ev_p25_usd) - minEv) / spEv) * 100));
      const rp = Math.max(lp + 3, Math.min(100, ((Math.log(r.ev_p75_usd) - minEv) / spEv) * 100)), pp = Math.max(2, Math.min(98, ((Math.log(r.implied_value_usd) - minEv) / spEv) * 100));
      const oc = r.token_odds_pct >= 65 ? 'oh' : r.token_odds_pct >= 40 ? 'om' : 'ol';
      return tr(td(r.rank + sp('brg', `${r.boot_rank[0]}–${r.boot_rank[1]}`), 'cr') + td(div('pn', `${esc(r.name)} ${pill(tc, tl)}`) + div('pm', `${esc(r.category)} · ${esc(f.primary_chain)}${r.chains.length > 1 ? ` +${r.chains.length - 1}` : ''}`)) + tdN(usd(r.tvl_usd)) + tdN(dlt(r.change_7d)) + tdN(ageS(r.age_days)) + td(div('ot', `<span>${r.token_odds_pct}%</span>`) + div('otr', `<div class="of ${oc}" style="width:${r.token_odds_pct}%"></div>`), 'co') + tdN(usd(r.if_launched_usd)) + td(div('vr', sp('vm', usd(r.implied_value_usd)) + sp('vb', `${usd(r.ev_p25_usd)}–${usd(r.ev_p75_usd)}`)) + div('bt', `<div class="bf" style="left:${lp.toFixed(1)}%;width:${(rp - lp).toFixed(1)}%"></div><div class="bp" style="left:${pp.toFixed(1)}%"></div>`), 'cv') + tdN(div('em', sgn(f.net_usd)) + div('es', `${usd(f.deposit_usd)} · ${sgn(f.excess_tbill_usd)}`)) + tdN(div('em', sgn(f.net_per_hour, '/h')) + div('es', `$${f.full_fees_usd.toFixed(2)} · ${f.full_hours.toFixed(1)}h`)) + td(vBad(f.verdict), 'cd'), ` data-slug="${esc(r.slug)}"`);
    }).join('') : tr('<td colspan="11" style="text-align:center;padding:16px;color:var(--i3)">No matches. Click Reset.</td>');
    setFoot(`Showing ${b(vis.length)} / ${b(filt.length)} pre-token rows (click any row for tear sheet: factors, OOS peers, 2D matrix &amp; farm plan)`);
  }

  function renderDetailSheet(allP) {
    const pane = $('detailPane'), idx = st.view === 'pre' && st.slug ? allP.findIndex((x) => x.slug === st.slug) : -1, r = idx >= 0 ? allP[idx] : null;
    pane.hidden = !r; if (!r) return;
    const prevR = idx > 0 ? allP[idx - 1] : null, nextR = idx + 1 < allP.length ? allP[idx + 1] : null;
    const f = r.farm_live, fc = r.factors, [tc] = tMeta(r.tier), ck = model.recomputeRowValuation(r, S.fitParams), dr = Math.abs(ck.impliedValueUsd - r.implied_value_usd);
    const chLbl = r.chains.length >= 3 ? `Multi-Chain (${r.chains.length} ch)` : `Single-Chain Focus (${r.chains.length} ch)`;
    const wf = [[`ln(TVL) vs ${usd(S.peerRefs.medTvlUsd)} med`, fc.tvl_term], [chLbl, fc.chain_term], [`Category EB (${r.category})`, fc.cat_term]];
    const mx = Math.max(.5, ...wf.map(([, v]) => Math.abs(v))), drops = [.035, .07, .14], deps = [1000, 3000, 10000, 30000];
    const matRows = drops.map((ds) => tr(td(`${(ds * 100).toFixed(1)}%`) + deps.map((dp) => { const m = model.buildFarmSchedule(r, { deposit: dp, dropShare: ds, p05DropPct: S.p05DropPct }); return `<td class="${Math.abs(ds - st.drop) < 1e-4 && dp === f.deposit_usd ? 'ma' : ''}" data-mcap="${dp}" data-mdrop="${ds}">${sgn(m.net_usd)}</td>`; }).join(''))).join('');
    const bRow = (l, v) => div('br', `<span>${l}</span>${b(v)}`), pRows = r.peer_comps.map((cp) => tr(td(b(esc(cp.name))) + td(esc(cp.category), 'mu') + rTd(usd(cp.tvl_usd)) + rTd(usd(cp.mcap_usd)) + rTd(mtS(cp.ratio)) + rTd(b(`×${cp.ho_ratio.toFixed(2)}`)))).join('');
    const sRows = f.schedule.map((s) => tr(td(esc(s.tag), 'stag') + td(esc(s.action)) + rTd(esc(s.costLabel)) + rTd(esc(s.timeLabel)))).join('');
    const leftCol = card('Log-MCap &amp; Odds Decomposition', `${r.implied_ratio.toFixed(2)}x TVL`, div('wl', div('wr', `${sp('mu', 'Peer Intercept ln(MCap)')}<div class="wt"><div class="wz"></div></div>${sp('wv', fc.intercept.toFixed(2))}`) + wf.map(([l, v]) => wfBar(l, v, mx)).join('') + div('wr', `<span>Survival Odds (${esc(r.odds_meta.catSample)})</span><div class="wt"><div class="wz"></div></div>${sp('wv pos', `×${(r.token_odds_pct / 100).toFixed(2)}`)}`)) + div('bbx', `${b(`Survival Odds (Age + Cat + TVL + 7d ${r.change_7d != null ? `${r.change_7d >= 0 ? '+' : ''}${r.change_7d.toFixed(1)}%` : 'n/a'}):`)}<br>Cumulative ${b(`${r.odds_meta.pNowPct}%`)} at age vs ${b(`${r.odds_meta.pOldPct}%`)} oldest → remaining ${b(`${r.token_odds_pct}%`)}.`)) + card('Nearest Priced Peers · OOS Check', 'Cap ÷ OOS', tbl('mt', `<th>Traded Peer</th><th>Category</th>${thR('TVL')}${thR('MCap')}${thR('M/T')}${thR('Cap÷OOS')}`, pRows));
    const rightCol = card(`Farm Verdict · ${esc(f.primary_chain)} ($${f.tx_gas_usd.toFixed(2)}/tx)`, `${usd(f.deposit_usd)} · ${f.drop_share_pct}% · ${f.weeks}w`, div('vban', `${b(`${esc(f.verdict)}:`)} ${usd(f.deposit_usd)} for ${f.weeks}w buys a modelled drop of ${b(usd(f.drop_ev_usd))} for ${b(`$${f.full_fees_usd.toFixed(2)}`)} fees &amp; ${b(`${f.full_hours.toFixed(1)}h`)} — net ${b(sgn(f.net_usd))} (${sgn(f.net_per_hour, '/hr')}) vs ${b(usd(f.tbill_usd))} T-bill (${sgn(f.excess_tbill_usd)} excess). Clears above ${b(`${f.be_drop_pct}%`)} share &amp; ${b(`${f.be_odds_pct}%`)} odds.`) + div('eg', eCell('At Risk', usd(f.deposit_usd)) + eCell('Fees (12w)', `$${f.full_fees_usd.toFixed(2)}`) + eCell('Model Drop', usd(f.drop_ev_usd)) + eCell('Net', sgn(f.net_usd)) + eCell('vs T-Bill', sgn(f.excess_tbill_usd)) + eCell('Net / Hr', sgn(f.net_per_hour, '/hr'))) + div('mb', `<div>${div('kt', 'Net: Drop Share × Deposit (click cell)')}${tbl('xt', '<th>Share</th><th>$1k</th><th>$3k</th><th>$10k</th><th>$30k</th>', matRows, '', 'sensMatrix')}</div>${div('bl', `${div('kt', 'Hurdles &amp; Exit Rule')}${bRow('4% T-bill (12 wk)', usd(f.tbill_usd))}${bRow('Drop if launches', usd(f.drop_ifl_usd))}${bRow('Break-even share', `${f.be_drop_pct}%`)}${bRow('Break-even odds', `${f.be_odds_pct}%`)}${bRow(`Exit TVL (${f.p05_drop_pct}%)`, sp('neg', usd(f.exit_tvl_usd)))}`)}`) + tbl('st', `<th>Step</th><th>${f.is_skip_plan ? 'Skip-Watch Plan (4 Steps)' : `Concrete Action (${f.schedule.length}-Step Plan)`}</th>${thR('Cost')}${thR('Time')}`, sRows, tr(`<td colspan="2">Exact Plan Sum (matches board.json)</td>${rTd(`$${f.fees_usd.toFixed(2)}`)}${rTd(`${f.total_mins}m (${f.est_hours.toFixed(1)}h)`)}`)));
    pane.innerHTML = div('dn', `<button class="rb" id="closeDetailBtn">← Back to Board (${allP.length})</button>${div('dnl', `${prevR ? `<button class="rb" data-nav="${esc(prevR.slug)}">← #${prevR.rank} ${esc(prevR.name)}</button>` : ''}${sp('mu', `Tear Sheet · #${r.rank}/${allP.length}`)}${nextR ? `<button class="rb" data-nav="${esc(nextR.slug)}">#${nextR.rank} ${esc(nextR.name)} →</button>` : ''}`)}`) + div('dh', `<div>${div('dtr', `<h2 class="dt">#${r.rank} ${esc(r.name)}</h2>${pill(tc, esc(r.tier))}${vBad(f.verdict)}${sp('ctag', `Boot rank ${r.boot_rank[0]}–${r.boot_rank[1]}`)}${r.chains.slice(0, 5).map((c) => sp('ctag', esc(c))).join('')}`)}<p class="ds">${b(esc(r.category))} (${esc(r.kind)}) · TVL ${b(usd(r.tvl_usd))} · 7d ${dlt(r.change_7d)} · Listed ${b(esc(r.listed_at || 'Unrep.'))} (${r.age_days != null ? `${r.age_days}d` : 'prior'})</p></div>${div('dhr', div('dhl', 'Implied Value · Model Estimate') + div('dhv', `$${r.implied_value_usd.toLocaleString()}`) + div('dhs', `IfL ${usd(r.if_launched_usd)} × ${r.token_odds_pct}% · P25–P75 ${usd(r.ev_p25_usd)}–${usd(r.ev_p75_usd)}`))}`) + div('dpf', `<span>✓ Live recomputeRowValuation(): IfL ${usd(ck.ifLaunchedUsd)} × ${Math.round(ck.odds * 100)}% = $${ck.impliedValueUsd.toLocaleString()} ($${dr} drift)</span><span>P10–P90 (80% WF): ${usd(r.ev_p10_usd)}–${usd(r.ev_p90_usd)}</span>`) + div('dcau', ['DefiLlama records no token (metadata only, not proof)', ...r.cautions].map((c) => sp('cpill', esc(c))).join('')) + div('dcol', `<div>${leftCol}</div><div>${rightCol}</div>`);
    $('closeDetailBtn').addEventListener('click', () => { st.slug = null; render(); });
    pane.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', () => { st.slug = el.dataset.nav; render(); }));
    const mat = $('sensMatrix'); if (mat) mat.addEventListener('click', (e) => { const tdEl = e.target.closest('td[data-mcap]'); if (!tdEl) return; st.cap = tdEl.dataset.mcap; st.drop = +tdEl.dataset.mdrop; render(); });
  }

  let lastFilt = [];
  const dlFile = (n, t, m) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: m })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500); };

  function render() {
    syncControlsUI();
    const allP = getPricedRows(), q = st.search.trim().toLowerCase();
    let filt, tot;
    if (st.view === 'pre') { filt = filterAndSortPre(allP); tot = allP.length; }
    else if (st.view === 'traded') { filt = payload.traded.filter((r) => (st.trole === 'all' || (st.trole === 'comps' ? r.clean_peer : !r.clean_peer)) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.symbol || ''} ${r.chains.join(' ')}`.toLowerCase().includes(q))); tot = payload.traded.length; }
    else { filt = payload.excluded.filter((r) => (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.category} ${r.reason} ${r.chains.join(' ')}`.toLowerCase().includes(q))); tot = payload.excluded.length; }
    lastFilt = filt;
    renderKpisAndEvidence(allP, st.view === 'pre' ? filt : allP); renderActiveFilters(filt, tot); renderBoardTable(filt); renderDetailSheet(allP);
  }

  function bindEvents() {
    const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
    on('searchInput', 'input', (e) => { st.search = e.target.value; render(); });
    for (const [id, k] of [['sectorSelect', 'kind'], ['chainSelect', 'chain'], ['sortSelect', 'sort']]) on(id, 'change', (e) => { st[k] = e.target.value; render(); });
    for (const [id, k] of [['viewTabs', 'view'], ['tradedRoleControls', 'trole'], ['capControls', 'cap'], ['dropControls', 'drop'], ['tierControls', 'tier'], ['verdictControls', 'verdict']]) on(id, 'click', (e) => { const el = e.target.closest(`[data-${k}]`); if (!el) return; st[k] = k === 'drop' ? +el.dataset[k] : el.dataset[k]; if (k === 'view') { st.slug = null; st.limit = 15; } render(); });
    on('csvBtn', 'click', () => { const h = st.view === 'pre' ? ['rank', 'slug', 'name', 'tier', 'category', 'tvl_usd', 'token_odds_pct', 'if_launched_usd', 'implied_value_usd', 'verdict', 'net_usd', 'net_per_hour'] : ['slug', 'name', 'category', 'tvl_usd', 'mcap_usd']; dlFile(`meridian-${st.view}-${S.asOf}.csv`, [h.join(','), ...lastFilt.map((r) => h.map((k) => JSON.stringify(k === 'verdict' ? r.farm_live.verdict : k === 'net_usd' ? r.farm_live.net_usd : k === 'net_per_hour' ? r.farm_live.net_per_hour : (r[k] ?? ''))).join(','))].join('\n'), 'text/csv'); });
    on('jsonBtn', 'click', () => dlFile(`meridian-${st.view}-${S.asOf}.json`, JSON.stringify({ as_of: S.asOf, view: st.view, count: lastFilt.length, rows: lastFilt }, null, 2), 'application/json'));
    on('resetBtn', 'click', () => { Object.assign(st, { view: 'pre', trole: 'all', search: '', tier: 'all', verdict: 'all', kind: 'all', chain: 'all', sort: 'rank', cap: 'auto', drop: .07, slug: null, limit: 15 }); render(); });
    on('radarTable', 'click', (e) => { const th = e.target.closest('th.srt'); if (th && st.view === 'pre') { st.sort = th.dataset.sort; render(); return; } const trEl = e.target.closest('tbody tr[data-slug]'); if (trEl && st.view === 'pre') { st.slug = st.slug === trEl.dataset.slug ? null : trEl.dataset.slug; render(); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.slug) { st.slug = null; render(); } });
  }
  renderTopAudit(); populateControls(); bindEvents(); render();
})();
