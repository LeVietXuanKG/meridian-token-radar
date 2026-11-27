# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar v6 prices all 198 pre-token DeFi protocols from the sealed DefiLlama snapshot (40/40 watchlist, 416 already-trading tokens separated with a Priced Comps (92) / Separated (324) filter & Huber-Ridge outlier guard, 144 excluded products = 758/758 reconciled). Implied Value = If-Launched Huber-Ridge (`TVL + Multi-Chain + 7d Growth`, LOO `2.96x`, Walk-Fwd `2.15x` vs `4.03x` flat, `57%` P25-P75 & `80%` P10-P90 WF coverage) x Conditional Survival Logistic Odds (`n=442`, WF Brier `0.1999` / `69%` right vs `0.2864` / `30%` base), audited with 5-permutation Fisher-Yates placebo negative controls, 200 seeded bootstrap refits, `$0`-drift in-browser recomputation, full-width protocol tear sheets with prev/next navigation, clear opportunity-cost verdicts (`16 FARM / 82 MARGINAL / 100 SKIP` vs 4% T-bill & `$38/hr`), empirical P05 (`-17.0%`) TVL exit triggers, clickable 12-cell `drop share x deposit` matrices, CSV/JSON export, and exact reconciled farm plans.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
