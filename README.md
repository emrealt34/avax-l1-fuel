# avax-l1-fuel

Open-source **ACP-77 Avalanche L1 validator balance watchdog**, weighted quorum collapse simulator (75% AlphaConfidence/K), Prometheus exporter, multi-channel alert bot, and encrypted `platform-cli` top-up planner — with **zero runtime dependencies** (Node.js 18+).

> When validator balances silently hit 0 and active weighted stake falls below AlphaConfidence/K (75%), L1 consensus halts. `avax-l1-fuel` predicts the exact countdown — and gives you the safe refill plan before it happens.

## Problem & Differentiation

AvalancheGo exposes **no per-validator ACP-77 P-Chain balance metric**. Builder Hub Validator Alerts only covers Primary Network staking, and Validator Balance / `platform-cli` workflows are manual.

Under Etna (ACP-77), L1 validators pay a continuous dynamic P-Chain AVAX fee from a prepaid balance. When that balance silently hits zero, the validator goes inactive. If enough weighted stake drops out, active weight falls below the 75% AlphaConfidence/K quorum and the L1 stalls — often with no warning.

`avax-l1-fuel` closes that gap:

- **Exact quorum stall countdowns** at 80% / 75% / 67% thresholds, plus a weighted survival curve
- **1x–10x fee surge stress-test** — see how a fee spike compresses runway in real time
- **Prometheus / Grafana telemetry** for SRE dashboards and alerting rules
- **Deduplicated Telegram / Discord / Webhook alerts** with severity escalation + cooldown
- **Zero-hot-key encrypted top-up planner** — generates `platform-cli l1 increase-validator-balance` commands to run locally with your encrypted keystore (Argon2id + AES-256-GCM). No private keys ever touch the browser or server.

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

## Features

- Weighted quorum survival engine: predicts exact countdowns to 80% / 75% (AlphaConfidence/K) / 67% BFT collapse
- 1x–10x fee surge stress-test slider in the Web Console
- Prometheus exporter at `/metrics` + Grafana dashboard (`grafana/dashboard.json`) + alert rules (`prometheus/alerts.yml`)
- Deduplicated Telegram / Discord / generic Webhook alerts with cooldown and severity ranking
- Zero-hot-key encrypted `platform-cli` top-up planner (`platform-cli l1 increase-validator-balance`)
- Hardened server: CSP / `nosniff` / `DENY`, rate-limit, SSRF RPC allowlist, CB58 validation, multi-RPC failover
- Zero runtime dependencies (Node.js 18+), Vercel-ready (`api/inspect.js` + `vercel.json`)

## API

| Endpoint | Description |
|---|---|
| `GET /api/inspect?network=mainnet\|fuji\|demo&subnetId=<CB58>` | Fleet report: balances, runway, quorum countdowns, survival curve |
| `GET /api/plan?subnetId=...&targetDays=30&triggerBelowDays=14&maxBudgetAvax=20` | Budget-capped `platform-cli` top-up plan |
| `GET /api/health` | Health, version, monitored subnets, last poll |
| `GET /metrics` | Prometheus exposition (`avax_l1_*` metrics) |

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

## Prometheus Metrics

- `avax_l1_fee_price_navax_per_second`
- `avax_l1_fleet_active_weight_ratio`
- `avax_l1_fleet_topup_30d_avax`
- `avax_l1_fleet_quorum_halt_seconds{threshold="0.80|0.75|0.67"}`
- `avax_l1_validator_balance_avax`
- `avax_l1_validator_runway_seconds`
- `avax_l1_validator_active`
- `avax_l1_scrape_success`

## Security

- No private keys in browser or server — top-ups are generated as `platform-cli` commands for local execution with an encrypted keystore.
- Security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`), rate limiting, CB58 subnet-ID validation, and a server-side RPC allowlist to prevent SSRF.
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
prometheus/  grafana/  Dockerfile  docker-compose.yml
```

## Roadmap (Team1 Mini Grants)

- **Milestone 1 ($2,000):** Live MVP, CLI, Prometheus/Grafana, hardened Web Console, CI tests — *this release (v0.2.0)*
- **Milestone 2 ($2,800, 4 weeks):** Persistent monthly-cap auto-refill runner via `platform-cli` / `@avalanche-sdk/client`, Kubernetes Helm chart, multi-L1 auto-discovery, and onboarding feedback from 3+ Avalanche L1 operators

## License

MIT — see [LICENSE](LICENSE).
