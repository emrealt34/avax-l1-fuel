export const DEFAULT_RPCS = {
  mainnet: ["https://api.avax.network/ext/bc/P"],
  fuji: ["https://api.avax-test.network/ext/bc/P"],
};

export function resolveRpcPool(network = "mainnet", customRpcs = []) {
  const cleaned = (Array.isArray(customRpcs) ? customRpcs : String(customRpcs || "").split(","))
    .map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u));
  if (cleaned.length > 0) return cleaned;
  const n = String(network || "mainnet").toLowerCase();
  return n === "fuji" || n === "testnet" ? DEFAULT_RPCS.fuji : DEFAULT_RPCS.mainnet;
}

export async function pChainRpc(rpcUrl, method, params = {}, opts = {}) {
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  const res = await fetchImpl(rpcUrl, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from P-Chain RPC`);
  const payload = await res.json();
  if (payload.error) {
    const err = new Error(`RPC ${method}: ${payload.error.message || "unknown error"}`);
    err.nonRetryable = true;
    throw err;
  }
  return payload.result;
}

export async function fetchL1Snapshot({ subnetID, network = "mainnet", rpcUrls = [], fetchImpl } = {}) {
  const cleanId = String(subnetID || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{30,70}$/.test(cleanId)) {
    throw new Error("Invalid Subnet ID: expected CB58 identifier (30-70 chars).");
  }
  const pool = resolveRpcPool(network, rpcUrls);
  let lastErr;
  for (const rpcUrl of pool) {
    try {
      const [feeState, valResp, feeConfig] = await Promise.all([
        pChainRpc(rpcUrl, "platform.getValidatorFeeState", {}, { fetchImpl }),
        pChainRpc(rpcUrl, "platform.getCurrentValidators", { subnetID: cleanId }, { fetchImpl }),
        pChainRpc(rpcUrl, "platform.getValidatorFeeConfig", {}, { fetchImpl }).catch(() => null),
      ]);
      return {
        network: String(network).toLowerCase() === "fuji" ? "fuji" : "mainnet",
        rpcUsed: rpcUrl, subnetID: cleanId, fetchedAt: new Date().toISOString(),
        feeState, feeConfig, validators: Array.isArray(valResp?.validators) ? valResp.validators : [],
      };
    } catch (err) {
      lastErr = err;
      if (err?.nonRetryable) throw err;
    }
  }
  throw lastErr || new Error("All P-Chain RPC endpoints failed");
}
