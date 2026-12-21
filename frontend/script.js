// SeatRelay frontend logic
// Backend first, demo data fallback if backend is off
const API = "https://seatrelay.onrender.com";
const $ = id => document.getElementById(id);

let role = "student";
let userName = "";
let desks = [];
let selected = null;
let myDesk = null;
let backendOn = false;
let waitlist = [];
let wallet = 0;
let settings = { mode: "paid", price_per_hour: 20, deposit: 20 };

// Demo desks, used only when backend is off
function demoDesks() {
  const list = [];
  for (let i = 1; i <= 12; i++) {
    list.push({ id: i, name: "Desk " + i, status: "free", student: null });
  }
  list[1].status = "occupied"; list[1].student = "Demo student";
  list[4].status = "break"; list[4].student = "Demo student";
  list[7].status = "relay"; list[7].student = "Demo student";
  return list;
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add("hidden"), 2800);
}

// Small API helper, returns null if backend is off
async function api(path, method, body) {
  try {
    const options = { method: method || "GET", headers: { "Content-Type": "application/json" } };
    if (body) options.body = JSON.stringify(body);
    const res = await fetch(API + path, options);
    if (!res.ok) return null;
    backendOn = true;
    updateBadge();
    return await res.json();
  } catch (e) {
    backendOn = false;
    updateBadge();
    return null;
  }
}

function updateBadge() {
  $("backendBadge").textContent = backendOn ? "Backend live" : "Demo mode";
}

function pickRole(next) {
  role = next;
  $("roleStudent").classList.toggle("active", role === "student");
  $("roleOwner").classList.toggle("active", role === "owner");
}

// Form validation helpers
function showError(id, msg) {
  const box = $(id);
  box.textContent = msg;
  box.classList.remove("hidden");
}
function hideError(id) { $(id).classList.add("hidden"); }
function validName(name) { return name.trim().length >= 3; }
function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()); }

function submitLogin(event) {
  event.preventDefault();
  const name = $("loginName").value.trim();
  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  hideError("loginError");
  if (!validName(name)) { showError("loginError", "Please enter your full name (at least 3 letters)."); $("loginName").focus(); return false; }
  if (!validEmail(email)) { showError("loginError", "Please enter a valid email, like you@example.com."); $("loginEmail").focus(); return false; }
  if (password.length < 6) { showError("loginError", "Password must be at least 6 characters."); $("loginPassword").focus(); return false; }
  enterApp(name);
  return false;
}

function openAbout() { $("aboutModal").classList.remove("hidden"); }
function closeAbout(event) {
  if (event && event.target !== event.currentTarget) return;
  $("aboutModal").classList.add("hidden");
}
document.addEventListener("keydown", e => { if (e.key === "Escape") closeAbout(); });

async function refreshBackend() {
  await loadDesks();
  toast(backendOn ? "Backend live, desks refreshed" : "Backend off, showing demo desks");
}

async function enterApp(name) {
  userName = name;
  $("sideUserName").textContent = userName;
  $("sideUserRole").textContent = role === "owner" ? "Owner account" : "Student account";
  $("sideAvatar").textContent = userName[0];
  $("topAvatar").textContent = userName[0];
  const hour = new Date().getHours();
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  $("greeting").textContent = part + ", " + userName.split(" ")[0];
  $("claimName").value = userName;
  $("waitName").value = userName;
  $("loginScreen").classList.add("hidden");
  $("appScreen").classList.remove("hidden");
  await loadDesks();
  await loadOwner();
  await loadWallet();
  showPage(role === "owner" ? "owner" : "dashboard");
}

function logout() {
  $("appScreen").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
  $("loginPassword").value = "";
  hideError("loginError");
  toast("Signed out");
}

