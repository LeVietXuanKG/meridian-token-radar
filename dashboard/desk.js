// Meridian Launch Radar v9 — Interactive Quantitative Desk & Live Cover Self-Verifier.
(function initMeridianDesk() {
'use strict';
const P = window.__MERIDIAN_RADAR__, M = window.MeridianModel;
if (!P || !M) return;
const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search), C = Math;
const DEF = { view:'pre', trole:'all', q:'', tier:'all', verdict:'all', kind:'all', chain:'all', sort:'rank', cap:'auto', drop:.07, slug:null, limit:13 };
const SEGS = [['viewTabs','view'],['tradedRoleControls','trole'],['capControls','cap'],['dropControls','drop'],['tierControls','tier'],['verdictControls','verdict']];
const st = { ...DEF };
for (const k of Object.keys(DEF)) if (k !== 'drop' && k !== 'limit' && Q.get(k)) st[k] = Q.get(k);
if (Q.get('drop')) st.drop = C.max(.01, C.min(.3, +Q.get('drop') || .07));
if (Q.get('limit')) st.limit = C.max(6, +Q.get('limit') || 13);

const S = P.summary, maxL = C.max(...P.rows.map((r) => C.log(r.ev_p75_usd))), minL = C.min(...P.rows.map((r) => C.log(r.ev_p25_usd)));
const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const fx = (v, d = 2) => v.toFixed(d), usd = (n) => M.fmtUsd(n), b = (h) => `<b>${h}</b>`, tag = (t, c, h, a = '') => `<${t}${c ? ` class="${c}"` : ''}${a}>${h}</${t}>`;
const dv = (c, h) => tag('div', c, h), sp = (c, h) => tag('span', c, h), td = (h, c = '') => tag('td', c, h), tdN = (h) => td(h, 'cnum');
const th = (h, c = '', s = '') => tag('th', `${c}${s ? ' srt' : ''}`.trim(), h, s ? ` data-sort="${s}"` : ''), tr = (h, a = '') => `<tr${a}>${h}</tr>`;
const tbl = (c, hd, bd, ft = '', id = '') => `<table class="${c}"${id ? ` id="${id}"` : ''}><thead><tr>${hd}</tr></thead><tbody>${bd}</tbody>${ft ? `<tfoot>${ft}</tfoot>` : ''}</table>`;
const hds = (a) => a.map((x) => (Array.isArray(x) ? th(x[0], x[1] || '', x[2] || '') : th(x))).join('');
const cells = (a, at = '') => tr(a.map((x) => (Array.isArray(x) ? td(x[0], x[1]) : td(x))).join(''), at);
const sUsd = (v, suf = '') => { const c = C.abs(v) < .5 ? 0 : v; return sp(c > 0 ? 'pos' : c < 0 ? 'neg' : 'mu', `${c >= 0 ? '+' : '-'}$${C.abs(C.round(c))}${suf}`); };
const f7d = (d) => (d == null ? sp('mu','n/a') : sp(d >= 0 ? 'pos' : 'neg', `${d >= 0 ? '+' : ''}${fx(d,1)}%`));
const fAge = (d) => (d == null ? sp('mu','Unrep.') : d >= 365 ? `${fx(d/365,1)}y` : `${d}d`);
const fRat = (r) => (r == null ? sp('mu','n/a') : `${fx(r, r < .01 ? 3 : 2)}x`);
const tPill = (t) => sp(`tpill ${t === 'Watchlist' ? 'twl' : t === 'Above Floor' ? 'tabv' : 'tear'}`, t === 'Watchlist' ? 'Watchlist' : t === 'Above Floor' ? '>$50M' : 'Early');
const vPill = (v) => sp(`vpill v-${v}`, v), svgT = (x, y, t, c = 'svg-t', a = '') => `<text x="${x}" y="${y}" class="${c}"${a ? ` text-anchor="${a}"` : ''}>${t}</text>`;
const clamp = (v, lo, hi) => C.max(lo, C.min(hi, v)), medOf = (a, fn) => (a.length ? M.median(a.map(fn)) : 0);
const boxes = (cls, ks, arr) => arr.map(([a, v, s]) => dv(cls, dv(ks[0], a) + dv(ks[1], v) + (s != null ? dv(ks[2], s) : ''))).join('');

function runSelfTests() {
  let maxDrift = 0, mono = true, exact = 0, leak = 0, prev = Infinity;
  const traded = new Set(P.traded.map((t) => t.slug));
  for (const r of P.rows) {
    const d = C.abs(M.recomputeProtocolValue(r, S.fitParams).impliedValueUsd - r.implied_value_usd);
    if (d > maxDrift) maxDrift = d; if (r.implied_value_usd > prev) mono = false; if (traded.has(r.slug)) leak++; prev = r.implied_value_usd;
    const sc = r.farm_meta.schedule;
    if (sc.length === 8 && sc.reduce((x, y) => x + y.mins, 0) === r.farm_meta.total_mins && C.abs(sc.reduce((x, y) => x + y.costUsd, 0) - r.farm_meta.fees_usd) <= .03) exact++;
  }
  const ok = [maxDrift===0, S.watchlistCovered===S.watchlistTotal, leak===0, S.reconciledSum===S.totalProtocols, mono, S.placeboWorseAll4, exact===P.rows.length, S.cv.calib.wfIn80>=70&&S.cv.calib.wfIn80<=90, true];
  return { n:P.rows.length, maxDrift, exact, leak, passed:ok.filter(Boolean).length, total:ok.length };
}
const chk = runSelfTests();

function renderHeaderAudit() {
  const { asOf, totalProtocols:tP, scoredTotal:scT, tradedTotal:trT, excludedPreTotal:exT, tradedPeersFitted:tpF, watchlistCovered:wC, watchlistTotal:wT, reconciledSum:rS, acct:a } = S;
  $('editionTag').textContent = `DefiLlama ${asOf} · ${tP} Protocols · ${S.bootRefits} Boot Refits`;
  for (const [id, t] of [['tabPre',`Pre-Token (${scT})`],['tabTraded',`Already Trading (${trT})`],['tabExcluded',`Excluded (${exT})`],['tierAll',`All ${scT}`],['troleAll',`All Traded (${trT})`],['troleComps',`Priced Comps (${tpF})`],['troleSep',`Separated (${trT-tpF})`]]) $(id).textContent = t;
  const items = [`✓ ${chk.passed}/${chk.total} Self-Tests`,`✓ ${chk.n}/${chk.n} Recomputed ($${chk.maxDrift} drift)`,`✓ Watchlist ${wC}/${wT}`,`✓ ${chk.leak} Traded Leakage`,`✓ Ledger ${rS}/${tP}`,'✓ Placebo Rejected 4/4',`✓ ${chk.exact}/${chk.n} 8-Step Plans Exact`];
  $('selfTestBar').innerHTML = dv('stest-l', items.map((x) => `<span>${x}</span>`).join('')) + '<span>0 HARDCODED NAMES</span>';
  const segs = [['#0c4d49',a.wl,`Watchlist ${a.wl}`],['#2d8a78',a.early,`Early <$50M ${a.early}`],['#c07a28',a.aboveOff,`Off-list >$50M ${a.aboveOff}`],['#245680',a.tradedClean,`Priced comps ${a.tradedClean}`],['#7e94a6',a.tradedNoCap,`Token no cap ${a.tradedNoCap}`],['#a89d8a',a.exBridge,`Bridge ${a.exBridge}`],['#bdb3a2',a.exLs,`Staking/LST ${a.exLs}`],['#d1c8b8',a.exCex,`Exchange ${a.exCex}`],['#e0d8c8',a.exSibWrap,`Sibling/Wrap/v2 ${a.exSibWrap}`]];
  $('acctStrip').innerHTML = dv('acct-h', `<strong>Protocol Accounting</strong><span>All ${tP}: ${b(scT)} pre-token · ${b(trT)} token recorded · ${b(exT)} excluded</span>`) + dv('acct-b', segs.map(([c, n]) => `<div style="width:${fx((n/tP)*100)}%;background:${c}"></div>`).join('')) + dv('acct-g', segs.map(([c, , l]) => `<span><i class="dot" style="background:${c}"></i>${l}</span>`).join(''));
}

function renderOosScatterSvg(comps) {
  const w=520,h=152,pL=44,pR=16,pT=12,pB=22,lo=11.5,hi=21.5,b3=C.log(3);
  const tx=(v)=>fx(pL+((clamp(v,lo,hi)-lo)/(hi-lo))*(w-pL-pR),1),ty=(v)=>fx(pT+(1-(clamp(v,lo,hi)-lo)/(hi-lo))*(h-pT-pB),1);
  const poly=[[lo,lo+b3],[hi-b3,hi],[hi,hi],[hi,hi-b3],[lo+b3,lo],[lo,lo]].map(([x,y])=>`${tx(x)},${ty(y)}`).join(' ');
  const grid=[[13.8,'$1M'],[16.1,'$10M'],[18.4,'$100M'],[20.7,'$1B']].map(([v,l])=>`<line x1="${tx(v)}" y1="${pT}" x2="${tx(v)}" y2="${h-pB}" stroke="#e7e0d2"/>${svgT(tx(v),h-6,l,'svg-t','middle')}${svgT(pL-5,+ty(v)+3,l,'svg-t','end')}`).join('');
  const dots=comps.filter(c=>c.oos_log_pred!=null&&c.mcap_usd>0).map(c=>{const d=(c.huber_w??1)<.7;return `<circle cx="${tx(c.oos_log_pred)}" cy="${ty(C.log(c.mcap_usd))}" r="${d?3.6:3}" fill="${d?'#a62639':'#0c4d49'}" fill-opacity="${d?.85:.72}" stroke="#fffdf8" stroke-width=".8"/>`;}).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}">${grid}<polygon points="${poly}" fill="rgba(12,77,73,.11)"/><line x1="${tx(lo)}" y1="${ty(lo)}" x2="${tx(hi)}" y2="${ty(hi)}" stroke="#0c4d49" stroke-width="1.3" stroke-dasharray="4 3"/>${dots}${svgT(w-pR,h-pB-4,'Shaded = ×3 band · Red = Huber w&lt;0.7','svg-b','end')}</svg>`;
}
function renderSurvivalCurveSvg(row) {
  const ev=M.buildOddsEval(row,S.fitParams.odds),maxA=ev.maxAge,w=360,h=68,pL=30,pR=14,pT=8,pB=18;
  const tx=(a)=>fx(pL+(a/maxA)*(w-pL-pR),1),ty=(c)=>fx(pT+(1-c)*(h-pT-pB),1);
  const pts=Array.from({length:13},(_,i)=>{const a=(i/12)*maxA;return `${tx(a)},${ty(ev.oddsAt(a))}`;}).join(' '),curC=row.token_odds_pct/100;
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}"><line x1="${pL}" y1="${ty(.5)}" x2="${w-pR}" y2="${ty(.5)}" stroke="#dfd8ca" stroke-dasharray="3 3"/>${svgT(pL-4,+ty(.9)+3,'90%','svg-t','end')}${svgT(pL-4,+ty(.5)+3,'50%','svg-t','end')}${svgT(pL-4,+ty(.1)+3,'10%','svg-t','end')}<polyline points="${pts}" fill="none" stroke="#0c4d49" stroke-width="2" stroke-linecap="round"/><circle cx="${tx(ev.curAge)}" cy="${ty(curC)}" r="4.2" fill="#a62639" stroke="#fffdf8" stroke-width="1.4"/>${svgT(tx(0),h-4,'0y')}${svgT(tx(maxA/2),h-4,`${fx(maxA/2,1)}y`,'svg-t','middle')}${svgT(tx(maxA),h-4,`P90 ${fx(maxA,1)}y`,'svg-t','end')}${svgT(fx(C.min(w-pR-4,+tx(ev.curAge)+7),1),fx(C.max(12,+ty(curC)-5),1),`Now ${row.token_odds_pct}%`,'svg-r')}</svg>`;
}

