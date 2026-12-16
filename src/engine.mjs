export const NAVAX_PER_AVAX = 1_000_000_000;
export const SECONDS_PER_DAY = 86_400;
export const BUILDER_HUB_URL = "https://build.avax.network/console/layer-1/l1-validator-balance";
export const PRESET_L1S = [
  { name: "Henesys L1 (MapleStory)", network: "mainnet", subnetID: "jmLmezoViv3F72XLzpdmSNk3qLEGb72g5EYkp3ij4wHXPF2KN" },
];

const toBig = (v, fb = 0n) => { try { return v == null || v === "" ? fb : BigInt(v); } catch { return fb; } };
const rnd = (n, d = 4) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);

// Realistic 5-validator fleet fixture used by unit tests only (not served by any API).
export function buildTestSnapshot() {
  return {
    network: "mainnet", rpcUsed: "http://127.0.0.1:0/ext/bc/P",
    subnetID: "jmLmezoViv3F72XLzpdmSNk3qLEGb72g5EYkp3ij4wHXPF2KN",
    fetchedAt: new Date().toISOString(), feeState: { price: "512", excess: "0" },
    feeConfig: { minPrice: "512", capacity: "20000", target: "10000" },
    validators: [
      { nodeID: "NodeID-7Xhw2mDxuDS44j42TCB6U5579esbSt3Lg", validationID: "2k9sD8xP1vN4mQ7rT3wZ9cF5hJ2bL8nV4pX6yK1mR3sT", weight: "20", balance: "0" },
      { nodeID: "NodeID-MFrZFVCXPv5iCn6M9K6XduxGTYp891xXZ", validationID: "3mA7eY2qW5nP8sU4xB1dG6kM9cR3vZ7jN5tH2wL4fQ9x", weight: "20", balance: "180000000" },
      { nodeID: "NodeID-NFBbbJ4qCmNaCzeW7sxErhvWqvEQMnYcN", validationID: "4pC9fZ3rX6qR9tV5yC2eH7mN1dS4wA8kP6uJ3xM5gR2y", weight: "20", balance: "550000000" },
      { nodeID: "NodeID-GWPcbFJZFfZreETSoWjPimr846mXEKCtu", validationID: "5qD1gA4sY7rS2uW6zD3fJ8nP2eT5xB9mQ7vK4yN6hS3z", weight: "20", balance: "1850000000" },
      { nodeID: "NodeID-P7oB2McjBGgW2NXXWVYjV8JEDFoW9xDE5", validationID: "6rE2hB5tZ8sT3vX7aE4gK9pQ3fU6yC1nR8wL5zP7jT4a", weight: "20", balance: "4900000000" },
    ],
  };
}

export function computeQuorumHaltSeconds(validators, totalWeight, activeWeight, threshold) {
  if (totalWeight <= 0n || Number(activeWeight) / Number(totalWeight) < threshold) return 0;
  let rem = activeWeight;
  for (const v of validators) {
    if (!v.active) continue;
    rem -= BigInt(v.weight);
    if (Number(rem) / Number(totalWeight) < threshold) return v.runwaySeconds;
  }
  return null;
}

export function buildSurvivalCurve(validators, totalWeight, activeWeight) {
  if (totalWeight <= 0n) return [];
  const pts = [{ day: 0, pct: rnd((Number(activeWeight) / Number(totalWeight)) * 100, 2) }];
  let rem = activeWeight;
  for (const v of validators) {
    if (!v.active || v.runwayDays === null) continue;
    rem -= BigInt(v.weight);
    pts.push({ day: v.runwayDays, pct: rnd((Number(rem) / Number(totalWeight)) * 100, 2), droppedNode: v.nodeID });
  }
  return pts;
}

