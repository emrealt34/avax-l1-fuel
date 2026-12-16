const RANK = { WARNING: 1, CRITICAL: 2, QUORUM_RISK: 3, INACTIVE: 4 };

export class AlertManager {
  constructor(opts = {}) {
    this.cooldownMs = Number(opts.cooldownMinutes ?? 60) * 60_000;
    this.criticalDays = Number(opts.criticalDays ?? 7);
    this.channels = {
      telegramBotToken: opts.telegramBotToken || "", telegramChatId: opts.telegramChatId || "",
      discordWebhookUrl: opts.discordWebhookUrl || "", genericWebhookUrl: opts.genericWebhookUrl || "",
    };
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
    this.history = new Map();
  }

  evaluate(report, nowMs = Date.now()) {
    if (!report?.isL1 || report.empty) return [];
    const list = [];
    if (report.summary.quorumHalt75Days !== null && report.summary.quorumHalt75Days < this.criticalDays) {
      list.push({
        key: `${report.subnetID}:quorum75`, severity: "QUORUM_RISK", subnetID: report.subnetID, network: report.network,
        title: `Consensus Quorum Halt (<75% AlphaConfidence/K) in ${report.summary.quorumHalt75Days}d`,
        message: `L1 ${report.subnetID} stalls below 75% weight in ${report.summary.quorumHalt75Days}d. 30d top-up: ${report.summary.fleetTopUp30dAvax} AVAX.`,
      });
    }
    for (const v of report.validators) {
      if (v.status === "HEALTHY") { this.history.delete(`${report.subnetID}:${v.nodeID}`); continue; }
      list.push({
        key: `${report.subnetID}:${v.nodeID}`, severity: v.status, subnetID: report.subnetID, network: report.network, nodeID: v.nodeID,
        title: `Validator ${v.status}: ${v.nodeID}`,
        message: v.active ? `${v.balanceAvax} AVAX left (~${v.runwayDays}d). CLI: ${v.platformCliCmd || "N/A"}` : "Balance hit 0 AVAX (INACTIVE).",
      });
    }
    const fire = [];
    for (const a of list) {
      const prev = this.history.get(a.key);
      if (!prev || RANK[a.severity] > RANK[prev.severity] || nowMs - prev.sentAt >= this.cooldownMs) {
        this.history.set(a.key, { severity: a.severity, sentAt: nowMs });
        fire.push({ ...a, timestamp: new Date(nowMs).toISOString() });
      }
    }
    return fire;
  }

  async dispatch(alerts) {
    if (!alerts?.length) return { sent: 0, errors: [] };
    let sent = 0; const errors = [];
    for (const a of alerts) {
      const tasks = [];
      if (this.channels.telegramBotToken && this.channels.telegramChatId) {
        tasks.push(this.fetchImpl(`https://api.telegram.org/bot${this.channels.telegramBotToken}/sendMessage`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: this.channels.telegramChatId, text: `[${a.severity}] ${a.title}\n${a.message}` }),
        }));
      }
      if (this.channels.discordWebhookUrl) {
        tasks.push(this.fetchImpl(this.channels.discordWebhookUrl, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ embeds: [{ title: `[${a.severity}] ${a.title}`, description: a.message, color: a.severity === "WARNING" ? 0xd97706 : 0xdc2626, timestamp: a.timestamp }] }),
        }));
      }
      if (this.channels.genericWebhookUrl) {
        tasks.push(this.fetchImpl(this.channels.genericWebhookUrl, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a),
        }));
      }
      for (const r of await Promise.allSettled(tasks)) {
        if (r.status === "fulfilled" && r.value.ok) sent++;
        else errors.push(r.status === "rejected" ? r.reason?.message : `HTTP ${r.value.status}`);
      }
    }
    return { sent, errors };
  }
}
