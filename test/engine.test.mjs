import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { analyzeFleet, buildTopUpPlan, buildDemoCrisisSnapshot } from "../src/engine.mjs";
import { fetchL1Snapshot } from "../src/rpc.mjs";
import { renderPrometheusMetrics } from "../src/prometheus.mjs";
import { AlertManager } from "../src/alerts.mjs";
import { createFuelServer } from "../src/server.mjs";

const SUBNET = "jmLmezoViv3F72XLzpdmSNk3qLEGb72g5EYkp3ij4wHXPF2KN";

test("Engine calculates 80%/75%/67% quorum collapse & survival curve", () => {
  const r = analyzeFleet(buildDemoCrisisSnapshot());
  assert.equal(r.isL1, true);
  assert.equal(r.summary.inactiveCount, 1);
  assert.ok(r.summary.quorumHalt75Days > 3.5 && r.summary.quorumHalt75Days < 4.5);
  assert.match(r.validators[0].platformCliCmd, /^platform-cli l1 increase-validator-balance/);
});

test("Guardrail top-up planner enforces budget cap", () => {
  const plan = buildTopUpPlan(analyzeFleet(buildDemoCrisisSnapshot()), { targetDays: 30, triggerBelowDays: 14, maxBudgetAvax: 2.0 });
  assert.equal(plan.actions.length, 1);
  assert.equal(plan.capReached, true);
});

test("Multi-RPC failover falls back to healthy P-Chain endpoint", async () => {
  const ok = http.createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c));
    req.on("end", () => {
      const { method } = JSON.parse(b);
      const result = method === "platform.getValidatorFeeState" ? { price: "512", excess: "0" }
        : method === "platform.getValidatorFeeConfig" ? { minPrice: "512" } : { validators: buildDemoCrisisSnapshot().validators };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
    });
  });
  await new Promise((r) => ok.listen(0, "127.0.0.1", r));
  try {
    const snap = await fetchL1Snapshot({ subnetID: SUBNET, rpcUrls: ["http://127.0.0.1:1/bad", `http://127.0.0.1:${ok.address().port}/ext/bc/P`] });
    assert.equal(snap.validators.length, 5);
  } finally { ok.close(); }
});

test("Security: CSP/nosniff/DENY headers, bad network rejection & rate limit", async () => {
  const fuel = createFuelServer({ subnetIds: [SUBNET], pollIntervalSeconds: 0, rateLimitPerMin: 3 });
  await new Promise((r) => fuel.server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${fuel.server.address().port}`;
  try {
    const r1 = await fetch(`${base}/api/inspect?network=demo`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-frame-options"), "DENY");
    assert.match(r1.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal((await fetch(`${base}/api/inspect?network=evil`)).status, 400);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    assert.equal((await fetch(`${base}/api/health`)).status, 429);
  } finally { fuel.stopPolling(); fuel.server.close(); }
});

test("Prometheus emits 0.75 threshold metric & AlertManager deduplicates", () => {
  const r = analyzeFleet(buildDemoCrisisSnapshot());
  assert.match(renderPrometheusMetrics([r]), /avax_l1_fleet_quorum_halt_seconds\{.*threshold="0\.75".*\}/);
  const am = new AlertManager({ cooldownMinutes: 60, criticalDays: 7 });
  assert.ok(am.evaluate(r, 1_700_000_000_000).some((a) => a.severity === "QUORUM_RISK"));
  assert.equal(am.evaluate(r, 1_700_000_100_000).length, 0);
});