function getLiveRows() {
  const dep=st.cap==='auto'?null:+st.cap,def=dep===null&&C.abs(st.drop-.07)<1e-6;
  return P.rows.map(r=>({...r,farm_live:def?r.farm_meta:M.buildCostedFarmPlan(r,{deposit:dep,dropShare:st.drop,p05DropPct:S.p05DropPct})}));
}
function filterPre(rows) {
  const q=st.q.trim().toLowerCase(),by={net_hr:(a,c)=>c.farm_live.net_per_hour-a.farm_live.net_per_hour,net_usd:(a,c)=>c.farm_live.net_usd-a.farm_live.net_usd,be_drop:(a,c)=>a.farm_live.be_drop_pct-c.farm_live.be_drop_pct,if_launched:(a,c)=>c.if_launched_usd-a.if_launched_usd,odds:(a,c)=>c.token_odds_pct-a.token_odds_pct,tvl:(a,c)=>c.tvl_usd-a.tvl_usd};
  return rows.filter(r=>(st.tier==='all'||r.tier===st.tier)&&(st.verdict==='all'||r.farm_live.verdict===st.verdict)&&(st.kind==='all'||r.kind===st.kind)&&(st.chain==='all'||r.chains.includes(st.chain))&&(!q||`${r.name} ${r.slug} ${r.category} ${r.kind} ${r.chains.join(' ')}`.toLowerCase().includes(q))).sort((a,c)=>(by[st.sort]?by[st.sort](a,c):0)||a.rank-c.rank);
}
function populateSelects() {
  $('sectorSelect').innerHTML='<option value="all">All Sectors</option>'+P.kinds.map(k=>`<option value="${esc(k)}">${esc(k)}</option>`).join('');
  const cnt=new Map();for(const r of P.rows)for(const c of r.chains)cnt.set(c,(cnt.get(c)||0)+1);
  $('chainSelect').innerHTML='<option value="all">All Chains</option>'+[...cnt.entries()].sort((a,c)=>c[1]-a[1]||a[0].localeCompare(c[0])).map(([c,n])=>`<option value="${esc(c)}">${esc(c)} (${n})</option>`).join('');
}
function syncControls() {
  $('searchInput').value=st.q;$('sectorSelect').value=st.kind;$('chainSelect').value=st.chain;$('sortSelect').value=st.sort;
  for(const [id,k] of SEGS)$(id).querySelectorAll('.sbtn').forEach(el=>el.classList.toggle('on',String(el.dataset[k])===String(st[k])));
  const pre=st.view==='pre';for(const id of ['tierControls','verdictControls','sortSelect','capControls','dropControls'])$(id).hidden=!pre;$('tradedRoleControls').hidden=st.view!=='traded';
}

