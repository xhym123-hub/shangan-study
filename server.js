const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const HOST = process.env.HOST || "0.0.0.0";
const PORT = Number(process.env.PORT || 3000);
const INVITE_CODE = process.env.INVITE_CODE || "GK2027";
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "server-data.json");
const sessions = new Map();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

function ensureDataFile() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ users: [], records: [], cheers: [] }, null, 2));
  }
}

function readData() {
  ensureDataFile();
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return { users: [], records: [], cheers: [] };
  }
}

function writeData(data) {
  ensureDataFile();
  const tempFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2));
  fs.renameSync(tempFile, DATA_FILE);
}

function json(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

function parseCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
      const index = part.indexOf("=");
      return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
    })
  );
}

function getSessionUser(req, data) {
  const sessionId = parseCookies(req).session;
  const userId = sessionId && sessions.get(sessionId);
  return data.users.find((user) => user.id === userId) || null;
}

function requireUser(req, res, data) {
  const user = getSessionUser(req, data);
  if (!user) {
    json(res, 401, { error: "请先登录" });
    return null;
  }
  return user;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) reject(new Error("请求内容过大"));
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("请求格式错误"));
      }
    });
    req.on("error", reject);
  });
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function verifyPassword(password, user) {
  const candidate = hashPassword(password, user.passwordSalt).hash;
  return crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(user.passwordHash, "hex"));
}

function publicUser(user) {
  return { id: user.id, username: user.username, displayName: user.displayName };
}

