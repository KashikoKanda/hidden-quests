const express = require("express");
const path = require("path");

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public"), { etag: false, maxAge: 0 }));

// ─────────────────────────────────────────────────────────────
// Login + đọc dữ liệu: chạy trong TRÌNH DUYỆT của người dùng (IP nhà).
// Nhận quest khoá vùng: trình duyệt KHÔNG thể tự đổi proxy cho từng request,
// nên riêng bước enroll đi qua server này + proxy đúng quốc gia của quest.
// ─────────────────────────────────────────────────────────────
const RESI_KEY = String(process.env.RESIFACTORY_KEY || "").trim();
const RESI_POOL = String(process.env.PROXY_POOL || "walmart_premium").trim();
const API = "https://discord.com/api/v10";

let ProxyAgent = null;
try { ProxyAgent = require("undici").ProxyAgent; } catch (e) { ProxyAgent = null; }

// Discord dùng vài mã không phải ISO (UK, EU...), ResiFactory chỉ nhận ISO alpha-2.
const CC_MAP = { UK: "gb", GB: "gb", EL: "gr", AN: "nl", XK: "rs", EU: "de", KR: "kr" };
function isoCc(cc) {
  const k = String(cc || "").toUpperCase().trim();
  return (CC_MAP[k] || k).toLowerCase();
}

async function proxyForCountry(cc) {
  if (!RESI_KEY || !cc) return null;
  const r = await fetch("https://resifactory.net/api/v1/proxies", {
    method: "POST",
    headers: {
      authorization: "Bearer " + RESI_KEY,
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/138.0.0.0",
      origin: "https://resifactory.net",
      referer: "https://resifactory.net/",
    },
    body: JSON.stringify({ pool: RESI_POOL, country: isoCc(cc), quantity: 1, format: "list" }),
  });
  const d = await r.json().catch(() => ({}));
  const line = String(d.proxies || "").split("\n").filter(Boolean)[0];
  if (!line) return null;
  const p = line.split(":");
  if (p.length < 4) return null;
  return { url: "http://" + p[2] + ":" + p.slice(3).join(":") + "@" + p[0] + ":" + p[1], demo: !!d.is_demo, asked: String(cc).toUpperCase(), used: isoCc(cc), answered: d.country || null };
}

async function egressIp(proxyUrl) {
  try {
    const r = await fetch("https://api.ipify.org?format=json", {
      dispatcher: ProxyAgent ? new ProxyAgent(proxyUrl) : undefined,
    });
    const d = await r.json();
    return d.ip || null;
  } catch (e) { return null; }
}

app.post("/api/enroll", async (req, res) => {
  const b = req.body || {};
  const token = String(b.token || "").replace(/^Bot\s+/i, "").trim();
  const questId = String(b.questId || "").trim();
  const country = b.country ? String(b.country).toUpperCase() : null;
  if (!token || !questId) return res.status(400).json({ error: "Thiếu token hoặc questId." });
  if (!ProxyAgent) return res.status(500).json({ error: "Server thiếu undici ProxyAgent." });

  // KHONG BAO GIO fallback goi thang tu IP Render: khong co proxy thi tra loi va dung.
  if (!country) return res.status(400).json({ error: "Quest không khoá vùng thì nhận trực tiếp từ trình duyệt, không gửi qua server.", via_proxy: false });

  let px = null;
  if (country) {
    try { px = await proxyForCountry(country); } catch (e) { px = null; }
    if (!px) return res.status(502).json({ error: "Không lấy được proxy cho " + country + ". Kiểm lại key/pool ResiFactory." });
  }

  const h = Object.assign(
    {
      authorization: token,
      "content-type": "application/json",
      accept: "*/*",
      "user-agent": b.ua || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36",
      "accept-language": b.al || "en-US",
      "x-discord-locale": b.l || "en-US",
      "x-discord-timezone": b.tz || "Asia/Saigon",
      "x-debug-options": b.dbg || "bugReporterEnabled",
    },
    b.sp ? { "x-super-properties": b.sp } : {},
    b.fp ? { "x-fingerprint": b.fp } : {},
    b.ii ? { "x-installation-id": b.ii } : {}
  );

  const body = {
    location: b.mobile ? 12 : 11,
    is_targeted: false,
    metadata_sealed: null,
    traffic_metadata_raw: b.traffic_raw || null,
    traffic_metadata_sealed: b.traffic_sealed || null,
  };

  try {
    const r = await fetch(API + "/quests/" + encodeURIComponent(questId) + "/enroll", {
      method: "POST",
      headers: h,
      body: JSON.stringify(body),
      dispatcher: new ProxyAgent(px.url),
    });
    const text = await r.text();
    let data = null; try { data = JSON.parse(text); } catch (e) {}
    const out = {
      status: r.status,
      ok: r.status === 200 || r.status === 204,
      via_proxy: true,
      country: country,
      proxy_demo: px ? px.demo : false,
      proxy_country: px ? px.answered : null,
      country_asked: country,
      country_used: px ? px.used : null,
      message: (data && data.message) || (r.status === 200 ? "Đã nhận" : text.slice(0, 140)),
    };
    if (b.debug) out.egress_ip = await egressIp(px.url);
    res.json(out);
  } catch (e) {
    res.status(502).json({ error: "Lỗi qua proxy: " + e.message, via_proxy: true, country: country });
  }
});

app.get("/api/proxy/status", async (_req, res) => {
  res.json({ keyReady: Boolean(RESI_KEY), pool: RESI_POOL, agentReady: Boolean(ProxyAgent) });
});

app.get("/api/egress", async (req, res) => {
  const cc = String(req.query.country || "us").toUpperCase();
  let px = null;
  try { px = await proxyForCountry(cc); } catch (e) {}
  if (!px) return res.status(502).json({ error: "Không lấy được proxy cho " + cc });
  const ip = await egressIp(px.url);
  res.json({ country_asked: cc, country_used: px.used, answered: px.answered, demo: px.demo, egress_ip: ip });
});

app.get("/health", (_req, res) => res.json({ ok: true, mode: "browser-direct+proxy-enroll", agentReady: Boolean(ProxyAgent) }));

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(process.env.PORT || 8080, () => console.log("hidden-quests on " + (process.env.PORT || 8080)));