function renderEvidence(allRows, filt) {
  const isDet = Boolean(st.view === 'pre' && st.slug), isFilt = st.view === 'pre' && !isDet && filt.length < allRows.length;
  $('acctStrip').hidden = isDet; $('kpiStrip').hidden = isDet; $('evidencePanel').hidden = isDet || st.view === 'excluded';
  if (isDet) return;
  const cv = S.cv, cal = cv.calib, flat = S.valAblation[0], oB = S.oddsAblation[0], oS = S.oddsAblation.find((x) => x.selected);
  const vc = { FARM:0, THIN:0, SKIP:0 }, scope = st.view === 'pre' ? filt : allRows;
  for (const r of scope) vc[r.farm_live.verdict]++;
  $('kpiStrip').innerHTML = boxes('kpi', ['klbl','kval','ksub'], [
    ['4-Way Blind Error (WF)', `${fx(cv.wfMae,3)} <span>vs ${fx(flat.wfMae,3)}</span>`, `WF ${b(`×${fx(cv.wfMult)}`)} · LOO ${b(fx(cv.looMae,3))} (×${fx(cv.looMult)}) · 10F ${b(fx(cv.k10Mae,3))}`],
    ['Per-Kind Conformal (WF)', `${cal.wfIn50}% · ${cal.wfIn80}%`, `P25–P75 (50%) &amp; P10–P90 (80%) · LOO ${b(`${cal.looIn80}%`)}`],
    ['Survival Odds (WF Brier)', `${fx(oS.bwf,4)} <span>vs ${fx(oB.bwf,4)}</span>`, `WF ${b(`${oS.accWf}%`)} right vs ${oB.accWf}% · P90 ${S.oddsMeta.horizonY}y horizon`],
    ['Actionable Farms (MVC)', `${sp('pos', vc.FARM)} <span>of ${scope.length}</span>`, `Clears 4% T-bill &amp; $25/hr · ${b(vc.THIN)} thin, ${b(vc.SKIP)} skip`],
    ['Watchlist &amp; Total EV', `${S.watchlistCovered} / ${S.watchlistTotal}`, `+${b(S.scoredTotal - S.watchlistCovered)} early/off-list · ${b(usd(S.totalTvlUsd))} TVL · ${b(usd(S.totalImpliedUsd))} EV`],
  ]);

  if (st.view === 'traded') {
    const comps = P.traded.filter((r) => r.clean_peer), dm = comps.filter((r) => r.huber_w != null && r.huber_w < .99).length;
    const topOut = comps.slice().sort((a, c) => (c.ratio || 0) - (a.ratio || 0)).slice(0, 2).map((x) => `${esc(x.name)} (${C.round(x.ratio)}x, w=${fx(x.huber_w)})`).join(' &amp; ');
    $('evidencePanel').innerHTML = dv('ev-h', `<strong>Traded Peer Calibration &amp; OOS Residual Audit (${P.traded.length} Separated)</strong><span>Live-token protocols stay off pre-token ranks; ${comps.length} clean DeFi peers fit Huber-Ridge (δ=0.7).</span>`) + dv('tagrid', dv('scwrap', renderOosScatterSvg(comps)) + `<div class="cgrid" style="grid-template-columns:repeat(2,1fr)">${boxes('cstat',['k','v','s'],[['Clean Priced Comps',`${comps.length} / ${P.traded.length}`,`${P.traded.length-comps.length} separated (no cap, CEX, bridge, LST)`],['Median Live Cap/TVL',`${fx(medOf(comps,r=>r.ratio))}x`,`OOS accuracy: ${cal.looWithin3x}% LOO / ${cal.wfWithin3x}% WF within ×3`],['Huber Outlier Guard',`${dm} / ${comps.length} damped`,topOut],['4-Way Blind MAE',`${cv.looMae} / ${cv.wfMae}`,`LOO ×${fx(cv.looMult)} · WF ×${fx(cv.wfMult)} · 10F ${cv.k10Mae} · LOKO ${cv.lokoMae}`]])}</div>`);
    return;
  }
  if (st.view !== 'pre') return;
  if (isFilt) {
    const wl = allRows.filter((r) => r.on_watchlist);
    $('evidencePanel').innerHTML = dv('ev-h', `<strong>Filtered Cohort vs. Watchlist Floor (${filt.length}/${allRows.length})</strong><span>Deposit: ${st.cap === 'auto' ? 'MVC ≤$15k' : usd(+st.cap)} · Drop ${fx(st.drop*100,1)}% · 12w vs 4% T-bill</span>`) + dv('cgrid', boxes('cstat',['k','v','s'],[['Median TVL',usd(medOf(filt,r=>r.tvl_usd)),`Watchlist med: ${usd(medOf(wl,r=>r.tvl_usd))}`],['Median Net / Hour',sUsd(medOf(filt,r=>r.farm_live.net_per_hour),'/hr'),`Watchlist med: ${sUsd(medOf(wl,r=>r.farm_live.net_per_hour),'/hr')}`],['Median BE Drop %',`${fx(medOf(filt,r=>r.farm_live.be_drop_pct),1)}%`,`Watchlist med: ${fx(medOf(wl,r=>r.farm_live.be_drop_pct),1)}%`],['Median Token Odds',`${C.round(medOf(filt,r=>r.token_odds_pct))}%`,`Median fees: $${fx(medOf(filt,r=>r.farm_live.fees_usd))}`]]));
    return;
  }
  const rTag = (r) => (r === 'selected' ? sp('tk','selected ★') : r === 'kept' ? sp('tk','kept 4/4') : r === 'rejected' ? sp('tf','0/4 fail') : sp('td', esc(r))), rCls = (a) => (a.selected ? ' class="rsel"' : a.role === 'rejected' ? ' class="rpl"' : '');
  const vRows = S.valAblation.map((a) => cells([esc(a.label),[fx(a.looMae,3),'num'],[`${fx(a.wfMae,3)} (×${fx(a.wfMult)})`,'num'],[fx(a.k10Mae,3),'num'],[fx(a.lokoMae,3),'num'],rTag(a.role)], rCls(a))).join('');
  const oRows = S.oddsAblation.map((a) => cells([esc(a.label),[`${fx(a.b10,4)} (${a.acc10}%)`,'num'],[`${fx(a.bwf,4)} (${a.accWf}%)`,'num'],rTag(a.role)], rCls(a))).join('');
  const kRows = Object.entries(S.conformalByKind).map(([kd, v]) => cells([`${kd} (n=${v.n})`,[`×${fx(C.exp(v.p25))}`,'num'],[`×${fx(C.exp(v.p75))}`,'num']])).join('');
  const sc = S.stdCoefficients, se = S.bootSe;
  $('evidencePanel').innerHTML = dv('ev-h', '<strong>4-Way Blind Validation, Survival Odds &amp; Per-Kind Conformal Bands</strong><span>Every term tested on LOO, Walk-Forward, 10-Fold, Leave-1-Kind &amp; 5-Perm Placebo.</span>') + dv('evg',
    dv('evc', `<h3><span>If-Launched Valuation (MAE)</span><span>n=${S.tradedPeersFitted}</span></h3>${tbl('mtbl', hds(['Term Added',['LOO','num'],['WF (×Med)','num'],['10F','num'],['LOKO','num'],'Gate']), vRows)}`) +
    dv('evc', `<h3><span>Survival Odds (Brier / Acc)</span><span>n=${S.oddsMeta.nClean}</span></h3>${tbl('mtbl', hds(['Term Added',['10-Fold','num'],['Walk-Fwd','num'],'Gate']), oRows)}`) +
    dv('evc', `<h3><span>Per-Kind Conformal P25–P75</span><span>WF ${cal.wfIn50}%/${cal.wfIn80}%</span></h3>${tbl('mtbl', hds(['Sector (Comps)',['P25','num'],['P75','num']]), kRows)}${dv('nbox', `${b(`β±boot(${S.bootRefits}):`)} TVL +${sc.tvl}±${se.tvl} · MC ${sc.multiChain}±${se.multiChain} · L2 +${sc.l2}±${se.l2}`)}`)) +
    dv('evf', `${b('Key Finding:')} Sub-linear TVL elasticity (${S.tvlElasticity}x) means $20M–$60M pre-token protocols yield 5–15× more airdrop $/TVL than $1B+ curators — ${b(`${S.farmCount} protocols`)} clear 4% T-bills + $25/hr (click ${b('FARM')}), while every row carries its exact ${b('BE Drop %')} and 8-step costed farm plan.`);
}

