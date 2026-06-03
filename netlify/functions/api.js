const crypto = require("crypto");

const DATA_KEY = "server-data";
const STORE_NAME = "shangan-study-data";
const INVITE_CODE = process.env.INVITE_CODE || "GK2027";
const SESSION_SECRET = process.env.SESSION_SECRET || "change-this-secret-in-netlify";

function response(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
    body: JSON.stringify(body)
  };
}

function parseCookies(event) {
  return Object.fromEntries(
    (event.headers.cookie || event.headers.Cookie || "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf("=");
        return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      })
  );
}

function sign(value) {
  return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
}

function createSessionCookie(userId) {
  const payload = Buffer.from(JSON.stringify({ userId, createdAt: Date.now() })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function readSessionUser(event, data) {
  const session = parseCookies(event).session;
  if (!session) return null;
  const [payload, signature] = session.split(".");
  if (!payload || !signature || sign(payload) !== signature) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return data.users.find((user) => user.id === parsed.userId) || null;
  } catch {
    return null;
  }
}

async function store() {
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name: STORE_NAME, consistency: "strong" });
}

async function readData() {
  const blobs = await store();
  return (await blobs.get(DATA_KEY, { type: "json", consistency: "strong" })) || { users: [], records: [], cheers: [] };
}

async function writeData(data) {
  const blobs = await store();
  await blobs.setJSON(DATA_KEY, data);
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

function buildLeaderboard(data, period) {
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

function apiPath(event) {
  const path = event.path || "/";
  return path
    .replace(/^\/api/, "")
    .replace(/^\/\.netlify\/functions\/api/, "") || "/";
}

function requestBody(event) {
  if (!event.body) return {};
  const text = event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body;
  return JSON.parse(text || "{}");
}

exports.handler = async (event) => {
  try {
    const data = await readData();
    const method = event.httpMethod;
    const path = apiPath(event);
    const query = event.queryStringParameters || {};

    if (method === "POST" && path === "/register") {
      const body = requestBody(event);
      const username = String(body.username || "").trim();
      const displayName = String(body.displayName || username).trim();
      const password = String(body.password || "");
      if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) return response(400, { error: "用户名需为 3-24 位字母、数字或下划线" });
      if (displayName.length < 1 || displayName.length > 20) return response(400, { error: "昵称需为 1-20 个字符" });
      if (password.length < 6 || password.length > 72) return response(400, { error: "密码需为 6-72 位" });
      if (body.inviteCode !== INVITE_CODE) return response(400, { error: "邀请码无效" });
      if (data.users.some((user) => user.username.toLowerCase() === username.toLowerCase())) return response(409, { error: "用户名已存在" });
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
      await writeData(data);
      const cookie = `session=${createSessionCookie(user.id)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`;
      return response(201, { user: publicUser(user) }, { "Set-Cookie": cookie });
    }

    if (method === "POST" && path === "/login") {
      const body = requestBody(event);
      const user = data.users.find((item) => item.username.toLowerCase() === String(body.username || "").trim().toLowerCase());
      if (!user || !verifyPassword(String(body.password || ""), user)) return response(401, { error: "用户名或密码错误" });
      const cookie = `session=${createSessionCookie(user.id)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000`;
      return response(200, { user: publicUser(user) }, { "Set-Cookie": cookie });
    }

    if (method === "POST" && path === "/logout") {
      return response(200, { ok: true }, { "Set-Cookie": "session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0" });
    }

    if (method === "GET" && path === "/me") {
      const user = readSessionUser(event, data);
      return user ? response(200, { user: publicUser(user), inviteCode: INVITE_CODE }) : response(401, { error: "未登录" });
    }

    const user = readSessionUser(event, data);
    if (!user) return response(401, { error: "请先登录" });

    if (method === "GET" && path === "/records") {
      return response(200, { records: data.records.filter((record) => record.userId === user.id) });
    }

    if (method === "POST" && path === "/records") {
      const body = requestBody(event);
      const minutes = Number(body.minutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) return response(400, { error: "学习时长需为 1-720 分钟" });
      if (!String(body.subject || "").trim()) return response(400, { error: "请选择学习科目" });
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
      await writeData(data);
      return response(201, { record });
    }

    if (method === "GET" && path === "/leaderboard") {
      const period = ["today", "week", "month"].includes(query.period) ? query.period : "week";
      return response(200, { leaderboard: buildLeaderboard(data, period) });
    }

    if (method === "GET" && path === "/cheers") {
      const cheers = data.cheers.slice(-50).map((cheer) => {
        const from = data.users.find((item) => item.id === cheer.fromUserId);
        const to = data.users.find((item) => item.id === cheer.toUserId);
        return { id: cheer.id, from: from?.displayName || "好友", to: to?.displayName || "好友", message: cheer.message, createdAt: cheer.createdAt };
      });
      return response(200, { cheers });
    }

    if (method === "POST" && path === "/cheers") {
      const body = requestBody(event);
      const toUser = data.users.find((item) => item.id === body.toUserId);
      const message = String(body.message || "").trim();
      if (!toUser) return response(400, { error: "好友不存在" });
      if (!message || message.length > 40) return response(400, { error: "留言需为 1-40 个字符" });
      data.cheers.push({ id: crypto.randomUUID(), fromUserId: user.id, toUserId: toUser.id, message, createdAt: new Date().toISOString() });
      await writeData(data);
      return response(201, { ok: true });
    }

    return response(404, { error: "接口不存在" });
  } catch (error) {
    return response(500, { error: error.message || "服务器错误" });
  }
};