function showPage(page) {
  document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
  $("page-" + page).classList.remove("hidden");
  document.querySelectorAll("[data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  $("crumb").textContent = page[0].toUpperCase() + page.slice(1);
  if (page === "owner") loadOwner();
  if (page === "wallet") loadWallet();
  if (page === "pass") renderPass();
  window.scrollTo(0, 0);
}

function toggleTheme() {
  document.body.classList.toggle("dark");
  $("themeBtn").textContent = document.body.classList.contains("dark") ? "Light mode" : "Dark mode";
}

// Desk data
async function loadDesks() {
  const data = await api("/api/desks");
  desks = Array.isArray(data) && data.length ? data : demoDesks();
  renderAll();
}

function statusLabel(status) {
  return { free: "Free", occupied: "Occupied", break: "On Break", relay: "Relay Available" }[status] || status;
}

function seatButton(desk) {
  const b = document.createElement("button");
  b.className = "seat " + desk.status + (myDesk === desk.id ? " mine" : "");
  b.textContent = "D-" + String(desk.id).padStart(2, "0");
  b.title = desk.name + " - " + statusLabel(desk.status);
  b.setAttribute("aria-label", desk.name + " " + statusLabel(desk.status));
  b.onclick = () => selectDesk(desk.id);
  return b;
}

function renderAll() {
  const mini = $("miniSeats"); mini.innerHTML = "";
  const grid = $("seatGrid"); grid.innerHTML = "";
  desks.forEach(d => { mini.appendChild(seatButton(d)); grid.appendChild(seatButton(d)); });
  $("freeCount").textContent = desks.filter(d => d.status === "free").length;
  $("occupiedCount").textContent = desks.filter(d => d.status === "occupied").length;
  $("breakCount").textContent = desks.filter(d => d.status === "break").length;
  $("relayCount").textContent = desks.filter(d => d.status === "relay").length;
  renderSession();
  renderOwnerTable();
}

function selectDesk(id) {
  selected = id;
  const desk = desks.find(d => d.id === id);
  $("detailIcon").textContent = "D-" + String(id).padStart(2, "0");
  $("detailTitle").textContent = desk.name;
  $("detailText").textContent = desk.status === "free" ? "Free desk. Book it and scan the desk QR to check in." : "This desk is " + statusLabel(desk.status).toLowerCase() + ".";
  $("detailStatus").textContent = statusLabel(desk.status);
  $("detailStudent").textContent = desk.student || "-";
  $("detailPrice").textContent = settings.mode === "paid" ? "Rs " + settings.price_per_hour + " / hour" : "Free, Rs " + settings.deposit + " refundable deposit";
  const btn = $("bookBtn");
  btn.disabled = desk.status !== "free" || myDesk !== null;
  btn.textContent = myDesk !== null ? "You already have a seat" : desk.status === "free" ? "Book " + desk.name : "Not available";
}

async function bookSelected() {
  if (!selected) return;
  const data = await api("/api/desks/" + selected + "/book", "POST", { student: userName });
  if (data && !data.ok) { toast(data.message); return; }
  if (!data) {
    const desk = desks.find(d => d.id === selected);
    desk.status = "occupied"; desk.student = userName;
  }
  myDesk = selected;
  toast("Desk booked. Scan the desk QR to check in.");
  if (backendOn) await loadDesks(); else renderAll();
  showPage("pass");
}

function renderSession() {
  const desk = desks.find(d => d.id === myDesk);
  if (!desk) {
    $("sessionBadge").textContent = "No seat yet";
    $("sessionSeatIcon").textContent = "-";
    $("sessionSeatText").textContent = "No seat booked";
    $("sessionSeatSub").textContent = "Pick a free desk to start.";
    return;
  }
  $("sessionBadge").textContent = statusLabel(desk.status);
  $("sessionSeatIcon").textContent = "D-" + String(desk.id).padStart(2, "0");
  $("sessionSeatText").textContent = desk.name + " - " + userName;
  $("sessionSeatSub").textContent = desk.status === "break" ? "On break, seat held for 20 minutes." : "Checked in and studying.";
}

async function startBreak() {
  if (!myDesk) { toast("Book a seat first"); return; }
  const data = await api("/api/desks/" + myDesk + "/break-start", "POST");
  if (data && !data.ok) { toast(data.message); return; }
  if (!data) desks.find(d => d.id === myDesk).status = "break";
  const back = new Date(Date.now() + 20 * 60000);
  $("breakInfo").textContent = "Break started. Back by " + back.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ".";
  toast("20 minute break started");
  if (backendOn) await loadDesks(); else renderAll();
}

async function resumeSeat() {
  if (!myDesk) { toast("Book a seat first"); return; }
  const data = await api("/api/desks/" + myDesk + "/resume", "POST");
  if (data && !data.ok) { toast(data.message); return; }
  if (!data) desks.find(d => d.id === myDesk).status = "occupied";
  $("breakInfo").textContent = "";
  toast("Welcome back");
  if (backendOn) await loadDesks(); else renderAll();
}

async function releaseSeat() {
  if (!myDesk) { toast("No seat to release"); return; }
  await api("/api/desks/" + myDesk + "/release", "POST");
  if (!backendOn) { const d = desks.find(x => x.id === myDesk); d.status = "free"; d.student = null; }
  myDesk = null;
  toast("Seat released. Billing stopped.");
  if (backendOn) await loadDesks(); else renderAll();
}

// Relay hand-off
let lastToken = "";
async function createRelay() {
  if (!myDesk) { toast("Book a seat first, then relay it"); return; }
  const data = await api("/api/desks/" + myDesk + "/relay", "POST");
  if (data && !data.ok) { toast(data.message); return; }
  lastToken = data ? data.token : "relay-" + myDesk + "-demo";
  if (!data) desks.find(d => d.id === myDesk).status = "relay";
  $("relayBox").classList.remove("hidden");
  $("relayToken").textContent = lastToken;
  $("relayLink").textContent = "seatrelay.app/relay/" + lastToken;
  $("claimToken").value = lastToken;
  drawQr($("relayQr"), lastToken);
  toast("Relay pass ready for next student");
  if (backendOn) await loadDesks(); else renderAll();
}

function copyRelay() {
  if (!lastToken) { toast("Create a relay pass first"); return; }
  const text = "seatrelay.app/relay/" + lastToken;
  if (navigator.clipboard) navigator.clipboard.writeText(text);
  toast("Relay link copied");
}

function submitClaim(event) { event.preventDefault(); claimRelay(); return false; }
async function claimRelay() {
  const token = $("claimToken").value.trim();
  const name = $("claimName").value.trim();
  hideError("claimError");
  if (!token) { showError("claimError", "Enter the relay token from the QR pass."); $("claimToken").focus(); return; }
  if (!validName(name)) { showError("claimError", "Enter your full name to claim the seat."); $("claimName").focus(); return; }
  const data = await api("/api/relay/" + token + "/claim", "POST", { student: name });
  if (data && !data.ok) { toast(data.message); return; }
  if (data && data.desk) {
    myDesk = data.desk.id;
  } else {
    const desk = desks.find(d => d.status === "relay") || desks[0];
    desk.status = "occupied"; desk.student = name; myDesk = desk.id;
  }
  userName = name;
  $("sideUserName").textContent = userName;
  $("sideAvatar").textContent = userName[0];
  $("topAvatar").textContent = userName[0];
  $("waitName").value = userName;
  toast("Seat relayed to " + name);
  if (backendOn) await loadDesks(); else renderAll();
  showPage("dashboard");
}

// Waitlist
function submitWaitlist(event) { event.preventDefault(); joinWaitlist(); return false; }
async function joinWaitlist() {
  const name = $("waitName").value.trim();
  hideError("waitError");
  if (!validName(name)) { showError("waitError", "Enter your full name to join the waitlist."); $("waitName").focus(); return; }
  const data = await api("/api/waitlist", "POST", { student: name });
  if (data && !data.ok) { toast(data.message); }
  if (!waitlist.includes(name)) waitlist.push(name);
  const pos = data && data.position ? data.position : waitlist.indexOf(name) + 1;
  $("waitInfo").textContent = name + " is at position " + pos + ". We will notify when a seat frees.";
  renderWaitlist();
  toast("Added to waitlist");
}

function renderWaitlist() {
  const list = $("waitList");
  list.innerHTML = "";
  if (!waitlist.length) { list.innerHTML = "<li class='muted'>Queue is empty</li>"; return; }
  waitlist.forEach(name => { const li = document.createElement("li"); li.textContent = name; list.appendChild(li); });
}

// Wallet, test mode
async function loadWallet() {
  const data = await api("/api/wallet/" + encodeURIComponent(userName));
  if (data && typeof data.balance === "number") wallet = data.balance;
  $("walletBalance").textContent = "Rs " + wallet;
  $("walletMode").textContent = settings.mode === "paid" ? "Paid mode: Rs " + settings.price_per_hour + " per hour" : "Free mode: Rs " + settings.deposit + " refundable deposit";
}

async function topupWallet() {
  const data = await api("/api/wallet/" + encodeURIComponent(userName) + "/topup", "POST", { student: userName });
  wallet = data && typeof data.balance === "number" ? data.balance : wallet + 100;
  $("walletBalance").textContent = "Rs " + wallet;
  toast("Rs 100 test money added");
}

// Owner dashboard and settings
async function loadOwner() {
  const dash = await api("/api/owner/dashboard");
  const set = await api("/api/owner/settings");
  if (set && set.mode) settings = set;
  $("ownTotal").textContent = dash ? dash.total_desks : desks.length;
  $("ownOccupied").textContent = dash ? dash.occupied : desks.filter(d => d.status === "occupied").length;
  $("ownBreak").textContent = dash ? dash.on_break : desks.filter(d => d.status === "break").length;
  $("ownWait").textContent = dash ? dash.waitlist_count : waitlist.length;
  $("ownerSettingsText").textContent = (settings.mode === "paid" ? "Paid" : "Free") + " mode, Rs " + settings.price_per_hour + " per hour, Rs " + settings.deposit + " deposit.";
  renderOwnerTable();
}

function renderOwnerTable() {
  const box = $("ownerTable");
  if (!box) return;
  box.innerHTML = "";
  desks.forEach(d => {
    const row = document.createElement("div");
    row.innerHTML = "<span>" + d.name + "</span><b>" + statusLabel(d.status) + (d.student ? " - " + d.student : "") + "</b>";
    box.appendChild(row);
  });
}

async function setMode(mode) {
  const data = await api("/api/owner/settings/mode/" + mode, "POST");
  if (data && data.settings) settings = data.settings; else settings.mode = mode;
  toast(mode === "paid" ? "Paid mode on" : "Free mode on");
  loadOwner(); loadWallet();
}

// QR pass, real scannable code when the QR library loads
function drawQr(box, text) {
  box.innerHTML = "";
  if (window.QRCode) {
    new QRCode(box, { text: text, width: 126, height: 126 });
    return;
  }
  // Offline fallback pattern, token text stays visible below
  let seed = 0;
  for (const c of text) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  for (let i = 0; i < 81; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const cell = document.createElement("i");
    if (seed % 3 === 0) cell.className = "off";
    box.appendChild(cell);
  }
}

function renderPass() {
  const desk = desks.find(d => d.id === myDesk);
  $("passSeat").textContent = desk ? desk.name + " - " + userName : "No active booking";
  $("passText").textContent = desk ? "Show this pass, or scan the printed desk QR to check in." : "Book a seat first, your pass appears here.";
  $("passCaption").textContent = desk ? "SEATRELAY PASS - DESK " + desk.id : "SEATRELAY PASS";
  drawQr($("passQr"), desk ? "desk-" + desk.id + "-" + userName : "seatrelay");
}

function checkIn() {
  if (!myDesk) { toast("Book a seat first"); return; }
  toast("Checked in at Desk " + myDesk);
  showPage("dashboard");
}

// Focus tracker, saved in browser
let focusMins = 25, focusLeft = 25 * 60, focusTimer = null;
function setFocus(mins) {
  focusMins = mins; focusLeft = mins * 60;
  $("focusLabel").textContent = mins + " min goal";
  drawFocus();
}
function drawFocus() {
  const m = String(Math.floor(focusLeft / 60)).padStart(2, "0");
  const s = String(focusLeft % 60).padStart(2, "0");
  $("focusClock").textContent = m + ":" + s;
}
function toggleFocus() {
  if (focusTimer) {
    clearInterval(focusTimer); focusTimer = null;
    $("focusBtn").textContent = "Resume focus";
    return;
  }
  $("focusBtn").textContent = "Pause";
  focusTimer = setInterval(() => {
    focusLeft--;
    drawFocus();
    if (focusLeft <= 0) {
      clearInterval(focusTimer); focusTimer = null;
      const done = Number(localStorage.getItem("seatrelay_study_mins") || 0) + focusMins;
      localStorage.setItem("seatrelay_study_mins", done);
      $("studyStats").textContent = "Studied today: " + done + " min";
      $("focusBtn").textContent = "Start focus";
      toast("Focus session complete");
    }
  }, 1000);
}
function resetFocus() {
  clearInterval(focusTimer); focusTimer = null;
  focusLeft = focusMins * 60;
  $("focusBtn").textContent = "Start focus";
  drawFocus();
}

// Seat Assistant, answers from live data
function addChat(text, mine) {
  const div = document.createElement("div");
  div.className = "chat-msg" + (mine ? " me" : "");
  div.textContent = text;
  $("chatBox").appendChild(div);
}
function askAssistant(q) {
  addChat(q, true);
  const free = desks.filter(d => d.status === "free");
  const relay = desks.filter(d => d.status === "relay");
  let ans = "Ask me about free seats, relay seats, price or waitlist.";
  if (q.includes("free")) ans = free.length ? free.length + " seats are free: " + free.map(d => d.name).join(", ") + "." : "No free seat right now. Join the waitlist.";
  else if (q.includes("relay")) ans = relay.length ? relay.length + " relay seat available: " + relay.map(d => d.name).join(", ") + ". Claim it from Seat Relay page." : "No relay seat right now.";
  else if (q.includes("price")) ans = settings.mode === "paid" ? "Paid mode is Rs " + settings.price_per_hour + " per hour. Billing stops on release or relay." : "Free mode is Rs 0 with refundable Rs " + settings.deposit + " deposit.";
  else if (q.includes("wait")) ans = waitlist.length ? waitlist.length + " students are waiting." : "Waitlist is empty right now.";
  setTimeout(() => addChat(ans, false), 250);
}
function submitChat(event) { event.preventDefault(); sendChat(); return false; }
function sendChat() {
  const q = $("chatInput").value.trim().toLowerCase();
  if (!q) { toast("Type a question first"); return; }
  $("chatInput").value = "";
  askAssistant(q);
}

// Start in demo state so page never looks empty
desks = demoDesks();
renderAll();
renderWaitlist();
drawFocus();
$("studyStats").textContent = "Studied today: " + Number(localStorage.getItem("seatrelay_study_mins") || 0) + " min";

// Settings toggles, saved in this browser
let alertsOn = localStorage.getItem("seatrelay_alerts") !== "off";
let fairOn = localStorage.getItem("seatrelay_fair") === "on";
function drawSettings() {
  $("alertsBtn").textContent = alertsOn ? "On" : "Off";
  $("fairBtn").textContent = fairOn ? "On" : "Off";
}
function toggleAlerts() {
  alertsOn = !alertsOn;
  localStorage.setItem("seatrelay_alerts", alertsOn ? "on" : "off");
  drawSettings();
  toast(alertsOn ? "Waitlist alerts on" : "Waitlist alerts off");
}
function toggleFairMode() {
  if (role !== "owner") { toast("Only the owner can change fair mode. Login as Owner to try it."); return; }
  fairOn = !fairOn;
  localStorage.setItem("seatrelay_fair", fairOn ? "on" : "off");
  drawSettings();
  toast(fairOn ? "Exam-week fair mode on" : "Exam-week fair mode off");
}
drawSettings();