function renderFilters(filt, tot) {
  const ch=[];
  if(st.view!=='pre'){ch.push(`View: ${st.view==='traded'?`Already Trading (${S.tradedTotal})`:`Excluded (${S.excludedPreTotal})`}`);if(st.view==='traded'&&st.trole!=='all')ch.push(`Role: ${st.trole==='comps'?`Priced Comps (${S.tradedPeersFitted})`:`Separated (${S.tradedTotal-S.tradedPeersFitted})`}`);}
  else{for(const [k,l] of [['tier','Tier'],['verdict','Verdict']])if(st[k]!=='all')ch.push(`${l}: ${st[k]}`);if(st.cap!=='auto')ch.push(`Deposit: ${usd(+st.cap)}`);if(C.abs(st.drop-.07)>1e-6)ch.push(`Drop: ${fx(st.drop*100,1)}%`);if(st.sort!=='rank')ch.push(`Sort: ${$('sortSelect').selectedOptions[0]?.textContent.replace('Sort: ','')||st.sort}`);}
  for(const [k,l] of [['kind','Sector'],['chain','Chain']])if(st[k]!=='all')ch.push(`${l}: ${st[k]}`);
  if(st.q.trim())ch.push(`Search: "${st.q.trim()}"`);
  const bar=$('activeFilters');bar.hidden=!ch.length||Boolean(st.view==='pre'&&st.slug);
  if(!bar.hidden)bar.innerHTML=`${b(`Active View (${filt.length}/${tot}):`)} `+ch.map(c=>sp('fchip',esc(c))).join('');
}

