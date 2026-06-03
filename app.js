const subjects = [
  { id: "politics", name: "政治理论", parent: "行政职业能力测验", color: "#0071e3", soft: "#e8f2ff" },
  { id: "common", name: "常识判断", parent: "行政职业能力测验", color: "#34c759", soft: "#eaf8ee" },
  { id: "language", name: "言语理解与表达", parent: "行政职业能力测验", color: "#af52de", soft: "#f5eafa" },
  { id: "math", name: "数量关系", parent: "行政职业能力测验", color: "#ff9f0a", soft: "#fff4e2" },
  { id: "reasoning", name: "判断推理", parent: "行政职业能力测验", color: "#ff3b30", soft: "#ffebea" },
  { id: "data", name: "资料分析", parent: "行政职业能力测验", color: "#5ac8fa", soft: "#eaf8fe" },
  { id: "essay_summary", name: "归纳概括", parent: "申论题型训练", color: "#5856d6", soft: "#ededfb" },
  { id: "essay_analysis", name: "综合分析", parent: "申论题型训练", color: "#7a78e5", soft: "#f0effd" },
  { id: "essay_countermeasure", name: "提出对策", parent: "申论题型训练", color: "#4f66d8", soft: "#eceffd" },
  { id: "essay_implementation", name: "贯彻执行", parent: "申论题型训练", color: "#6c5ce7", soft: "#f0edfd" },
  { id: "essay_article", name: "申发论述", parent: "申论题型训练", color: "#4834d4", soft: "#eceafd" },
  { id: "mock_test", name: "真题/模拟测试", parent: "套题训练", color: "#00a6a6", soft: "#e5f7f7" },
  { id: "interview_structured", name: "结构化面试", parent: "面试训练", color: "#8e8e93", soft: "#f0f0f2" },
  { id: "interview_group", name: "无领导小组讨论", parent: "面试训练", color: "#636366", soft: "#ededee" }
];

const viewTitles = {
  timer: "开始一次专注",
  stats: "看见每一步积累",
  friends: "和好友一起坚持"
};

function readStoredJson(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    localStorage.removeItem(key);
    return fallback;
  }
}

let timerMode = "countdown";
let selectedMinutes = 40;
let elapsedSeconds = 0;
let remainingSeconds = selectedMinutes * 60;
let timerInterval = null;
let timerRunning = false;
let timerStartedAt = null;
let activeStatsPeriod = "week";
let studyRecords = [];
let cheerMessages = [];
let currentUser = null;
let inviteCode = "GK2027";
let activeLeaderboardPeriod = "week";

const reviewConfig = {
  week: {
    trendTitle: "每周学习趋势",
    subjectPeriod: "本周"
  },
  month: {
    trendTitle: "每月学习趋势",
    subjectPeriod: "本月"
  }
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "请求失败");
  return body;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function getSubject(id) {
  return subjects.find((subject) => subject.id === id) || subjects[0];
}

function renderSubjects() {
  const groups = [...new Set(subjects.map((subject) => subject.parent))];
  const options = groups.map((group) => `
    <optgroup label="${group}">
      ${subjects.filter((subject) => subject.parent === group).map((subject) => `<option value="${subject.id}">${subject.name}</option>`).join("")}
    </optgroup>
  `).join("");
  $("#timerSubject").innerHTML = `<option value="">请选择科目</option>${options}`;
  $("#manualSubject").innerHTML = `<option value="">请选择科目</option>${options}`;
}

function renderExamCountdown() {
  const today = startOfDay(new Date());
  const examDate = new Date(2026, 11, 5);
  const remainingDays = Math.max(0, Math.ceil((examDate - today) / 86400000));
  $("#examCountdown").innerHTML = `${remainingDays}<small>天</small>`;
}

function renderCheerMessages() {
  $("#cheerList").innerHTML = cheerMessages.length ? cheerMessages.slice().reverse().map((item) => `
    <div class="cheer-item">
      <span class="avatar">${escapeHtml(item.from.slice(0, 1))}</span>
      <p><strong>${escapeHtml(item.from)}</strong> 给 ${escapeHtml(item.to)}：${escapeHtml(item.message)}</p>
      <time>${new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(new Date(item.createdAt))}</time>
    </div>
  `).join("") : `<p class="empty-state">还没有加油留言，送出第一句鼓励吧。</p>`;
}

