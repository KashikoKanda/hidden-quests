const express = require("express");
const crypto = require("crypto");
const path = require("path");

const API = "https://discord.com/api/v10";
const CATALOG = "https://api.discordquest.com/api/quests";
const PORT = process.env.PORT || 8080;
const sessions = new Map();

// ── Audit log: ghi lại từng request để biết chính xác cái gì giết token ──
const AUDIT = [];
function audit(entry) {
  AUDIT.push({ t: new Date().toISOString(), ...entry });
  if (AUDIT.length > 600) AUDIT.splice(0, AUDIT.length - 600);
}

// ── Proxy: KHONG lay san. Moi quest biet quoc gia cua no, enroll thi xin 1 proxy dung quoc gia do.
const RESI_KEY = String(process.env.RESIFACTORY_KEY || "").trim();
const RESI_POOL = String(process.env.PROXY_POOL || "walmart_premium").trim();
let ProxyAgent = null;
try { ({ ProxyAgent } = require("undici")); } catch { ProxyAgent = null; }

async function proxyForCountry(cc) {
  if (!cc || !RESI_KEY || !ProxyAgent) return null;
  const r = await fetch("https://resifactory.net/api/v1/proxies", {
    method: "POST",
    headers: {
      authorization: "Bearer " + RESI_KEY,
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0.0.0",
      origin: "https://resifactory.net",
      referer: "https://resifactory.net/",
    },
    body: JSON.stringify({ pool: RESI_POOL, country: String(cc).toLowerCase(), quantity: 1, format: "list" }),
  });
  const d = await r.json().catch(() => null);
  const line = String(d?.proxies || "").split("\n").map((x) => x.trim()).filter(Boolean)[0];
  if (!line || d?.is_demo) return null;
  const [host, port, user, ...pw] = line.split(":");
  if (!host || !port || !user) return null;
  return `http://${user}:${pw.join(":")}@${host}:${port}`;
}

// Dinh danh: neu owner dan KHOI JSON Console thi dung DUNG 1:1 (ua/sp/fp/ii/al/l/tz),
// neu chi co token tran thi dung bo client Discord co dinh nhu ban cu.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36";

function parseIdentity(raw) {
  const str = String(raw || "").trim();
  if (!str) return null;
  if (str.startsWith("{")) {
    let j;
    try { j = JSON.parse(str); } catch { return null; }
    const tok = String(j.t || j.token || "").trim().replace(/^Bot\s+/i, "");
    if (!tok) return null;
    const r = j.raw || {};
    return {
      token: tok,
      oneToOne: true,
      ua: j.ua || null,
      al: j.al || j.als || null,
      l: j.l || null,
      tz: j.tz || null,
      sp: j.sp || r["x-super-properties"] || null,
      fp: j.fp || r["x-fingerprint"] || null,
      ii: j.ii || r["x-installation-id"] || null,
      dbg: j.dbg || r["x-debug-options"] || null,
    };
  }
  return { token: str.replace(/^Bot\s+/i, ""), oneToOne: false };
}

function headers(ident) {
  const id = typeof ident === "string" ? { token: ident } : (ident || {});
  const h = {
    authorization: String(id.token || "").replace(/^Bot\s+/i, "").trim(),
    "content-type": "application/json",
    accept: "*/*",
    "accept-language": id.oneToOne && id.al ? id.al : "en-US",
    "user-agent": id.oneToOne && id.ua ? id.ua : UA,
    "x-discord-locale": id.oneToOne && id.l ? id.l : "en-US",
    "x-discord-timezone": id.oneToOne && id.tz ? id.tz : "Asia/Saigon",
    "x-debug-options": (id.oneToOne && id.dbg) ? id.dbg : "bugReporterEnabled",
  };
  // 1:1: chi gui sp/fp/ii khi khoi Console THAT SU co, khong tu sinh
  if (id.oneToOne && id.sp) h["x-super-properties"] = id.sp;
  if (id.oneToOne && id.fp) h["x-fingerprint"] = id.fp;
  if (id.oneToOne && id.ii) h["x-installation-id"] = id.ii;
  return h;
}

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

async function health(ident, label, proxyUrl) {
  const r = await dapi(ident, "GET", "/users/@me", undefined, proxyUrl);
  audit({ kind: "health", label, status: r.status, via: proxyUrl ? "proxy" : "render", msg: (r.json && r.json.message) || "" });
  return r.status;
}

