# avax-l1-fuel

Open-source **ACP-77 Avalanche L1 validator balance watchdog**, weighted quorum collapse simulator (75% AlphaConfidence/K), Prometheus exporter, multi-channel alert bot, and encrypted `platform-cli` top-up planner — with **zero runtime dependencies** (Node.js 18+).

![avax-l1-fuel Web Console — Live Mainnet Henesys L1](docs/img/1-console-mainnet.png)

*Live Web Console monitoring Henesys L1 on mainnet: real P-Chain balances, runway countdowns, quorum survival curve and ready-to-run top-up commands.*

## Web Console

**Live fleet telemetry** — every validator's ACP-77 P-Chain balance, weight, runway countdown and refill floor, refreshed straight from the P-Chain:

![KPI dashboard — consensus stall countdown, active weighted stake, fee rate, refill floor](docs/img/2-kpis-mainnet.png)

**Crisis simulation** — a built-in 5-validator scenario (INACTIVE / CRITICAL / WARNING / HEALTHY) to see exactly how a fleet dies and how the watchdog reacts:

![5-validator crisis demo with quorum collapse countdown and platform-cli top-up plan](docs/img/3-crisis-demo.png)

**1x–10x fee surge stress-test** — drag the slider and watch runways compress in real time (here at 8x: consensus stall drops from 4.1 days to **12.2 hours**):

![Fee stress test at 8x — consensus stall in 12.2 hours](docs/img/4-fee-stress-8x.png)

**Validator table** — per-validator status, balance, runway bar and 30-day refill, with CSV / JSON export:

![Validator P-Chain balance table with runway bars and top-up actions](docs/img/5-validator-table.png)

## Features

- **Weighted quorum survival engine** — predicts exact countdowns to 80% / 75% (AlphaConfidence/K) / 67% BFT collapse, with a weighted survival curve over time
- **1x–10x fee surge stress-test** — simulate dynamic ACP-77 fee spikes and see runway compression live
- **Prometheus exporter** at `/metrics` + ready Grafana dashboard (`grafana/dashboard.json`) + alert rules (`prometheus/alerts.yml`)
- **Multi-channel alert bot** — Telegram / Discord / generic Webhook, deduplicated with cooldown and severity ranking
- **Safe top-up planner** — generates `platform-cli l1 increase-validator-balance` commands, budget-capped (`--max-avax`), zero private keys in browser or server
- **Hardened server** — CSP / `nosniff` / `DENY` headers, rate limiting, CB58 subnet-ID validation, SSRF-safe RPC allowlist, multi-RPC failover
- **Pure-DOM SRE Web Console** — no framework, no CDN, works offline against `/api`
- **Zero runtime dependencies** — plain Node.js 18+, Vercel-ready (`api/inspect.js` + `vercel.json`), Docker Compose stack included

## Quick Start

```bash
npm test                                    # Run unit & security tests (5/5)
node src/cli.mjs watch --demo               # Inspect 5-validator crisis simulation
node src/cli.mjs watch                      # Inspect live Mainnet Henesys L1
node src/cli.mjs plan --demo --max-avax 5   # Generate safe platform-cli top-up plan
npm start                                   # Web Console (http://127.0.0.1:8787) + /metrics
docker compose up --build                   # Full App + Prometheus + Grafana stack
```

### CLI

```bash
# Watch a subnet (default: Henesys L1, mainnet)
node src/cli.mjs watch
node src/cli.mjs watch <SUBNET_ID> --fuji --json

# Generate a budget-capped refill plan
node src/cli.mjs plan --demo --days 30 --trigger 14 --max-avax 20

# Serve Web Console + Prometheus exporter
node src/cli.mjs serve --port 8787
```

## API

| Endpoint | Description |
|---|---|
| `GET /api/inspect?network=mainnet\|fuji\|demo&subnetId=<CB58>` | Fleet report: balances, runway, quorum countdowns, survival curve |
| `GET /api/plan?subnetId=...&targetDays=30&triggerBelowDays=14&maxBudgetAvax=20` | Budget-capped `platform-cli` top-up plan |
| `GET /api/health` | Health, version, monitored subnets, last poll |
| `GET /metrics` | Prometheus exposition (`avax_l1_*` metrics) |

## Prometheus Metrics

- `avax_l1_fee_price_navax_per_second`
- `avax_l1_fleet_active_weight_ratio`
- `avax_l1_fleet_topup_30d_avax`
- `avax_l1_fleet_quorum_halt_seconds{threshold="0.80|0.75|0.67"}`
- `avax_l1_validator_balance_avax`
- `avax_l1_validator_runway_seconds`
- `avax_l1_validator_active`
- `avax_l1_scrape_success`

## Configuration

Copy `.env.example` to `.env`:

```bash
AVAX_NETWORK=mainnet
SUBNET_IDS=jmLmezoViv3F72XLzpdmSNk3qLEGb72g5EYkp3ij4wHXPF2KN
AVAX_P_CHAIN_RPCS=https://api.avax.network/ext/bc/P   # optional failover pool
PORT=8787
HOST=127.0.0.1
POLL_INTERVAL_SECONDS=60
RATE_LIMIT_PER_MIN=60
WARNING_DAYS=30
CRITICAL_DAYS=7
ALERT_COOLDOWN_MINUTES=60
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
DISCORD_WEBHOOK_URL=
GENERIC_WEBHOOK_URL=
```

## Security

- **No private keys in browser or server** — top-ups are generated as `platform-cli` commands for local execution with an encrypted keystore (Argon2id + AES-256-GCM).
- Security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`), rate limiting, CB58 validation, and a server-side RPC allowlist to prevent SSRF.
- Multi-RPC failover with non-retryable RPC error handling.

## Project Structure

```
src/
  engine.mjs      # Quorum survival engine + top-up planner + demo snapshot
  rpc.mjs         # P-Chain RPC client, CB58 validation, failover pool
  server.mjs      # Hardened HTTP server (Web Console + API + /metrics)
  cli.mjs         # watch / plan / serve commands
  prometheus.mjs  # Prometheus exposition renderer
  alerts.mjs      # Deduplicated multi-channel AlertManager
public/index.html # Pure-DOM SRE Web Console (no framework, no CDN)
api/inspect.js    # Vercel serverless endpoint
test/engine.test.mjs
prometheus/  grafana/  docs/img/  Dockerfile  docker-compose.yml
```

## Roadmap (Team1 Mini Grants)

- **Milestone 1 ($2,000):** Live MVP, CLI, Prometheus/Grafana, hardened Web Console, CI tests — *this release (v0.2.0)*
- **Milestone 2 ($2,800, 4 weeks):** Persistent monthly-cap auto-refill runner via `platform-cli` / `@avalanche-sdk/client`, Kubernetes Helm chart, multi-L1 auto-discovery, and onboarding feedback from 3+ Avalanche L1 operators

## License

MIT — see [LICENSE](LICENSE).