export function analyzeFleet(snapshot, opts = {}) {
  const warningDays = Number(opts.warningDays ?? 30), criticalDays = Number(opts.criticalDays ?? 7);
  const raw = snapshot.validators ?? [], price = toBig(snapshot.feeState?.price, 0n);
  const excess = toBig(snapshot.feeState?.excess, 0n);
  const minPrice = snapshot.feeConfig?.minPrice !== undefined ? toBig(snapshot.feeConfig.minPrice, price) : null;
  const monthlyPerVal = Number(price * BigInt(SECONDS_PER_DAY * 30)) / NAVAX_PER_AVAX;
  const fee = {
    priceNavaxPerSec: price.toString(), excess: excess.toString(),
    minPriceNavaxPerSec: minPrice !== null ? minPrice.toString() : null,
    feeMultiplierVsMin: minPrice && minPrice > 0n ? rnd(Number(price) / Number(minPrice), 2) : 1,
    monthlyAvaxPerValidator: rnd(monthlyPerVal, 4),
  };

  if (!raw.length) return { isL1: true, empty: true, network: snapshot.network, subnetID: snapshot.subnetID, fetchedAt: snapshot.fetchedAt, fee, summary: { validatorCount: 0, activeCount: 0, inactiveCount: 0, activeWeightRatio: 0, quorumHalt80Days: 0, quorumHalt75Days: 0, quorumHalt75Seconds: 0, quorumHalt67Days: 0, fleetMonthlyBurnAvax: 0, fleetTopUp30dAvax: 0, fleetTopUp90dAvax: 0 }, survivalCurve: [], validators: [] };
  if (raw[0].balance === undefined) return { isL1: false, network: snapshot.network, subnetID: snapshot.subnetID, fetchedAt: snapshot.fetchedAt, error: "Not an ACP-77 L1 Subnet (missing P-Chain 'balance' field)." };

  let totalWeight = 0n, activeWeight = 0n, fleetBal = 0n, need30All = 0n, need90All = 0n;
  for (const v of raw) totalWeight += toBig(v.weight, 0n);
  const t30 = price * BigInt(SECONDS_PER_DAY * 30), t90 = price * BigInt(SECONDS_PER_DAY * 90);
  const netFlag = snapshot.network === "fuji" ? " --fuji" : "";

  const validators = raw.map((v) => {
    const bal = toBig(v.balance, 0n), w = toBig(v.weight, 0n), active = bal > 0n;
    if (active) activeWeight += w;
    fleetBal += bal;
    const runwaySeconds = bal === 0n ? 0 : price === 0n ? null : Number(bal / price);
    const runwayDays = runwaySeconds !== null ? runwaySeconds / SECONDS_PER_DAY : null;
    const status = !active ? "INACTIVE" : runwayDays !== null && runwayDays < criticalDays ? "CRITICAL" : runwayDays !== null && runwayDays < warningDays ? "WARNING" : "HEALTHY";
    const need30 = t30 > bal ? t30 - bal : 0n, need90 = t90 > bal ? t90 - bal : 0n;
    need30All += need30; need90All += need90;
    const valId = String(v.validationID || v.txID || ""), topUp30dAvax = rnd(Number(need30) / NAVAX_PER_AVAX, 4);
    return {
      nodeID: String(v.nodeID || ""), validationID: valId, weight: w.toString(),
      weightPct: totalWeight > 0n ? rnd((Number(w) / Number(totalWeight)) * 100, 2) : 0,
      balanceNavax: bal.toString(), balanceAvax: rnd(Number(bal) / NAVAX_PER_AVAX, 6),
      active, status, runwaySeconds, runwayDays: runwayDays !== null ? rnd(runwayDays, 2) : null,
      topUp30dAvax, topUp90dAvax: rnd(Number(need90) / NAVAX_PER_AVAX, 4),
      platformCliCmd: valId && need30 > 0n ? `platform-cli l1 increase-validator-balance --validation-id ${valId} --balance ${topUp30dAvax}${netFlag}` : null,
      consoleUrl: BUILDER_HUB_URL,
    };
  }).sort((a, b) => (a.runwaySeconds ?? Infinity) - (b.runwaySeconds ?? Infinity));

  const activeCount = validators.filter((v) => v.active).length;
  const q80 = computeQuorumHaltSeconds(validators, totalWeight, activeWeight, 0.80);
  const q75 = computeQuorumHaltSeconds(validators, totalWeight, activeWeight, 0.75);
  const q67 = computeQuorumHaltSeconds(validators, totalWeight, activeWeight, 0.67);

  return {
    isL1: true, empty: false, network: snapshot.network, rpcUsed: snapshot.rpcUsed, subnetID: snapshot.subnetID, fetchedAt: snapshot.fetchedAt, fee,
    summary: {
      validatorCount: validators.length, activeCount, inactiveCount: validators.length - activeCount,
      criticalCount: validators.filter((v) => v.status === "CRITICAL").length,
      warningCount: validators.filter((v) => v.status === "WARNING").length,
      healthyCount: validators.filter((v) => v.status === "HEALTHY").length,
      totalWeight: totalWeight.toString(),
      activeWeightRatio: totalWeight > 0n ? rnd(Number(activeWeight) / Number(totalWeight), 4) : 0,
      quorumHalt80Seconds: q80, quorumHalt80Days: q80 !== null ? rnd(q80 / SECONDS_PER_DAY, 2) : null,
      quorumHalt75Seconds: q75, quorumHalt75Days: q75 !== null ? rnd(q75 / SECONDS_PER_DAY, 2) : null,
      quorumHalt67Seconds: q67, quorumHalt67Days: q67 !== null ? rnd(q67 / SECONDS_PER_DAY, 2) : null,
      fleetMonthlyBurnAvax: rnd(monthlyPerVal * activeCount, 4),
      fleetTotalBalanceAvax: rnd(Number(fleetBal) / NAVAX_PER_AVAX, 4),
      fleetTopUp30dAvax: rnd(Number(need30All) / NAVAX_PER_AVAX, 4),
      fleetTopUp90dAvax: rnd(Number(need90All) / NAVAX_PER_AVAX, 4),
    },
    survivalCurve: buildSurvivalCurve(validators, totalWeight, activeWeight),
    validators,
  };
}

