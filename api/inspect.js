import { fetchL1Snapshot } from "../src/rpc.mjs";
import { analyzeFleet, buildDemoCrisisSnapshot, PRESET_L1S } from "../src/engine.mjs";

export default async function handler(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "s-maxage=15, stale-while-revalidate=30");
  try {
    const net = String(req.query.network || "mainnet");
    if (!["mainnet", "fuji", "demo"].includes(net)) return res.status(400).json({ error: "Invalid network" });
    const snap = net === "demo" ? buildDemoCrisisSnapshot() : await fetchL1Snapshot({ subnetID: req.query.subnetId || PRESET_L1S[0].subnetID, network: net });
    res.status(200).json(analyzeFleet(snap));
  } catch (e) { res.status(400).json({ error: e.message || "Inspection failed" }); }
}