function formatLeaderboardMinutes(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours}h ${remainder}m` : `${remainder}m`;
}

function renderLeaderboard(items) {
  const topThree = items.slice(0, 3);
  const podiumOrder = [topThree[1], topThree[0], topThree[2]].filter(Boolean);
  const classByRank = { 1: "first", 2: "second", 3: "third" };
  $("#podium").innerHTML = podiumOrder.map((item) => {
    const rank = items.indexOf(item) + 1;
    return `
      <article class="podium-item ${classByRank[rank]}">
        <span class="avatar large">${escapeHtml(item.displayName.slice(0, 1))}</span>
        <strong>${escapeHtml(item.displayName)}</strong>
        <small>${formatLeaderboardMinutes(item.minutes)}</small>
        <div>${rank}</div>
      </article>
    `;
  }).join("");
  $("#leaderboardList").innerHTML = items.length ? items.map((item, index) => `
    <div class="leader-row ${item.id === currentUser?.id ? "current" : ""}">
      <span class="rank">${index + 1}</span>
      <span class="avatar">${escapeHtml(item.displayName.slice(0, 1))}</span>
      <span class="friend-name">
        <strong>${escapeHtml(item.displayName)}</strong>
        <small>连续打卡 ${item.streak} 天 · ${item.progress === null ? "本周暂无对比" : `本周进步 ${item.progress >= 0 ? "+" : ""}${item.progress}%`}</small>
      </span>
      <strong>${formatLeaderboardMinutes(item.minutes)}</strong>
    </div>
  `).join("") : `<p class="empty-state">暂无好友学习记录。</p>`;
  const friends = items.filter((item) => item.id !== currentUser?.id);
  $("#cheerFriend").innerHTML = friends.map((item) => `<option value="${item.id}">${escapeHtml(item.displayName)}</option>`).join("");
  $("#cheerForm").classList.toggle("hidden", friends.length === 0);
}

async function loadRecords() {
  const body = await api("/api/records");
  studyRecords = body.records;
  renderStats(activeStatsPeriod);
}

async function loadLeaderboard(period = activeLeaderboardPeriod) {
  activeLeaderboardPeriod = period;
  const body = await api(`/api/leaderboard?period=${period}`);
  renderLeaderboard(body.leaderboard);
}

async function loadCheers() {
  const body = await api("/api/cheers");
  cheerMessages = body.cheers;
  renderCheerMessages();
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

function recordsBetween(start, end) {
  return studyRecords.filter((record) => {
    const createdAt = new Date(record.createdAt);
    return createdAt >= start && createdAt < end;
  });
}

function totalMinutes(records) {
  return records.reduce((sum, record) => sum + Number(record.minutes || 0), 0);
}

function formatMinutesHtml(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  if (hours > 0) return `${hours}<span>h</span> ${remainder}<span>m</span>`;
  return `${remainder}<span>m</span>`;
}

function comparisonText(current, previous, label) {
  if (!previous) return `${label}暂无记录`;
  const percent = Math.round(((current - previous) / previous) * 100);
  return `${label} ${percent >= 0 ? "+" : ""}${percent}%`;
}

function calculateStreak() {
  const days = new Set(studyRecords.filter((record) => Number(record.minutes) >= 1).map((record) => dateKey(record.createdAt)));
  let cursor = startOfDay(new Date());
  if (!days.has(dateKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function buildSubjectDistribution(records) {
  const totals = new Map();
  records.forEach((record) => totals.set(record.subject, (totals.get(record.subject) || 0) + Number(record.minutes || 0)));
  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const total = totalMinutes(records);
  if (!total) {
    return {
      donut: "conic-gradient(rgba(0,0,0,.06) 0 100%)",
      legend: [["暂无学习记录", "#c7c7cc", "0%"]]
    };
  }
  const top = sorted.slice(0, 4);
  const otherMinutes = sorted.slice(4).reduce((sum, item) => sum + item[1], 0);
  const items = top.map(([id, minutes]) => ({ name: getSubject(id).name, color: getSubject(id).color, minutes }));
  if (otherMinutes) items.push({ name: "其他", color: "#8e8e93", minutes: otherMinutes });
  let cursor = 0;
  const segments = items.map((item) => {
    const start = cursor;
    cursor += (item.minutes / total) * 100;
    return `${item.color} ${start}% ${cursor}%`;
  });
  return {
    donut: `conic-gradient(${segments.join(", ")})`,
    legend: items.map((item) => [item.name, item.color, `${Math.round((item.minutes / total) * 100)}%`])
  };
}

function buildStats(period) {
  const now = new Date();
  const currentStart = period === "week" ? startOfWeek(now) : startOfMonth(now);
  const currentEnd = new Date(now);
  currentEnd.setDate(currentEnd.getDate() + 1);
  const previousStart = new Date(currentStart);
  const previousEnd = new Date(currentStart);
  if (period === "week") previousStart.setDate(previousStart.getDate() - 7);
  else previousStart.setMonth(previousStart.getMonth() - 1);
  const currentRecords = recordsBetween(currentStart, currentEnd);
  const previousRecords = recordsBetween(previousStart, previousEnd);
  const currentMinutes = totalMinutes(currentRecords);
  const previousMinutes = totalMinutes(previousRecords);
  const elapsedDays = Math.max(1, Math.floor((startOfDay(now) - currentStart) / 86400000) + 1);
  const checkinDays = new Set(currentRecords.map((record) => dateKey(record.createdAt))).size;
  const distribution = buildSubjectDistribution(currentRecords);
  let chartData;
  if (period === "week") {
    chartData = ["一", "二", "三", "四", "五", "六", "日"].map((label, index) => {
      const day = new Date(currentStart);
      day.setDate(day.getDate() + index);
      const minutes = totalMinutes(currentRecords.filter((record) => dateKey(record.createdAt) === dateKey(day)));
      return [label, minutes];
    });
  } else {
    chartData = [1, 2, 3, 4, 5].map((week) => {
      const minutes = totalMinutes(currentRecords.filter((record) => Math.ceil(new Date(record.createdAt).getDate() / 7) === week));
      return [`第${week}周`, minutes];
    });
  }
  const maxMinutes = Math.max(...chartData.map((item) => item[1]), 1);
  return {
    totalStudy: formatMinutesHtml(currentMinutes),
    totalStudyCompare: comparisonText(currentMinutes, previousMinutes, period === "week" ? "较上周" : "较上月"),
    completedTasks: `${currentRecords.length}<span>次</span>`,
    taskCompletion: "已完成学习记录",
    dailyAverage: formatMinutesHtml(Math.round(currentMinutes / elapsedDays)),
    dailyAverageCompare: `${period === "week" ? "本周" : "本月"}已学习 ${checkinDays} 天`,
    streak: `${calculateStreak()}<span>天</span>`,
    checkin: `${period === "week" ? "本周" : "本月"}已打卡 ${checkinDays} 天`,
    chartData: chartData.map(([label, minutes]) => [label, Math.max(minutes ? 4 : 0, Math.round((minutes / maxMinutes) * 100))]),
    subjectHours: (currentMinutes / 60).toFixed(1),
    donut: distribution.donut,
    legend: distribution.legend
  };
}

function renderStats(period = activeStatsPeriod) {
  activeStatsPeriod = period;
  const data = { ...reviewConfig[period], ...buildStats(period) };
  $("#totalStudyMetric").innerHTML = data.totalStudy;
  $("#totalStudyCompare").textContent = data.totalStudyCompare;
  $("#completedTaskMetric").innerHTML = data.completedTasks;
  $("#taskCompletionMetric").textContent = data.taskCompletion;
  $("#dailyAverageMetric").innerHTML = data.dailyAverage;
  $("#dailyAverageCompare").textContent = data.dailyAverageCompare;
  $("#streakMetric").innerHTML = data.streak;
  $("#checkinMetric").textContent = data.checkin;
  $("#trendTitle").textContent = data.trendTitle;
  $("#barChart").innerHTML = data.chartData.map(([day, height]) => `
    <div class="bar-col"><i style="height:${height}%"></i><span>${day}</span></div>
  `).join("");
  $("#subjectPeriodLabel").textContent = data.subjectPeriod;
  $("#subjectHours").textContent = data.subjectHours;
  $("#subjectDonut").style.background = data.donut;
  $("#legend").innerHTML = data.legend.map(([name, color, percent]) => `
    <div class="legend-row"><i style="background:${color}"></i><span>${name}</span><strong>${percent}</strong></div>
  `).join("");
}

function navigate(view) {
  $$(".view").forEach((section) => section.classList.remove("active"));
  $(`#${view}View`).classList.add("active");
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  $("#pageTitle").textContent = viewTitles[view];
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function formatTime(totalSeconds) {
  const seconds = Math.max(0, totalSeconds);
  const min = Math.floor(seconds / 60).toString().padStart(2, "0");
  const sec = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${min}:${sec}`;
}

function updateTimerDisplay() {
  const displayed = timerMode === "countdown" ? remainingSeconds : elapsedSeconds;
  $("#timerDisplay").textContent = formatTime(displayed);
  const progress = timerMode === "countdown"
    ? (remainingSeconds / (selectedMinutes * 60)) * 100
    : Math.min(100, (elapsedSeconds / (selectedMinutes * 60)) * 100);
  $("#timerRing").style.setProperty("--progress", `${progress}%`);
}

function updateTimerControls() {
  const hasProgress = elapsedSeconds > 0;
  const isCountdownReady = timerMode === "countdown" && !hasProgress && !timerRunning;
  $("#durationOptions").classList.toggle("hidden", !isCountdownReady);
  $("#durationHint").textContent = isCountdownReady
    ? "选择科目后，点击时长即可开始倒计时。"
    : "计时满 1 分钟后可保存为学习记录。";
  $("#startTimer").classList.toggle("hidden", isCountdownReady);
  $("#resetTimer").classList.toggle("hidden", !hasProgress && !timerRunning);
  $("#finishTimer").classList.toggle("hidden", !hasProgress && !timerRunning);
  $("#startTimer").textContent = timerRunning ? "暂停" : (hasProgress ? "继续" : "开始正向计时");
  $("#timerSubject").disabled = hasProgress || timerRunning;
}

async function saveStudyRecord(source, minutes, subject, note = "") {
  const body = await api("/api/records", {
    method: "POST",
    body: JSON.stringify({ source, minutes, subject, note })
  });
  studyRecords.push(body.record);
  renderStats(activeStatsPeriod);
  await loadLeaderboard(activeLeaderboardPeriod);
}

function todayStudyMinutes() {
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return totalMinutes(recordsBetween(today, tomorrow));
}

function startCountdown(minutes) {
  if (!$("#timerSubject").value) {
    showToast("请先选择学习科目");
    return;
  }
  clearInterval(timerInterval);
  selectedMinutes = minutes;
  elapsedSeconds = 0;
  remainingSeconds = minutes * 60;
  timerRunning = false;
  timerStartedAt = null;
  updateTimerDisplay();
  toggleTimer();
}

function toggleTimer() {
  if (!$("#timerSubject").value) {
    showToast("请先选择学习科目");
    return;
  }
  timerRunning = !timerRunning;
  $("#timerStatus").textContent = timerRunning ? "正在专注" : (elapsedSeconds > 0 ? "已暂停" : "准备专注");
  updateTimerControls();
  if (timerRunning) {
    timerStartedAt = Date.now() - elapsedSeconds * 1000;
    timerInterval = setInterval(() => {
      elapsedSeconds = Math.floor((Date.now() - timerStartedAt) / 1000);
      if (timerMode === "countdown") {
        remainingSeconds = selectedMinutes * 60 - elapsedSeconds;
        if (remainingSeconds <= 0) {
          finishTimer(true);
        }
      }
      updateTimerDisplay();
    }, 1000);
  } else {
    clearInterval(timerInterval);
    timerStartedAt = null;
  }
}

function resetTimer() {
  clearInterval(timerInterval);
  timerRunning = false;
  timerStartedAt = null;
  elapsedSeconds = 0;
  remainingSeconds = selectedMinutes * 60;
  $("#timerStatus").textContent = "准备专注";
  updateTimerDisplay();
  updateTimerControls();
}

async function finishTimer(completed = false) {
  clearInterval(timerInterval);
  timerRunning = false;
  timerStartedAt = null;
  if (elapsedSeconds < 60 && !completed) {
    showToast("学习满 1 分钟后才可保存记录");
    resetTimer();
    return;
  }
  const minutes = Math.max(1, Math.round(elapsedSeconds / 60));
  try {
    await saveStudyRecord(timerMode, minutes, $("#timerSubject").value, "");
    const todayMinutes = todayStudyMinutes();
    showToast(`${completed ? "专注完成" : "记录已保存"}：本次 ${minutes} 分钟，今日累计 ${todayMinutes} 分钟`);
    resetTimer();
  } catch (error) {
    showToast(error.message);
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => toast.classList.remove("show"), 2200);
}

function setupEvents() {
  $("#authTabs").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    $$("#authTabs button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    const registering = button.dataset.authMode === "register";
    $("#registerFields").classList.toggle("hidden", !registering);
    $("#authSubmitButton").textContent = registering ? "注册并登录" : "登录";
    $("#authHint").textContent = registering ? "使用邀请码注册后，即可加入好友学习榜。" : "登录后，学习记录会同步到好友榜。";
    $("#authHint").classList.remove("error");
  });
  $("#authForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const registering = $("#authTabs button.active").dataset.authMode === "register";
    try {
      const body = await api(registering ? "/api/register" : "/api/login", {
        method: "POST",
        body: JSON.stringify({
          username: $("#authUsername").value.trim(),
          displayName: $("#authDisplayName").value.trim(),
          inviteCode: $("#authInviteCode").value.trim(),
          password: $("#authPassword").value
        })
      });
      await enterApp(body.user);
      $("#authForm").reset();
    } catch (error) {
      $("#authHint").textContent = error.message;
      $("#authHint").classList.add("error");
    }
  });
  $("#logoutButton").addEventListener("click", async () => {
    await api("/api/logout", { method: "POST" }).catch(() => {});
    currentUser = null;
    $("#authScreen").classList.remove("hidden");
    $("#appShell").classList.add("auth-locked");
  });
  $$(".nav-item").forEach((item) => item.addEventListener("click", () => navigate(item.dataset.view)));
  $("#manualEntryButton").addEventListener("click", () => {
    $("#manualSubject").value = $("#timerSubject").value;
    $("#manualEntryDialog").showModal();
  });
  $("#closeManualEntryDialog").addEventListener("click", () => $("#manualEntryDialog").close());
  $("#inviteButton").addEventListener("click", () => $("#inviteDialog").showModal());
  $("#cheerForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const message = $("#cheerMessage").value.trim();
    if (!message) return;
    try {
      await api("/api/cheers", {
        method: "POST",
        body: JSON.stringify({ toUserId: $("#cheerFriend").value, message })
      });
      $("#cheerMessage").value = "";
      await loadCheers();
      showToast("加油留言已送出");
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#copyInvite").addEventListener("click", () => {
    navigator.clipboard?.writeText(inviteCode);
    showToast("邀请码已复制");
  });
  $("#manualEntryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const subject = $("#manualSubject").value;
    const minutes = Number($("#manualMinutes").value);
    if (!subject) {
      showToast("请选择学习科目");
      return;
    }
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) {
      showToast("请输入 1 到 720 分钟的学习时长");
      return;
    }
    try {
      await saveStudyRecord("manual", minutes, subject, $("#manualNote").value.trim());
      $("#manualEntryForm").reset();
      $("#manualEntryDialog").close();
      showToast(`补记成功：本次 ${minutes} 分钟，今日累计 ${todayStudyMinutes()} 分钟`);
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#themeToggle").addEventListener("click", () => {
    document.body.classList.toggle("dark");
    $("#themeToggle").textContent = document.body.classList.contains("dark") ? "☾" : "☼";
    localStorage.setItem("gk-study-theme", document.body.classList.contains("dark") ? "dark" : "light");
  });
  $("#timerSubject").addEventListener("change", (event) => {
    $("#timerSubjectText").textContent = event.target.value ? getSubject(event.target.value).name : "请选择学习科目";
  });
  $("#timerMode").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    if (timerRunning || elapsedSeconds > 0) {
      showToast("请先结束或重置当前计时");
      return;
    }
    $$("#timerMode button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    timerMode = button.dataset.mode;
    resetTimer();
  });
  $("#durationOptions").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || timerRunning) return;
    startCountdown(Number(button.dataset.minutes));
  });
  $("#startTimer").addEventListener("click", toggleTimer);
  $("#resetTimer").addEventListener("click", resetTimer);
  $("#finishTimer").addEventListener("click", () => finishTimer(false));
  $$(".segment-control:not(#timerMode):not(#statsPeriod) button").forEach((button) => button.addEventListener("click", () => {
    button.parentElement.querySelectorAll("button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  }));
  $$("#statsPeriod button").forEach((button) => button.addEventListener("click", () => {
    $$("#statsPeriod button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    renderStats(button.dataset.period);
  }));
  $$(".leaderboard-tabs button").forEach((button) => button.addEventListener("click", async () => {
    $$(".leaderboard-tabs button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    await loadLeaderboard(button.dataset.period).catch((error) => showToast(error.message));
  }));
}

async function enterApp(user) {
  currentUser = user;
  $("#profileName").textContent = user.displayName;
  $("#authScreen").classList.add("hidden");
  $("#appShell").classList.remove("auth-locked");
  await Promise.all([loadRecords(), loadLeaderboard(), loadCheers()]);
}

async function initialize() {
  const now = new Date();
  $("#todayLabel").textContent = new Intl.DateTimeFormat("zh-CN", {
    month: "long", day: "numeric", weekday: "long"
  }).format(now);
  if (localStorage.getItem("gk-study-theme") === "dark") {
    document.body.classList.add("dark");
    $("#themeToggle").textContent = "☾";
  }
  renderSubjects();
  renderExamCountdown();
  renderStats();
  updateTimerDisplay();
  updateTimerControls();
  setupEvents();
  try {
    const body = await api("/api/me");
    inviteCode = body.inviteCode;
    $("#inviteCodeText").textContent = inviteCode;
    await enterApp(body.user);
  } catch {
    $("#authScreen").classList.remove("hidden");
    $("#appShell").classList.add("auth-locked");
  }
}

initialize();