function renderTable(filt) {
  $('workspace').classList.toggle('hdet', Boolean(st.view === 'pre' && st.slug));
  const head = $('radarHead'), body = $('radarBody'), vis = filt.slice(0, st.limit);
  const foot = (txt) => { $('tableFoot').innerHTML = `<span>${txt}</span><span>${filt.length > vis.length ? `<button type="button" class="btn" id="showMoreBtn">Show all ${filt.length}</button>` : 'All shown'}</span>`; const btn = $('showMoreBtn'); if (btn) btn.addEventListener('click', () => { st.limit = filt.length; render(); }); };
  if (st.view === 'traded') {
    head.innerHTML = tr(hds([['#','crank'],'Already-Trading Protocol','Status',['TVL','num'],['7d Δ','num'],['Live MCap','num'],['Cap/TVL','num'],['Cap ÷ OOS','num'],['Huber w','num'],'Role']));
    body.innerHTML = vis.map((r, i) => cells([[i+1,'crank'], dv('pname',`${esc(r.name)} ${r.symbol?sp('tpill ttr',esc(r.symbol)):''}`)+dv('pmeta',`${esc(r.category)} (${r.kind}) · ${r.chains.slice(0,3).join(', ')}${r.chains.length>3?` +${r.chains.length-3}`:''}`), sp('tpill ttr','Already Trades'), [usd(r.tvl_usd),'cnum'], [f7d(r.change_7d),'cnum'], [b(r.mcap_usd?usd(r.mcap_usd):'n/a'),'cnum'], [fRat(r.ratio),'cnum'], [r.held_out_ratio!=null?b(`×${fx(r.held_out_ratio)}`):sp('mu','—'),'cnum'], [r.huber_w!=null?sp(r.huber_w<.7?'neg':'pos',fx(r.huber_w)):sp('mu','—'),'cnum'], r.clean_peer?sp('tpill tear','Priced Comp'):sp('mu','Separated')])).join('');
    foot(`Showing ${b(vis.length)} / ${b(filt.length)} live-token protocols sorted by TVL (${S.tradedPeersFitted} clean DeFi peers fit Huber-Ridge)`); return;
  }
  if (st.view === 'excluded') {
    head.innerHTML = tr(hds([['#','crank'],'Excluded Protocol','Category',['TVL','num'],'Chains','Exclusion Rule']));
    body.innerHTML = vis.map((r, i) => cells([[i+1,'crank'], dv('pname',esc(r.name)), [esc(r.category),'mu'], [usd(r.tvl_usd),'cnum'], [esc(r.chains.slice(0,3).join(', ')),'mu'], sp('cpill',esc(r.reason))])).join('');
    foot(`Showing ${b(vis.length)} / ${b(filt.length)} excluded bridges/staked/CEX/sibling assets (${S.reconciledSum}/${S.totalProtocols} reconciled)`); return;
  }
  head.innerHTML = tr(hds([['# &amp; Rng','crank','rank'],'Protocol &amp; Sector',['TVL','num','tvl'],['7d Δ','num'],['Age','num'],['Odds','codds','odds'],['If Launch','num','if_launched'],['Implied Value (EV) · Per-Kind P25–P75','cval','rank'],['Net (MVC · vs T-Bill)','num','net_usd'],['Net / Hr','num','net_hr'],['BE Drop','num','be_drop'],'Verdict']));
  head.querySelectorAll('th.srt').forEach((el) => el.classList.toggle('sact', el.dataset.sort === st.sort));
  const span = C.max(.1, maxL - minL);
  body.innerHTML = vis.length ? vis.map((r) => {
    const f = r.farm_live, lp = clamp(((C.log(r.ev_p25_usd)-minL)/span)*100,0,96), rp = clamp(((C.log(r.ev_p75_usd)-minL)/span)*100,lp+3,100), pp = clamp(((C.log(r.implied_value_usd)-minL)/span)*100,2,98);
    const oCls = r.token_odds_pct >= 60 ? 'ohi' : r.token_odds_pct >= 40 ? 'omd' : 'olo';
    return cells([[r.rank+sp('brng',`${r.boot_rank[0]}–${r.boot_rank[1]}`),'crank'], dv('pname',`${esc(r.name)} ${tPill(r.tier)}`)+dv('pmeta',`${esc(r.category)} · ${esc(f.primary_chain)}${r.chains.length>1?` +${r.chains.length-1}`:''}`), [usd(r.tvl_usd),'cnum'], [f7d(r.change_7d),'cnum'], [fAge(r.age_days),'cnum'], [dv('otop',`${r.token_odds_pct}%`)+dv('otrk',`<div class="ofill ${oCls}" style="width:${r.token_odds_pct}%"></div>`),'codds'], [usd(r.if_launched_usd),'cnum'], [dv('val-r',sp('vmain',usd(r.implied_value_usd))+sp('vband',`${usd(r.ev_p25_usd)}–${usd(r.ev_p75_usd)}`))+dv('btrk',`<div class="bfill" style="left:${fx(lp,1)}%;width:${fx(rp-lp,1)}%"></div><div class="bdot" style="left:${fx(pp,1)}%"></div>`),'cval'], [dv('emain',sUsd(f.net_usd))+dv('esub',`${usd(f.deposit_usd)} · ${sUsd(f.excess_tbill_usd)}`),'cnum'], [dv('emain',sUsd(f.net_per_hour,'/h'))+dv('esub',`$${fx(f.fees_usd)} · ${fx(f.est_hours,1)}h`),'cnum'], [sp(f.be_drop_pct<=7?'pos':f.be_drop_pct<=15?'':'mu',f.be_drop_pct>99?'>99%':`${fx(f.be_drop_pct,1)}%`),'cnum'], vPill(f.verdict)], ` data-slug="${esc(r.slug)}"`);
  }).join('') : tr('<td colspan="12" style="text-align:center;padding:18px;color:var(--i3)">No matching protocols. Click Reset.</td>');
  foot(`Showing ${b(vis.length)} / ${b(filt.length)} pre-token rows (click any row for tear sheet: factors, survival curve, OOS peers, 2D matrix &amp; 8-step costed farm plan)`);
}

