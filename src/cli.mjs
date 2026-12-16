#!/usr/bin/env node
import { fetchL1Snapshot } from "./rpc.mjs";
import { analyzeFleet, buildTopUpPlan, buildDemoCrisisSnapshot, PRESET_L1S } from "./engine.mjs";
import { createFuelServer } from "./server.mjs";

function parseArgs(argv) {
  const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "watch";
  const rest = argv[0] && !argv[0].startsWith("-") ? argv.slice(1) : argv;
  const flags = {}, pos = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith("--")) { const k = rest[i].slice(2), nx = rest[i + 1]; if (nx && !nx.startsWith("--")) { flags[k] = nx; i++; } else flags[k] = true; }
    else pos.push(rest[i]);
  }
  return { cmd, pos, flags };
}

async function load(pos, f) {
  if (f.demo) return analyzeFleet(buildDemoCrisisSnapshot());
  return analyzeFleet(await fetchL1Snapshot({ subnetID: pos[0] || process.env.SUBNET_ID || PRESET_L1S[0].subnetID, network: f.fuji ? "fuji" : (f.network || process.env.AVAX_NETWORK || "mainnet"), rpcUrls: f.rpc ? [f.rpc] : [] }));
}

async function runWatch(pos, f) {
  const r = await load(pos, f);
  if (f.json) return console.log(JSON.stringify(r, null, 2));
  console.log(`\n[avax-l1-fuel] ${r.network.toUpperCase()} | ${r.subnetID}`);
  if (!r.isL1) { console.error(r.error); process.exit(1); }
  console.log(`Fee: ${r.fee.priceNavaxPerSec} nAVAX/s (~${r.fee.monthlyAvaxPerValidator} AVAX/mo/val) | 75% Quorum Halt: ${r.summary.quorumHalt75Days ?? "inf"}d\n`);
  console.table(r.validators.map((v) => ({ Status: v.status, NodeID: `${v.nodeID.slice(0, 14)}...${v.nodeID.slice(-4)}`, Weight: `${v.weightPct}%`, BalanceAVAX: v.balanceAvax.toFixed(4), RunwayDays: v.runwayDays !== null ? `${v.runwayDays}d` : "inf", TopUp30d: `${v.topUp30dAvax} AVAX` })));
}

async function runPlan(pos, f) {
  const plan = buildTopUpPlan(await load(pos, f), { targetDays: Number(f.days || 30), triggerBelowDays: Number(f.trigger || 14), maxBudgetAvax: Number(f["max-avax"] || 20) });
  if (f.json) return console.log(JSON.stringify(plan, null, 2));
  console.log(`\n[avax-l1-fuel] Guardrail Plan | Total: ${plan.totalAvax} AVAX (${plan.actions.length} validator(s))`);
  for (const a of plan.actions) console.log(`  ${a.platformCliCmd}`);
}

function runServe(f) {
  const port = Number(f.port || process.env.PORT || 8787), host = f.host || process.env.HOST || "127.0.0.1";
  const inst = createFuelServer({ rpcUrls: f.rpc ? [f.rpc] : [], network: f.fuji ? "fuji" : (f.network || process.env.AVAX_NETWORK || "mainnet") });
  inst.server.listen(port, host, () => { console.log(`\n[avax-l1-fuel] http://${host}:${port}/  (Prometheus: /metrics)\n`); inst.startPolling(); });
}

const { cmd, pos, flags } = parseArgs(process.argv.slice(2));
(cmd === "serve" ? Promise.resolve(runServe(flags)) : cmd === "plan" ? runPlan(pos, flags) : runWatch(pos, flags))
  .catch((e) => { console.error("Error:", e.message); process.exit(1); });
