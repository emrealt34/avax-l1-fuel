import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchL1Snapshot } from "./rpc.mjs";
import { analyzeFleet, buildTopUpPlan, buildDemoCrisisSnapshot, PRESET_L1S } from "./engine.mjs";
import { renderPrometheusMetrics } from "./prometheus.mjs";
import { AlertManager } from "./alerts.mjs";

const HTML_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/index.html");
const SEC = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
};

export function createFuelServer(cfg = {}) {
  const network = cfg.network || process.env.AVAX_NETWORK || "mainnet";
  const rpcUrls = cfg.rpcUrls || (process.env.AVAX_P_CHAIN_RPCS ? process.env.AVAX_P_CHAIN_RPCS.split(",") : []);
  const subnetIds = cfg.subnetIds || (process.env.SUBNET_IDS || PRESET_L1S[0].subnetID).split(",").map((s) => s.trim()).filter(Boolean);
  const pollMs = Number(cfg.pollIntervalSeconds ?? process.env.POLL_INTERVAL_SECONDS ?? 60) * 1000;
  const limit = Number(cfg.rateLimitPerMin ?? process.env.RATE_LIMIT_PER_MIN ?? 60);
  const warningDays = Number(cfg.warningDays ?? process.env.WARNING_DAYS ?? 30);
  const criticalDays = Number(cfg.criticalDays ?? process.env.CRITICAL_DAYS ?? 7);
  const fetchImpl = cfg.fetchImpl ?? globalThis.fetch;

  const am = new AlertManager({
    criticalDays, cooldownMinutes: Number(process.env.ALERT_COOLDOWN_MINUTES ?? 60),
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN, telegramChatId: process.env.TELEGRAM_CHAT_ID,
    discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL, genericWebhookUrl: process.env.GENERIC_WEBHOOK_URL, fetchImpl,
  });

  const cache = new Map(), buckets = new Map();
  let latestReports = [], latestErrors = [], lastPollAt = null, timer = null;

  const allow = (ip) => {
    if (limit <= 0) return true;
    const now = Date.now(), b = buckets.get(ip);
    if (!b || now - b.t >= 60_000) { if (buckets.size > 2000) buckets.clear(); buckets.set(ip, { t: now, c: 1 }); return true; }
    return b.c < limit ? (b.c++, true) : false;
  };

  async function pollMonitoredSubnets() {
    const reports = [], errors = [];
    for (const subnetID of subnetIds) {
      try {
        const rep = analyzeFleet(await fetchL1Snapshot({ subnetID, network, rpcUrls, fetchImpl }), { warningDays, criticalDays });
        reports.push(rep);
        const alerts = am.evaluate(rep);
        if (alerts.length) await am.dispatch(alerts);
      } catch (e) { errors.push({ subnetID, network, error: e.message }); }
    }
    latestReports = reports; latestErrors = errors; lastPollAt = new Date().toISOString();
  }

  async function inspect(subnetID, net) {
    if (net === "demo") return analyzeFleet(buildDemoCrisisSnapshot(), { warningDays, criticalDays });
    const k = `${net}:${subnetID}`, c = cache.get(k);
    if (c && Date.now() - c.ts < 15_000) return c.rep;
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    const rep = analyzeFleet(await fetchL1Snapshot({ subnetID, network: net, rpcUrls: net === network ? rpcUrls : [], fetchImpl }), { warningDays, criticalDays });
    cache.set(k, { ts: Date.now(), rep });
    return rep;
  }

  const sendJson = (res, code, data) => {
    res.writeHead(code, { ...SEC, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(data, null, 2));
  };

  const server = http.createServer(async (req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "Method Not Allowed" });
    if (!allow(req.socket?.remoteAddress || "unknown")) return sendJson(res, 429, { error: "Rate limit exceeded" });
    try {
      const u = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      if (u.pathname === "/" || u.pathname === "/index.html") { res.writeHead(200, { ...SEC, "Content-Type": "text/html; charset=utf-8" }); return res.end(fs.readFileSync(HTML_PATH, "utf-8")); }
      if (u.pathname === "/api/health") return sendJson(res, 200, { status: "ok", version: "0.2.0", network, monitoredSubnets: subnetIds, lastPollAt, scrapeErrorCount: latestErrors.length });
      if (u.pathname === "/api/inspect") {
        const net = u.searchParams.get("network") || network;
        if (!["mainnet", "fuji", "demo"].includes(net)) return sendJson(res, 400, { error: "network must be mainnet, fuji, or demo" });
        return sendJson(res, 200, await inspect(u.searchParams.get("subnetId") || subnetIds[0], net));
      }
      if (u.pathname === "/api/plan") {
        const rep = await inspect(u.searchParams.get("subnetId") || subnetIds[0], u.searchParams.get("network") || network);
        return sendJson(res, 200, buildTopUpPlan(rep, { targetDays: Number(u.searchParams.get("targetDays") || 30), triggerBelowDays: Number(u.searchParams.get("triggerBelowDays") || 14), maxBudgetAvax: Number(u.searchParams.get("maxBudgetAvax") || 20) }));
      }
      if (u.pathname === "/metrics") {
        if (!lastPollAt && subnetIds.length) await pollMonitoredSubnets();
        res.writeHead(200, { ...SEC, "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
        return res.end(renderPrometheusMetrics(latestReports, latestErrors));
      }
      sendJson(res, 404, { error: "Not Found" });
    } catch (e) { sendJson(res, 400, { error: e.message || "Bad Request" }); }
  });

  return {
    server, pollMonitoredSubnets,
    startPolling() { if (pollMs > 0) { pollMonitoredSubnets().catch(() => {}); timer = setInterval(() => pollMonitoredSubnets().catch(() => {}), pollMs); timer.unref?.(); } },
    stopPolling() { if (timer) clearInterval(timer); },
  };
}
