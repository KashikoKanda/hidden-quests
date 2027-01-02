const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 8080;

// Toàn bộ việc gọi Discord chạy trong trình duyệt của người dùng (IP nhà).
// Server chỉ phục vụ file tĩnh, không giữ token, không proxy.
app.use(express.static(path.join(__dirname, "public"), { etag: false, maxAge: 0 }));

app.get("/health", (_req, res) => res.json({ ok: true, mode: "browser-direct" }));

app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log("hidden-quests (browser-direct) on " + PORT));