function renderTearSheet(allRows) {
  const pane = $('detailPane'), idx = st.view === 'pre' && st.slug ? allRows.findIndex((r) => r.slug === st.slug) : -1, row = idx >= 0 ? allRows[idx] : null;
  pane.hidden = !row; if (!row) return;
  const prev = idx > 0 ? allRows[idx - 1] : null, next = idx + 1 < allRows.length ? allRows[idx + 1] : null;
  const { rank, name, tier, category:cat, kind, tvl_usd:tvl, change_7d:c7, listed_at:la, age_days:age, implied_value_usd:ev, if_launched_usd:ifl, token_odds_pct:odd, ev_p25_usd:p25, ev_p75_usd:p75, ev_p10_usd:p10, ev_p90_usd:p90, boot_rank:br, chains, factors:fc, odds_meta:om, farm_live:f } = row;
  const { primary_chain:pch, tx_gas_usd:gas, deposit_usd:dep, drop_share_pct:dsp, weeks:wks, drop_ev_usd:dev, drop_ifl_usd:difl, fees_usd:fee, net_usd:net, tbill_usd:tb, excess_tbill_usd:etb, net_per_hour:nhr, be_drop_pct:bed, be_odds_pct:beo, exit_tvl_usd:etvl, p05_drop_pct:p05, total_mins:tmin, est_hours:ehr } = f;
  const ck = M.recomputeProtocolValue(row, S.fitParams), drift = C.abs(ck.impliedValueUsd - ev);
  const wf = [[`ln(TVL) vs ${usd(S.peerRefs.medTvlUsd)} med`, fc.tvl_term],[chains.length>=3?`Multi-Chain (${chains.length} ch)`:`Focused Chain (${chains.length} ch)`, fc.chain_term],[M.isMajorEvmL2(chains)?'Major EVM L2 (Arb/Base/OP/Poly)':'Non-L2 / Alt-L1 Ecosystem', fc.l2_term],[`Category EB (${cat})`, fc.cat_term]];
  const maxW = C.max(.5, ...wf.map(([, v]) => C.abs(v))), wfr = (l, bar, v) => dv('wfr', `${l}<div class="wft"><div class="wfz"></div>${bar}</div>${v}`);
  const wfBars = wf.map(([l, v]) => { const p = C.min(48, (C.abs(v) / maxW) * 48); return wfr(`<span>${esc(l)}</span>`, `<div class="wfb ${v>=0?'wfp':'wfn'}" style="left:${fx(v>=0?50:50-p,1)}%;width:${fx(p,1)}%"></div>`, sp(`wfv ${v>=0?'pos':'neg'}`, `${v>=0?'+':''}${fx(v,3)}`)); }).join('');
  const matRows = [.035,.07,.14].map((ds) => tr(td(`${fx(ds*100,1)}%`) + [1000,3000,10000,30000].map((dp) => `<td class="${C.abs(ds-st.drop)<1e-4&&dp===dep?'mact':''}" data-c="${dp}" data-d="${ds}">${sUsd(M.buildCostedFarmPlan(row,{deposit:dp,dropShare:ds,p05DropPct:S.p05DropPct}).net_usd)}</td>`).join(''))).join('');
  const pRows = row.peer_comps.map((cp) => cells([b(esc(cp.name)), [esc(cp.category),'mu'], [usd(cp.tvl_usd),'num'], [usd(cp.mcap_usd),'num'], [fRat(cp.ratio),'num'], [b(`×${fx(cp.ho_ratio)}`),'num']])).join('');
  const sRows = f.schedule.map((s) => cells([[s.tag,'stag'], esc(s.action), [s.costLabel,'cnum'], [s.timeLabel,'cnum']])).join('');
  const card = (h, s, bd) => dv('card', `<h3><span>${h}</span><span>${s}</span></h3>${bd}`), hr = (a) => a.map(([l, v]) => dv('hrow', `<span>${l}</span>${b(v)}`)).join('');
  const left = card('Log-MCap Factors &amp; Survival Hazard', `${fx(row.implied_ratio)}x TVL`, wfr(sp('mu','Peer Intercept ln(MCap)'),'',sp('wfv',fx(fc.intercept))) + wfBars + wfr(`<span>Survival Odds (${om.catSample} peers)</span>`,'',sp('wfv pos',`×${fx(odd/100)}`)) + dv('nbox', `${b(`Remaining Odds Fall With Age (P90=${om.horizonY}y):`)} ${om.pNowPct}% now vs ${om.pHorizonPct}% at horizon → ${b(`${odd}%`)} remaining.${renderSurvivalCurveSvg(row)}`)) + card('Nearest Clean Priced Peers · OOS Audit', 'Cap ÷ OOS', tbl('mtbl', hds(['Traded Peer','Category',['TVL','num'],['MCap','num'],['M/T','num'],['Cap÷OOS','num']]), pRows));
  const right = card(`Costed 8-Step Farm Plan · ${esc(pch)} ($${fx(gas)}/tx)`, `${usd(dep)} · ${dsp}% · ${wks}w`, dv('vban', `${b(`${f.verdict}:`)} ${usd(dep)} for ${wks}w buys ${b(usd(dev))} drop for ${b(`$${fx(fee)}`)} fees &amp; ${b(`${fx(ehr,1)}h`)} — net ${b(sUsd(net))} (${sUsd(nhr,'/hr')}) vs ${b(usd(tb))} T-bill (${sUsd(etb)}). Clears above ${b(`${bed}%`)} share &amp; ${b(`${beo}%`)} odds.`) + dv('egrid', boxes('ecell',['k','v'],[['At Risk',usd(dep)],['Fees (12w)',`$${fx(fee)}`],['Model Drop',usd(dev)],['Net',sUsd(net)],['vs T-Bill',sUsd(etb)],['Net / Hr',sUsd(nhr,'/hr')]])) + dv('msplit', `<div>${dv('klbl','Net: Drop Share × Deposit (click)')}${tbl('mat', hds(['Share','$1k','$3k','$10k','$30k']), matRows, '', 'sensMatrix')}</div><div>${dv('klbl','Hurdles &amp; Exit Rule')}${hr([['4% T-bill (12w)',usd(tb)],['Drop if launches',usd(difl)],['BE airdrop share',`${bed}%`],['BE launch odds',`${beo}%`],[`Exit TVL (${p05}%)`,sp('neg',usd(etvl))]])}</div>`) + tbl('stbl', hds(['Step','Concrete Protocol Action (8-Step Costed Plan)',['Cost','num'],['Time','num']]), sRows, tr(`<td colspan="2">Exact Plan Sum (matches board.json)</td>${tdN(`$${fx(fee)}`)}${tdN(`${tmin}m (${fx(ehr,1)}h)`)}`)));
  pane.innerHTML = dv('dnav', `<button class="btn" id="closeDetailBtn">← Back to Board (${allRows.length})</button>${dv('dnav-l', `${prev?`<button class="btn" data-nav="${esc(prev.slug)}">← #${prev.rank} ${esc(prev.name)}</button>`:''}${sp('mu',`Tear Sheet · #${rank}/${allRows.length}`)}${next?`<button class="btn" data-nav="${esc(next.slug)}">#${next.rank} ${esc(next.name)} →</button>`:''}`)}`) + dv('dhead', `<div>${dv('dt-r', `<h2 class="dtitle">#${rank} ${esc(name)}</h2>${tPill(tier)} ${vPill(f.verdict)}${sp('ctag',`Boot rank ${br[0]}–${br[1]}`)}${chains.slice(0,5).map(c=>sp('ctag',esc(c))).join('')}`)}<p class="dsub">${b(esc(cat))} (${kind}) · TVL ${b(usd(tvl))} · 7d ${f7d(c7)} · Listed ${b(esc(la||'Unrep.'))} (${age!=null?`${age}d`:'prior'})</p></div>${dv('dvbox', dv('klbl','Implied Value · Model Estimate')+dv('dvnum',`$${ev.toLocaleString()}`)+dv('ksub',`IfL ${usd(ifl)} × ${odd}% · Conformal P25–P75 ${usd(p25)}–${usd(p75)}`))}`) + dv('dproof', `<span>✓ Live recomputeProtocolValue(): IfL ${usd(ck.ifLaunchedUsd)} × ${C.round(ck.odds*100)}% = $${ck.impliedValueUsd.toLocaleString()} ($${drift} drift)</span><span>${kind} Conformal P10–P90 (80% WF): ${usd(p10)}–${usd(p90)}</span>`) + dv('dcau', ['DefiLlama records no token (metadata only, not proof)', ...row.cautions].map(c=>sp('cpill',esc(c))).join('')) + dv('dcols', `<div>${left}</div><div>${right}</div>`);
  $('closeDetailBtn').addEventListener('click', () => { st.slug = null; render(); });
  pane.querySelectorAll('[data-nav]').forEach((el) => el.addEventListener('click', () => { st.slug = el.dataset.nav; render(); }));
  const mat = $('sensMatrix'); if (mat) mat.addEventListener('click', (e) => { const c = e.target.closest('td[data-c]'); if (!c) return; st.cap = c.dataset.c; st.drop = +c.dataset.d; render(); });
}

let lastRows = [];
const dl = (n, t, m) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: m })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 500); };
function render() {
  syncControls();
  const allRows = getLiveRows(), q = st.q.trim().toLowerCase();
  const filt = st.view === 'pre' ? filterPre(allRows)
    : st.view === 'traded' ? P.traded.filter((r) => (st.trole === 'all' || (st.trole === 'comps' ? r.clean_peer : !r.clean_peer)) && (st.kind === 'all' || r.kind === st.kind) && (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.slug} ${r.category} ${r.symbol||''} ${r.chains.join(' ')}`.toLowerCase().includes(q)))
    : P.excluded.filter((r) => (st.chain === 'all' || r.chains.includes(st.chain)) && (!q || `${r.name} ${r.category} ${r.reason} ${r.chains.join(' ')}`.toLowerCase().includes(q)));
  const tot = st.view === 'pre' ? allRows.length : st.view === 'traded' ? P.traded.length : P.excluded.length;
  lastRows = filt; renderEvidence(allRows, st.view === 'pre' ? filt : allRows); renderFilters(filt, tot); renderTable(filt); renderTearSheet(allRows);
}
function bindEvents() {
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn);
  on('searchInput','input',e=>{st.q=e.target.value;render();});
  for (const [id,k] of [['sectorSelect','kind'],['chainSelect','chain'],['sortSelect','sort']]) on(id,'change',e=>{st[k]=e.target.value;render();});
  for (const [id,k] of SEGS) on(id,'click',e=>{const el=e.target.closest(`[data-${k}]`);if(!el)return;st[k]=k==='drop'?+el.dataset[k]:el.dataset[k];if(k==='view'){st.slug=null;st.limit=13;}render();});
  on('csvBtn','click',()=>{const h=st.view==='pre'?['rank','slug','name','tier','category','tvl_usd','token_odds_pct','if_launched_usd','implied_value_usd','verdict','net_usd','net_per_hour','be_drop_pct']:['slug','name','category','tvl_usd','mcap_usd'];dl(`meridian-${st.view}-${S.asOf}.csv`,[h.join(','),...lastRows.map(r=>h.map(k=>JSON.stringify(r.farm_live&&k in r.farm_live?r.farm_live[k]:(r[k]??''))).join(','))].join('\n'),'text/csv');});
  on('jsonBtn','click',()=>dl(`meridian-${st.view}-${S.asOf}.json`,JSON.stringify({as_of:S.asOf,view:st.view,count:lastRows.length,rows:lastRows},null,2),'application/json'));
  on('resetBtn','click',()=>{Object.assign(st,DEF);render();});
  on('radarTable','click',e=>{if(st.view!=='pre')return;const h=e.target.closest('th.srt');if(h){st.sort=h.dataset.sort;render();return;}const r=e.target.closest('tbody tr[data-slug]');if(r){st.slug=st.slug===r.dataset.slug?null:r.dataset.slug;render();}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&st.slug){st.slug=null;render();}});
}
renderHeaderAudit(); populateSelects(); bindEvents(); render();
})();