export function buildTopUpPlan(report, opts = {}) {
  if (!report?.isL1 || report.empty) return { subnetID: report?.subnetID ?? "", actions: [], skipped: [], totalAvax: 0, capReached: false };
  const targetDays = Number(opts.targetDays ?? 30), triggerBelowDays = Number(opts.triggerBelowDays ?? 14), maxBudgetAvax = Number(opts.maxBudgetAvax ?? 20);
  const price = toBig(report.fee.priceNavaxPerSec, 0n);
  const targetNavax = price * BigInt(Math.round(targetDays * SECONDS_PER_DAY));
  const maxNavax = BigInt(Math.floor(maxBudgetAvax * NAVAX_PER_AVAX));
  let rem = maxNavax, capReached = false;
  const actions = [], skipped = [], netFlag = report.network === "fuji" ? " --fuji" : "";

  for (const v of report.validators) {
    if ((v.runwayDays ?? Infinity) >= triggerBelowDays) continue;
    const cur = toBig(v.balanceNavax, 0n), need = targetNavax > cur ? targetNavax - cur : 0n;
    if (need <= 0n) continue;
    if (need > rem) {
      capReached = true;
      skipped.push({ nodeID: v.nodeID, validationID: v.validationID, reason: "BUDGET_CAP_EXCEEDED", neededAvax: rnd(Number(need) / NAVAX_PER_AVAX, 4) });
      continue;
    }
    rem -= need;
    const amtAvax = rnd(Number(need) / NAVAX_PER_AVAX, 4);
    actions.push({
      txType: "IncreaseL1ValidatorBalanceTx", nodeID: v.nodeID, validationID: v.validationID,
      currentRunwayDays: v.runwayDays, targetRunwayDays: targetDays, amountNavax: need.toString(), amountAvax: amtAvax,
      platformCliCmd: `platform-cli l1 increase-validator-balance --validation-id ${v.validationID} --balance ${amtAvax}${netFlag}`,
    });
  }
  return {
    subnetID: report.subnetID, network: report.network, generatedAt: new Date().toISOString(),
    guardrails: { triggerBelowDays, targetDays, maxBudgetAvax },
    totalAvax: rnd(Number(maxNavax - rem) / NAVAX_PER_AVAX, 4), capReached, actions, skipped,
  };
}
