const esc = (v) => String(v ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
const lbl = (o) => `{${Object.entries(o).map(([k, v]) => `${k}="${esc(v)}"`).join(",")}}`;

export function renderPrometheusMetrics(reports, errors = []) {
  const out = ["# HELP avax_l1_scrape_success Last P-Chain scrape status (1=ok, 0=err)", "# TYPE avax_l1_scrape_success gauge"];
  for (const r of reports) out.push(`avax_l1_scrape_success${lbl({ network: r.network, subnet_id: r.subnetID })} ${r.isL1 ? 1 : 0}`);
  for (const e of errors) out.push(`avax_l1_scrape_success${lbl({ network: e.network, subnet_id: e.subnetID })} 0`);
  const valid = reports.filter((r) => r.isL1 && !r.empty);
  if (!valid.length) return out.join("\n") + "\n";

  const add = (name, help, rows) => out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, ...rows);
  const nets = new Set();
  add("avax_l1_fee_price_navax_per_second", "ACP-77 fee rate (nAVAX/sec)", valid.filter((r) => !nets.has(r.network) && nets.add(r.network)).map((r) => `avax_l1_fee_price_navax_per_second${lbl({ network: r.network })} ${r.fee.priceNavaxPerSec}`));
  add("avax_l1_fleet_active_weight_ratio", "Active weighted stake ratio (0..1)", valid.map((r) => `avax_l1_fleet_active_weight_ratio${lbl({ network: r.network, subnet_id: r.subnetID })} ${r.summary.activeWeightRatio}`));
  add("avax_l1_fleet_topup_30d_avax", "AVAX needed now for 30d floor", valid.map((r) => `avax_l1_fleet_topup_30d_avax${lbl({ network: r.network, subnet_id: r.subnetID })} ${r.summary.fleetTopUp30dAvax}`));

  const qRows = [];
  for (const r of valid) {
    for (const [th, val] of [["0.80", r.summary.quorumHalt80Seconds], ["0.75", r.summary.quorumHalt75Seconds], ["0.67", r.summary.quorumHalt67Seconds]]) {
      if (val !== null) qRows.push(`avax_l1_fleet_quorum_halt_seconds${lbl({ network: r.network, subnet_id: r.subnetID, threshold: th })} ${val}`);
    }
  }
  add("avax_l1_fleet_quorum_halt_seconds", "Seconds until active weighted stake drops below consensus quorum", qRows);

  const bRows = [], rRows = [], aRows = [];
  for (const r of valid) {
    for (const v of r.validators) {
      const l = lbl({ network: r.network, subnet_id: r.subnetID, node_id: v.nodeID, validation_id: v.validationID });
      bRows.push(`avax_l1_validator_balance_avax${l} ${v.balanceAvax}`);
      if (v.runwaySeconds !== null) rRows.push(`avax_l1_validator_runway_seconds${l} ${v.runwaySeconds}`);
      aRows.push(`avax_l1_validator_active${l} ${v.active ? 1 : 0}`);
    }
  }
  add("avax_l1_validator_balance_avax", "Remaining P-Chain balance (AVAX)", bRows);
  add("avax_l1_validator_runway_seconds", "Estimated seconds before balance hits 0", rRows);
  add("avax_l1_validator_active", "Validator active state (1=active, 0=inactive)", aRows);
  return out.join("\n") + "\n";
}