async function dapi(ident, method, p, body, proxyUrl) {
  const opts = { method, headers: headers(ident), body: body === undefined ? undefined : JSON.stringify(body) };
  if (proxyUrl && ProxyAgent) opts.dispatcher = new ProxyAgent(proxyUrl);
  const r = await fetch(API + p, opts);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch {}
  audit({ kind: "discord", method, path: p.replace(/\/quests\/[0-9]+/, "/quests/<id>"), status: r.status,
          via: proxyUrl ? "proxy" : "render", msg: (json && json.message) || "" });
  return { status: r.status, json, text };
}

let regionsCache = { at: 0, map: {} };
async function getRegions() {
  if (Date.now() - regionsCache.at < 5 * 60_000 && Object.keys(regionsCache.map).length) return regionsCache.map;
  try {
    const r = await fetch("https://api.discordquest.com/api/regions", { headers: { accept: "application/json" } });
    const d = await r.json();
    const map = {};
    for (const q of d.quests || []) map[String(q.id)] = { global: !!q.is_global, include: q.regions?.include || [], exclude: q.regions?.exclude || [] };
    regionsCache = { at: Date.now(), map };
  } catch { regionsCache = { at: Date.now(), map: {} }; }
  return regionsCache.map;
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
  const rewards = (((c.rewards_config || {}).rewards) || []).map((r) => ({
    name: ((r.messages || {}).name) || "Phần thưởng",
    type: r.type || 0,
  }));
  return {
    id: q.id,
    name: (c.messages || {}).quest_name || app.name || q.id,
    app: app.name || "",
    type,
    target,
    starts_at: c.starts_at || null,
    expires_at: c.expires_at || null,
    rewards,
    rewardText: rewards.map((r) => r.name).join(", "),
    mobile: Boolean(tasks.WATCH_VIDEO_ON_MOBILE) && !tasks.WATCH_VIDEO,
    traffic_raw: q.traffic_metadata_raw || null,
    traffic_sealed: q.traffic_metadata_sealed || null,
  };
}

app.post("/api/login", async (req, res) => {
  const ident = parseIdentity(req.body?.token);
  const country = String(req.body?.country || "").trim().toLowerCase();
  if (!ident) return res.status(400).json({ error: "Dán token Discord hoặc khối JSON Console vào." });

  // MỘT PHIÊN = MỘT IP. Chọn nước ngay từ login và giữ đúng proxy đó cho mọi request.
  let proxy = null;
  if (country && country !== "direct") {
    try { proxy = await proxyForCountry(country); } catch { proxy = null; }
    if (!proxy) return res.status(502).json({ error: `Không lấy được proxy cho ${country.toUpperCase()}. Kiểm lại key/pool ResiFactory.` });
  }
  audit({ kind: "login_attempt", country: country || "direct", identity: ident.oneToOne ? "1:1 thiet bi" : "client co dinh",
          ua: String(ident.oneToOne && ident.ua ? ident.ua : UA).slice(0, 46),
          co_sp: Boolean(ident.oneToOne && ident.sp), co_ii: Boolean(ident.oneToOne && ident.ii), co_fp: Boolean(ident.oneToOne && ident.fp) });
  const me = await dapi(ident, "GET", "/users/@me", undefined, proxy);
  if (me.status !== 200) {
    return res.status(me.status === 401 ? 401 : 502).json({
      error: me.json?.message || `Discord trả ${me.status}`,
      code: me.json?.code,
      hint: proxy ? "Request này đã đi qua proxy của nước đã chọn." : "Request này đi thẳng từ IP server.",
    });
  }
  audit({ kind: "login", uid: me.json.id, user: me.json.username, status: 200, country: country || "direct",
          via: proxy ? "proxy" : "render", identity: ident.oneToOne ? "1:1 thiet bi" : "client co dinh" });
  const sid = crypto.randomBytes(16).toString("hex");
  sessions.set(sid, { ident, user: me.json, country: country || "direct", proxy });
  const u = me.json;
  res.json({ sid, country: country || "direct", via_proxy: Boolean(proxy), identity: ident.oneToOne ? "1:1 thiet bi" : "client co dinh", profile: {
    id: u.id, username: u.username, global_name: u.global_name,
    avatar: u.avatar || null, banner: u.banner || null,
    accent: u.accent_color || null, discriminator: u.discriminator || "0",
  } });
});

