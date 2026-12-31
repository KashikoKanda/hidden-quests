const express = require("express");
const crypto = require("crypto");
const path = require("path");

const API = "https://discord.com/api/v10";
const CATALOG = "https://api.discordquest.com/api/quests";
const PORT = process.env.PORT || 8080;
const sessions = new Map();

// ── Proxy: danh sach tu env PROXY_LIST (http://user:pass@host:port, ngan cach dau phay) ──
const PROXIES = String(process.env.PROXY_LIST || "").split(/[,\n;]/).map((x) => x.trim()).filter(Boolean);
let proxyIdx = 0;
const nextProxy = () => (PROXIES.length ? PROXIES[proxyIdx++ % PROXIES.length] : null);
let ProxyAgent = null;
try { ({ ProxyAgent } = require("undici")); } catch { ProxyAgent = null; }

// Dinh danh co dinh cho MOI request (giong ban cu da chay duoc: UA client Discord, khong sp/khong fingerprint)
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36";
const headers = (token) => ({
  authorization: String(token || "").replace(/^Bot\s+/i, "").trim(),
  "content-type": "application/json",
  accept: "*/*",
  "accept-language": "en-US",
  "user-agent": UA,
  "x-discord-locale": "en-US",
  "x-discord-timezone": "Asia/Saigon",
  "x-debug-options": "bugReporterEnabled",
});

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

async function dapi(token, method, p, body, proxyUrl) {
  const opts = { method, headers: headers(token), body: body === undefined ? undefined : JSON.stringify(body) };
  if (proxyUrl && ProxyAgent) opts.dispatcher = new ProxyAgent(proxyUrl);
  const r = await fetch(API + p, opts);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}

let catalogCache = { at: 0, list: [] };
async function getCatalog() {
  if (Date.now() - catalogCache.at < 5 * 60_000 && catalogCache.list.length) return catalogCache.list;
  const r = await fetch(CATALOG, { headers: { accept: "application/json" } });
  const list = await r.json();
  catalogCache = { at: Date.now(), list: Array.isArray(list) ? list : [] };
  return catalogCache.list;
}

function summarize(q) {
  const c = q.config || {};
  const tasks = (c.task_config_v2 || {}).tasks || (c.task_config || {}).tasks || {};
  const type = Object.keys(tasks)[0] || "";
  const target = (tasks[type] || {}).target || 0;
  const app = c.application || {};
  return {
    id: q.id,
    name: (c.messages || {}).quest_name || app.name || q.id,
    app: app.name || "",
    type,
    target,
    starts_at: c.starts_at || null,
    expires_at: c.expires_at || null,
    mobile: Boolean(tasks.WATCH_VIDEO_ON_MOBILE) && !tasks.WATCH_VIDEO,
    traffic_raw: q.traffic_metadata_raw || null,
    traffic_sealed: q.traffic_metadata_sealed || null,
  };
}

app.post("/api/login", async (req, res) => {
  const token = String(req.body?.token || "").trim();
  if (!token) return res.status(400).json({ error: "Dán token Discord vào." });
  const me = await dapi(token, "GET", "/users/@me");
  if (me.status !== 200) {
    return res.status(me.status === 401 ? 401 : 502).json({ error: me.json?.message || `Discord trả ${me.status}`, code: me.json?.code });
  }
  const sid = crypto.randomBytes(16).toString("hex");
  sessions.set(sid, { token, user: me.json });
  res.json({ sid, profile: { id: me.json.id, username: me.json.username, global_name: me.json.global_name } });
});

function auth(req, res) {
  const s = sessions.get(String(req.body?.sid || req.query.sid || ""));
  if (!s) { res.status(401).json({ error: "Chưa đăng nhập hoặc phiên đã hết." }); return null; }
  return s;
}

app.get("/api/hidden", async (req, res) => {
  const s = auth(req, res); if (!s) return;
  const mine = await dapi(s.token, "GET", "/quests/@me");
  if (mine.status !== 200) return res.status(mine.status).json({ error: mine.json?.message || `Discord trả ${mine.status}` });
  const myQuests = (mine.json.quests || []).map(summarize);
  const mineIds = new Set(myQuests.map((q) => q.id));
  const catalog = await getCatalog();
  const now = Date.now();
  const hidden = catalog
    .filter((q) => q && q.id && !mineIds.has(q.id))
    .map(summarize)
    .filter((q) => {
      const exp = q.expires_at ? Date.parse(q.expires_at) : 0;
      const start = q.starts_at ? Date.parse(q.starts_at) : 0;
      return (!exp || exp > now) && (!start || start <= now) && q.target > 0 && q.type;
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  res.json({ profile: s.user.username, mine: myQuests.length, enrolled: myQuests.filter((q) => q.target).length, hidden, catalogSize: catalog.length });
});

app.post("/api/enroll", async (req, res) => {
  const s = auth(req, res); if (!s) return;
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: "Không có quest nào để nhận." });
  const out = [];
  const usedProxy = nextProxy();
  for (const it of items) {
    const qid = String(it.id || "");
    if (!qid) continue;
    const body = {
      location: it.mobile ? 12 : 11,
      is_targeted: false,
      metadata_sealed: null,
      traffic_metadata_raw: it.traffic_raw || null,
      traffic_metadata_sealed: it.traffic_sealed || null,
    };
    const r = await dapi(s.token, "POST", `/quests/${encodeURIComponent(qid)}/enroll`, body, usedProxy);
    out.push({
      id: qid,
      name: it.name || qid,
      ok: r.status === 200 || r.status === 204,
      status: r.status,
      message: r.json?.message || (r.status === 200 ? "Đã nhận" : r.text.slice(0, 120)),
    });
    await new Promise((r2) => setTimeout(r2, 900));
  }
  res.json({ total: out.length, ok: out.filter((x) => x.ok).length, via_proxy: Boolean(usedProxy), results: out });
});

app.get("/api/proxy/status", (_req, res) => {
  const mask = (u) => { try { const x = new URL(u); return `${x.protocol}//${x.username ? "***@" : ""}${x.hostname}:${x.port}`; } catch { return "?"; } };
  res.json({ count: PROXIES.length, agentReady: Boolean(ProxyAgent), sample: PROXIES.slice(0, 3).map(mask) });
});

app.get("/health", (_req, res) => res.json({ ok: true, sessions: sessions.size }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log("hidden-quests on " + PORT));
