# meridian-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/LeVietXuanKG/meridian-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Meridian Launch Radar v5 prices all 198 pre-token DeFi protocols from the sealed DefiLlama snapshot (40/40 watchlist, 416 already-trading tokens separated in their own view, 144 excluded products = 758/758 reconciled). Implied Value = If-Launched Huber-Ridge (`TVL + Multi-Chain + 7d Growth`, LOO `2.96x`, Walk-Fwd `2.15x` vs `4.03x` flat, `57%` P25-P75 & `80%` P10-P90 WF coverage) x Conditional Survival Logistic Odds (`n=442`, WF Brier `0.1999` / `69%` right vs `0.2864` / `30%` base), audited with 5-permutation Fisher-Yates placebo negative controls, 200 seeded bootstrap refits (coefficient s.e. & rank stability ranges), `$0`-drift in-browser recomputation, nearest held-out traded peers, 4% T-bill & `$38/hr` farm hurdles, empirical P05 (`-17.0%`) TVL exit triggers, clickable 12-cell `drop share x deposit` matrices, and reconciled 8-step concrete farm plans.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kits/token-radar-01-kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=678h3ekp&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