function createSession(userId) {
  const sessionId = crypto.randomBytes(32).toString("hex");
  sessions.set(sessionId, userId);
  return sessionId;
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(date) {
  const result = startOfDay(date);
  const day = result.getDay() || 7;
  result.setDate(result.getDate() - day + 1);
  return result;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function dateKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function totalMinutes(records) {
  return records.reduce((sum, record) => sum + Number(record.minutes || 0), 0);
}

function calculateStreak(records) {
  const days = new Set(records.map((record) => dateKey(record.createdAt)));
  let cursor = startOfDay(new Date());
  if (!days.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function leaderboard(data, period) {
  const now = new Date();
  const currentStart = period === "today" ? startOfDay(now) : period === "month" ? startOfMonth(now) : startOfWeek(now);
  const previousStart = new Date(currentStart);
  const previousEnd = new Date(currentStart);
  if (period === "today") previousStart.setDate(previousStart.getDate() - 1);
  else if (period === "month") previousStart.setMonth(previousStart.getMonth() - 1);
  else previousStart.setDate(previousStart.getDate() - 7);

  return data.users.map((user) => {
    const records = data.records.filter((record) => record.userId === user.id);
    const current = totalMinutes(records.filter((record) => new Date(record.createdAt) >= currentStart));
    const previous = totalMinutes(records.filter((record) => {
      const createdAt = new Date(record.createdAt);
      return createdAt >= previousStart && createdAt < previousEnd;
    }));
    const progress = previous ? Math.round(((current - previous) / previous) * 100) : null;
    return { ...publicUser(user), minutes: current, streak: calculateStreak(records), progress };
  }).sort((a, b) => b.minutes - a.minutes || a.displayName.localeCompare(b.displayName, "zh-CN"));
}

async function handleApi(req, res, url) {
  const data = readData();
  const method = req.method;

  if (method === "POST" && url.pathname === "/api/register") {
    const body = await readBody(req);
    const username = String(body.username || "").trim();
    const displayName = String(body.displayName || username).trim();
    const password = String(body.password || "");
    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) return json(res, 400, { error: "用户名需为 3-24 位字母、数字或下划线" });
    if (displayName.length < 1 || displayName.length > 20) return json(res, 400, { error: "昵称需为 1-20 个字符" });
    if (password.length < 6 || password.length > 72) return json(res, 400, { error: "密码需为 6-72 位" });
    if (body.inviteCode !== INVITE_CODE) return json(res, 400, { error: "邀请码无效" });
    if (data.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) return json(res, 409, { error: "用户名已存在" });
    const passwordData = hashPassword(password);
    const user = {
      id: crypto.randomUUID(),
      username,
      displayName,
      passwordSalt: passwordData.salt,
      passwordHash: passwordData.hash,
      createdAt: new Date().toISOString()
    };
    data.users.push(user);
    writeData(data);
    const sessionId = createSession(user.id);
    return json(res, 201, { user: publicUser(user) }, { "Set-Cookie": `session=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` });
  }

  if (method === "POST" && url.pathname === "/api/login") {
    const body = await readBody(req);
    const user = data.users.find((item) => item.username.toLowerCase() === String(body.username || "").trim().toLowerCase());
    if (!user || !verifyPassword(String(body.password || ""), user)) return json(res, 401, { error: "用户名或密码错误" });
    const sessionId = createSession(user.id);
    return json(res, 200, { user: publicUser(user) }, { "Set-Cookie": `session=${sessionId}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000` });
  }

  if (method === "POST" && url.pathname === "/api/logout") {
    const sessionId = parseCookies(req).session;
    if (sessionId) sessions.delete(sessionId);
    return json(res, 200, { ok: true }, { "Set-Cookie": "session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
  }

  if (method === "GET" && url.pathname === "/api/me") {
    const user = getSessionUser(req, data);
    return user ? json(res, 200, { user: publicUser(user), inviteCode: INVITE_CODE }) : json(res, 401, { error: "未登录" });
  }

  const user = requireUser(req, res, data);
  if (!user) return;

  if (method === "GET" && url.pathname === "/api/records") {
    return json(res, 200, { records: data.records.filter((record) => record.userId === user.id) });
  }

  if (method === "POST" && url.pathname === "/api/records") {
    const body = await readBody(req);
    const minutes = Number(body.minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) return json(res, 400, { error: "学习时长需为 1-720 分钟" });
    if (!String(body.subject || "").trim()) return json(res, 400, { error: "请选择学习科目" });
    const record = {
      id: crypto.randomUUID(),
      userId: user.id,
      source: String(body.source || "manual"),
      subject: String(body.subject),
      minutes,
      note: String(body.note || "").slice(0, 80),
      createdAt: new Date().toISOString()
    };
    data.records.push(record);
    writeData(data);
    return json(res, 201, { record });
  }

  if (method === "GET" && url.pathname === "/api/leaderboard") {
    const period = ["today", "week", "month"].includes(url.searchParams.get("period")) ? url.searchParams.get("period") : "week";
    return json(res, 200, { leaderboard: leaderboard(data, period) });
  }

  if (method === "GET" && url.pathname === "/api/cheers") {
    const cheers = data.cheers.slice(-50).map((cheer) => {
      const from = data.users.find((item) => item.id === cheer.fromUserId);
      const to = data.users.find((item) => item.id === cheer.toUserId);
      return { id: cheer.id, from: from?.displayName || "好友", to: to?.displayName || "好友", message: cheer.message, createdAt: cheer.createdAt };
    });
    return json(res, 200, { cheers });
  }

  if (method === "POST" && url.pathname === "/api/cheers") {
    const body = await readBody(req);
    const toUser = data.users.find((item) => item.id === body.toUserId);
    const message = String(body.message || "").trim();
    if (!toUser) return json(res, 400, { error: "好友不存在" });
    if (!message || message.length > 40) return json(res, 400, { error: "留言需为 1-40 个字符" });
    data.cheers.push({ id: crypto.randomUUID(), fromUserId: user.id, toUserId: toUser.id, message, createdAt: new Date().toISOString() });
    writeData(data);
    return json(res, 201, { ok: true });
  }

  json(res, 404, { error: "接口不存在" });
}

function serveStatic(req, res, url) {
  const pathname = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.resolve(ROOT, `.${pathname}`);
  if (!filePath.startsWith(ROOT) || filePath.startsWith(DATA_DIR)) return json(res, 403, { error: "禁止访问" });
  fs.readFile(filePath, (error, content) => {
    if (error) return json(res, error.code === "ENOENT" ? 404 : 500, { error: "文件不存在" });
    res.writeHead(200, { "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (error) {
    json(res, 500, { error: error.message || "服务器错误" });
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`上岸计划已启动：http://${HOST}:${PORT}`);
    console.log(`共享邀请码：${INVITE_CODE}`);
  });
}

module.exports = { server, readData, writeData, hashPassword, verifyPassword, leaderboard };