function auth(req, res) {
  const s = sessions.get(String(req.body?.sid || req.query.sid || ""));
  if (!s) { res.status(401).json({ error: "Chưa đăng nhập hoặc phiên đã hết." }); return null; }
  return s;
}

app.get("/api/hidden", async (req, res) => {
  const s = auth(req, res); if (!s) return;
  const mine = await dapi(s.ident, "GET", "/quests/@me", undefined, s.proxy);
  if (mine.status !== 200) return res.status(mine.status).json({ error: mine.json?.message || `Discord trả ${mine.status}` });
  const myQuests = (mine.json.quests || []).map(summarize);
  const mineIds = new Set(myQuests.map((q) => q.id));
  const catalog = await getCatalog();
  const regions = await getRegions();
  const now = Date.now();
  const hidden = catalog
    .filter((q) => q && q.id && !mineIds.has(q.id))
    .map((q) => {
      const r = regions[String(q.id)] || {};
      const item = summarize(q);
      item.global = !!r.global;
      item.country = (!r.global && r.include && r.include.length) ? String(r.include[0]).toUpperCase() : null;
      item.exclude = r.exclude || [];
      const sc = String(s.country || "direct").toLowerCase();
      item.allowed = !item.country || sc === "direct" || item.country.toLowerCase() === sc;
      return item;
    })
    .filter((q) => {
      const exp = q.expires_at ? Date.parse(q.expires_at) : 0;
      const start = q.starts_at ? Date.parse(q.starts_at) : 0;
      return (!exp || exp > now) && (!start || start <= now) && q.target > 0 && q.type;
    })
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  res.json({ country: s.country || "direct", via_proxy: Boolean(s.proxy), identity: s.ident && s.ident.oneToOne ? "1:1 thiet bi" : "client co dinh", profile: {
    id: s.user.id, username: s.user.username, global_name: s.user.global_name,
    avatar: s.user.avatar || null, banner: s.user.banner || null, accent: s.user.accent_color || null,
  }, mine: myQuests.length, enrolled: myQuests.filter((q) => q.target).length, hidden, catalogSize: catalog.length });
});

app.post("/api/enroll", async (req, res) => {
  const s = auth(req, res); if (!s) return;
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: "Không có quest nào để nhận." });
  const out = [];
  // Mọi request của lượt này dùng ĐÚNG một proxy của phiên, không nhảy nước giữa chừng.
  const batchProxy = s.proxy || null;
  audit({ kind: "batch_start", country: s.country || "direct", batchProxy: batchProxy ? "co" : "khong" });
  const before = await health(s.ident, "trước khi nhận", batchProxy);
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
    const sc = String(s.country || "direct").toLowerCase();
    if (it.country && sc !== "direct" && it.country.toLowerCase() !== sc) {
      out.push({ id: qid, name: it.name, ok: false, status: 0, country: it.country, via_proxy: false, message: `Quest của ${it.country}, phiên này đang ở ${sc.toUpperCase()} — bỏ qua để không đổi IP` });
      continue;
    }
    const px = batchProxy;
    audit({ kind: "enroll", quest: qid, name: it.name, country: it.country || "GLOBAL", proxy: px ? "co" : "khong", location: body.location });
    const r = await dapi(s.ident, "POST", `/quests/${encodeURIComponent(qid)}/enroll`, body, px);
    out.push({
      id: qid,
      name: it.name || qid,
      ok: r.status === 200 || r.status === 204,
      status: r.status,
      country: it.country || "GLOBAL",
      via_proxy: Boolean(px),
      message: r.json?.message || (r.status === 200 ? "Đã nhận" : r.text.slice(0, 120)),
    });
    await new Promise((r2) => setTimeout(r2, 900));
  }
  const after = await health(s.ident, "sau khi nhận", batchProxy);
  audit({ kind: "batch", total: out.length, ok: out.filter((x) => x.ok).length, health_before: before, health_after: after });
  res.json({ total: out.length, ok: out.filter((x) => x.ok).length, health_before: before, health_after: after, results: out });
});

app.get("/api/proxy/status", (_req, res) => {
  res.json({ mode: "on-demand theo quốc gia", keyReady: Boolean(RESI_KEY), pool: RESI_POOL, agentReady: Boolean(ProxyAgent) });
});

app.get("/api/log", (_req, res) => res.json({ lines: AUDIT.slice(-200) }));

app.get("/health", (_req, res) => res.json({ ok: true, sessions: sessions.size }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log("hidden-quests on " + PORT));
