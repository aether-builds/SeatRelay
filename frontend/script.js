// SeatRelay frontend logic
// Backend first, demo data fallback if backend is off
const API = "https://seatrelay.onrender.com";
const SITE = "https://seatrelay-rho.vercel.app";
const $ = id => document.getElementById(id);

let role = "student";
let authMode = "signup";
let userEmail = "";
let authDemo = false;
const GOOGLE_CLIENT_ID = ""; // Add Google OAuth client ID here for production Google sign-in
let payOrder = null;
let billingStart = null;
let userName = "";
let desks = [];
let selected = null;
let myDesk = null;
let backendOn = false;
let waitlist = [];
let wallet = 0;
let settings = { mode: "free", price_per_hour: 20, deposit: 20 };

// Demo pilot libraries near DDU Gorakhpur University
let libraries = [
  {
    id: "ddu-central",
    name: "DDU Central Library",
    type: "Government / campus library",
    area: "DDU Gorakhpur University campus",
    seats: 120,
    pilotDesks: 12,
    timing: "8 AM - 8 PM",
    mode: "free",
    price: 0,
    deposit: 20,
    detail: "Free booking with student ID check-in. Optional refundable Rs 20 anti-hogging deposit.",
    lat: 26.744,
    lng: 83.384
  },
  {
    id: "ddu-gate-reading-room",
    name: "DDU Gate Reading Room",
    type: "Private reading room",
    area: "Near DDU main gate, Gorakhpur",
    seats: 50,
    pilotDesks: 12,
    timing: "6 AM - 11 PM",
    mode: "paid",
    price: 20,
    deposit: 20,
    detail: "Paid seat-hours for students. Owner plan pitch: Rs 149 per desk per month.",
    lat: 26.7405,
    lng: 83.3795
  },
  {
    id: "university-road-study-point",
    name: "University Road Study Point",
    type: "Private reading room",
    area: "University Road, near coaching area",
    seats: 40,
    pilotDesks: 12,
    timing: "7 AM - 10 PM",
    mode: "paid",
    price: 20,
    deposit: 20,
    detail: "Quiet paid desks with live floor map, break timer and seat relay.",
    lat: 26.738,
    lng: 83.374
  },
  {
    id: "civil-lines-reading-room",
    name: "Civil Lines Reading Room",
    type: "Private reading room",
    area: "Civil Lines, Gorakhpur",
    seats: 60,
    pilotDesks: 12,
    timing: "6 AM - 10 PM",
    mode: "paid",
    price: 20,
    deposit: 20,
    detail: "Monthly members and hourly students on one live seat map.",
    lat: 26.758,
    lng: 83.37
  }
];
let selectedLibrary = libraries.find(l => l.id === localStorage.getItem("seatrelay_library")) || libraries[0];
let pendingDesk = null;
let scanStream = null;
let userLocation = null; // kept in memory only, never stored
let scanTimer = null;
let scanning = false;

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
  // Connection state stays internal; no status badge is shown to users.
  renderProfile();
}

function pickRole(next) {
  role = next;
  $("roleStudent").classList.toggle("active", role === "student");
  $("roleOwner").classList.toggle("active", role === "owner");
  $("roleAdmin").classList.toggle("active", role === "admin");
  const help = {
    student: "Student access: seats, scan, relay, waitlist and wallet. Owner tools stay hidden.",
    owner: "Owner access: owner dashboard, pricing, desk management and QR stickers.",
    admin: "Admin access: everything, plus libraries and registered users. Demo admin for hackathon; production admin should be invite-only."
  };
  $("roleHelp").textContent = help[role];
}
function pickAuthMode(next) {
  authMode = next;
  $("authSignup").classList.toggle("active", authMode === "signup");
  $("authLogin").classList.toggle("active", authMode === "login");
  $("authSubmit").textContent = authMode === "signup" ? "Create account and continue" : "Login to SeatRelay";
}
function googleSignIn() {
  if (!GOOGLE_CLIENT_ID) {
    $("googleNote").classList.remove("hidden");
    showError("loginError", "Google sign-in needs a Google OAuth client ID. It is not faked here. Use email login for this demo.");
    return;
  }
  toast("Google client ID is set. Connect Google Identity Services callback in production.");
}
function canSeePage(page) {
  if (page === "owner" || page === "stickers") return role === "owner" || role === "admin";
  if (page === "admin") return role === "admin";
  return true;
}
function applyRoleAccess() {
  document.querySelectorAll("[data-roles]").forEach(el => {
    const allowed = el.dataset.roles.split(" ").includes(role);
    el.classList.toggle("hidden", !allowed);
  });
  $("sideUserRole").textContent = role[0].toUpperCase() + role.slice(1) + " account";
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

// Profile helpers
function relayCredits() { return Number(localStorage.getItem("seatrelay_relay_credits") || 0); }
function updateUserUI() {
  $("sideUserName").textContent = userName || "Your name";
  // Avatar circles show the SeatRelay logo image from index.html.
  const hour = new Date().getHours();
  const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  $("greeting").textContent = userName ? part + ", " + userName.split(" ")[0] : part;
  if (userName) { $("claimName").value = userName; $("waitName").value = userName; }
  renderProfile();
}
function renderProfile() {
  if (!$("profileName")) return;
  const desk = desks.find(d => d.id === myDesk);
  // Profile avatar shows the SeatRelay logo image from index.html.
  $("profileName").textContent = userName || "Your name";
  $("profileEmail").textContent = userEmail || "No email saved";
  $("profileRole").textContent = role[0].toUpperCase() + role.slice(1) + " account";
  $("profileLibrary").textContent = selectedLibrary.name;
  $("profileWallet").textContent = "Rs " + wallet;
  $("profileSession").textContent = desk ? desk.name + " - " + statusLabel(desk.status) : "No seat booked";
  $("profileCredits").textContent = relayCredits();
  $("profileStatus").textContent = authDemo ? "Demo account" : "Active account";
  $("profileSince").textContent = localStorage.getItem("seatrelay_member_since") || "This device";
  if (document.activeElement !== $("profileNameInput")) $("profileNameInput").value = userName || "";
  if (document.activeElement !== $("profileEmailInput")) $("profileEmailInput").value = userEmail || "";
}
function submitProfile(event) {
  event.preventDefault();
  const name = $("profileNameInput").value.trim();
  const email = $("profileEmailInput").value.trim().toLowerCase();
  hideError("profileError");
  $("profileSaved").classList.add("hidden");
  if (!validName(name)) { showError("profileError", "Please enter your full name (at least 3 letters)."); $("profileNameInput").focus(); return false; }
  if (!validEmail(email)) { showError("profileError", "Please enter a valid email, like you@example.com."); $("profileEmailInput").focus(); return false; }
  userName = name;
  userEmail = email;
  localStorage.setItem("seatrelay_profile_name", userName);
  localStorage.setItem("seatrelay_profile_email", userEmail);
  updateUserUI();
  renderSession();
  $("profileSaved").classList.remove("hidden");
  toast("Profile saved");
  return false;
}

async function submitLogin(event) {
  event.preventDefault();
  const name = $("loginName").value.trim();
  const email = $("loginEmail").value.trim().toLowerCase();
  const password = $("loginPassword").value;
  hideError("loginError");
  if (!validName(name)) { showError("loginError", "Please enter your full name (at least 3 letters)."); $("loginName").focus(); return false; }
  if (!validEmail(email)) { showError("loginError", "Please enter a valid email, like you@example.com."); $("loginEmail").focus(); return false; }
  if (password.length < 6) { showError("loginError", "Password must be at least 6 characters."); $("loginPassword").focus(); return false; }
  const btn = $("authSubmit");
  btn.disabled = true;
  btn.textContent = authMode === "signup" ? "Creating account..." : "Logging in...";
  const data = await api(authMode === "signup" ? "/api/signup" : "/api/login", "POST", { name: name, email: email, password: password, role: role });
  btn.disabled = false;
  pickAuthMode(authMode);
  if (data && !data.ok) { showError("loginError", data.message || "Login failed."); return false; }
  authDemo = !data;
  userEmail = email;
  if (data && data.role) role = data.role;
  if (authDemo) toast("Demo account - you can explore SeatRelay.");
  await enterApp(data && data.name ? data.name : name);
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
  toast(backendOn ? "Seats refreshed" : "Showing demo seats");
}

async function enterApp(name) {
  userName = localStorage.getItem("seatrelay_profile_name") || name;
  if (!userEmail) userEmail = localStorage.getItem("seatrelay_profile_email") || "";
  if (!localStorage.getItem("seatrelay_member_since")) localStorage.setItem("seatrelay_member_since", new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }));
  applyRoleAccess();
  updateUserUI();
  $("loginScreen").classList.add("hidden");
  $("appScreen").classList.remove("hidden");
  await loadLibraries();
  applyLibrary(false);
  await loadDesks();
  if (canSeePage("owner")) await loadOwner();
  await loadWallet();
  if (pendingDesk) {
    const deskId = pendingDesk;
    pendingDesk = null;
    await checkInDesk(deskId, "QR sticker");
    return;
  }
  showPage(role === "admin" ? "admin" : role === "owner" ? "owner" : "dashboard");
}

function logout() {
  $("appScreen").classList.add("hidden");
  $("loginScreen").classList.remove("hidden");
  $("loginPassword").value = "";
  hideError("loginError");
  toast("Signed out");
}

function showPage(page) {
  if (!canSeePage(page)) { toast("This section is not available for " + role + " access."); page = "dashboard"; }
  document.querySelectorAll(".page").forEach(p => p.classList.add("hidden"));
  $("page-" + page).classList.remove("hidden");
  document.querySelectorAll("[data-page]").forEach(b => b.classList.toggle("active", b.dataset.page === page));
  $("crumb").textContent = { libraries: "Libraries", scan: "Scan desk QR", stickers: "Desk QR stickers", settings: "Profile" }[page] || page[0].toUpperCase() + page.slice(1);
  if (page !== "scan") stopScan();
  if (page === "libraries") { loadLibraries().then(renderLibraries); }
  if (page === "stickers") renderStickers();
  if (page === "owner") loadOwner();
  if (page === "admin") loadAdmin();
  if (page === "wallet") loadWallet();
  if (page === "pass") renderPass();
  if (page === "settings") renderProfile();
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
  $("detailLibrary").textContent = selectedLibrary.name;
  $("detailPrice").textContent = libraryPriceText();
  const btn = $("bookBtn");
  btn.disabled = desk.status !== "free" || myDesk !== null;
  btn.textContent = myDesk !== null ? "You already have a seat" : desk.status === "free" ? "Book " + desk.name : "Not available";
}

function bookingPayload() {
  return { student: userName, email: userEmail, library_id: selectedLibrary.id, mode: selectedLibrary.mode, price: selectedLibrary.price, deposit: selectedLibrary.deposit };
}
function chargeForBooking() {
  // Demo billing mirrors the server: paid first hour now, free deposit held if balance allows.
  if (selectedLibrary.mode === "paid") {
    if (wallet < selectedLibrary.price) return false;
    wallet -= selectedLibrary.price;
  } else if (wallet >= selectedLibrary.deposit) {
    wallet -= selectedLibrary.deposit;
  }
  $("walletBalance").textContent = "Rs " + wallet; renderProfile();
  billingStart = Date.now();
  return true;
}
function billingSummaryText(data) {
  if (data && data.billing) {
    const b = data.billing;
    return "Billing: Rs " + b.charged + " charged, Rs " + b.deposit_refunded + " deposit returned, " + b.hours + " hour(s).";
  }
  if (selectedLibrary.mode === "free") {
    wallet += selectedLibrary.deposit;
    $("walletBalance").textContent = "Rs " + wallet; renderProfile();
    return "Billing: free booking, deposit returned in demo wallet.";
  }
  return "Billing: first hour already charged. Demo session ended.";
}
async function bookSelected() {
  if (!selected) return;
  const data = await api("/api/desks/" + selected + "/book", "POST", bookingPayload());
  if (data && !data.ok) { toast(data.message); return; }
  if (!data) {
    if (!chargeForBooking()) { toast("Wallet balance is low. Add money from Wallet first."); showPage("wallet"); return; }
    const desk = desks.find(d => d.id === selected);
    desk.status = "occupied"; desk.student = userName;
  } else {
    billingStart = Date.now();
    await loadWallet();
  }
  myDesk = selected;
  toast("Checked in at " + deskName(selected) + ", " + selectedLibrary.name + ".");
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

// keep profile session text in sync
const oldRenderSession = renderSession;
renderSession = function() { oldRenderSession(); renderProfile(); };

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
  const data = await api("/api/desks/" + myDesk + "/release", "POST", bookingPayload());
  if (!data) { const d = desks.find(x => x.id === myDesk); d.status = "free"; d.student = null; }
  myDesk = null;
  billingStart = null;
  toast("Seat released. " + billingSummaryText(data));
  if (backendOn) { await loadDesks(); await loadWallet(); } else renderAll();
}

// Relay hand-off
let lastToken = "";
async function createRelay() {
  if (!myDesk) { toast("Book a seat first, then relay it"); return; }
  const data = await api("/api/desks/" + myDesk + "/relay", "POST", bookingPayload());
  if (data && !data.ok) { toast(data.message); return; }
  lastToken = data ? data.token : "relay-" + myDesk + "-demo";
  if (!data) desks.find(d => d.id === myDesk).status = "relay";
  $("relayBox").classList.remove("hidden");
  $("relayToken").textContent = lastToken;
  $("relayLink").textContent = "seatrelay.app/relay/" + lastToken;
  $("claimToken").value = lastToken;
  drawQr($("relayQr"), lastToken);
  toast("Relay pass ready. " + billingSummaryText(data));
  if (backendOn) loadWallet();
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
  const payload = bookingPayload(); payload.student = name; const data = await api("/api/relay/" + token + "/claim", "POST", payload);
  if (data && !data.ok) { toast(data.message); return; }
  if (data && data.desk) {
    myDesk = data.desk.id;
  } else {
    const desk = desks.find(d => d.status === "relay") || desks[0];
    desk.status = "occupied"; desk.student = name; myDesk = desk.id;
  }
  userName = name;
  updateUserUI();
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

// Wallet checkout, test payment only. Balance changes after confirmation.
function pickAmount(amount) {
  $("payAmount").value = amount;
  document.querySelectorAll(".amount-btn").forEach(b => b.classList.toggle("active", b.textContent.includes(amount)));
}
async function loadWallet() {
  const key = encodeURIComponent(userEmail || userName || "guest");
  const data = await api("/api/wallet/" + key);
  if (data && typeof data.balance === "number") wallet = data.balance;
  $("walletBalance").textContent = "Rs " + wallet; renderProfile();
  $("walletMode").textContent = selectedLibrary.name + ": " + libraryPriceText() + ".";
  const hist = await api("/api/wallet/" + key + "/transactions");
  renderWalletHistory(hist && hist.transactions ? hist.transactions : []);
}
function renderWalletHistory(items) {
  const box = $("walletHistory");
  if (!box) return;
  if (!items.length) { box.innerHTML = "<div><span>No transactions yet</span></div>"; return; }
  box.innerHTML = "";
  items.slice(0, 8).forEach(item => {
    const row = document.createElement("div");
    row.innerHTML = "<span>" + item.note + "</span><b>" + (item.amount >= 0 ? "+" : "") + "Rs " + item.amount + "</b>";
    box.appendChild(row);
  });
}
async function startCheckout() {
  const amount = Number($("payAmount").value);
  if (!amount || amount < 10 || amount > 2000) { toast("Enter amount between Rs 10 and Rs 2000"); return; }
  const key = encodeURIComponent(userEmail || userName || "guest");
  const data = await api("/api/wallet/" + key + "/order", "POST", { student: userName, email: userEmail, amount: amount });
  payOrder = data && data.order_id ? data : { order_id: "demo-order-" + Date.now(), confirm_token: "demo-token", amount: amount, upi_text: "upi://pay?pa=seatrelay.test@upi&pn=SeatRelay&am=" + amount + "&cu=INR&tn=SeatRelay test wallet" };
  $("checkoutBox").classList.remove("hidden");
  $("checkoutText").textContent = data ? "Test UPI checkout. Pay to confirm this order." : "Test checkout. Balance will change only after Pay succeeds.";
  $("payOrderText").textContent = "Order " + payOrder.order_id + " - Rs " + amount;
  $("payStatus").textContent = "Waiting for payment. Balance has not changed yet.";
  $("payNowBtn").disabled = false;
  $("payFailBtn").disabled = false;
  drawQr($("payQr"), payOrder.upi_text || ("SeatRelay test payment Rs " + amount));
  toast("Checkout ready. Complete payment to add money.");
}
async function confirmPayment() {
  if (!payOrder) { toast("Start checkout first"); return; }
  $("payNowBtn").disabled = true;
  $("payFailBtn").disabled = true;
  $("payStatus").textContent = "Processing test payment...";
  await new Promise(resolve => setTimeout(resolve, 900));
  const key = encodeURIComponent(userEmail || userName || "guest");
  const data = await api("/api/wallet/" + key + "/confirm", "POST", { student: userName, email: userEmail, order_id: payOrder.order_id, confirm_token: payOrder.confirm_token });
  if (data && !data.ok) {
    $("payStatus").textContent = data.message || "Payment could not be confirmed.";
    $("payNowBtn").disabled = false;
    $("payFailBtn").disabled = false;
    return;
  }
  wallet = data && typeof data.balance === "number" ? data.balance : wallet + Number(payOrder.amount);
  $("walletBalance").textContent = "Rs " + wallet; renderProfile();
  $("payStatus").textContent = "Payment successful. Rs " + payOrder.amount + " added to wallet.";
  toast("Payment successful. Wallet updated.");
  payOrder = null;
  if (backendOn) loadWallet();
}
async function failPayment() {
  if (!payOrder) { toast("Start checkout first"); return; }
  const key = encodeURIComponent(userEmail || userName || "guest");
  await api("/api/wallet/" + key + "/fail", "POST", { student: userName, email: userEmail, order_id: payOrder.order_id, confirm_token: payOrder.confirm_token });
  $("payStatus").textContent = "Payment failed. Balance did not change. You can try again.";
  $("payNowBtn").disabled = false;
  $("payFailBtn").disabled = false;
  toast("Payment failed. No money added.");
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
  $("ownerSettingsText").textContent = selectedLibrary.name + " - " + (settings.mode === "paid" ? "Paid" : "Free") + " mode, Rs " + settings.price_per_hour + " per hour, Rs " + settings.deposit + " deposit.";
  $("priceInput").value = settings.price_per_hour;
  $("depositInput").value = settings.deposit;
  renderOwnerTable();
}

function renderOwnerTable() {
  const box = $("ownerTable");
  if (!box) return;
  box.innerHTML = "";
  desks.forEach(d => {
    const row = document.createElement("div");
    row.innerHTML = "<span>" + d.name + "</span><b>" + statusLabel(d.status) + (d.student ? " - " + d.student : "") + "</b>";
    if (canSeePage("owner") && d.status !== "free") {
      const btn = document.createElement("button");
      btn.className = "btn outline small-btn";
      btn.textContent = "Force release";
      btn.onclick = () => forceRelease(d.id);
      row.appendChild(btn);
    }
    box.appendChild(row);
  });
}

async function setMode(mode) {
  const data = await api("/api/owner/settings/mode/" + mode, "POST");
  if (data && data.settings) settings = data.settings; else settings.mode = mode;
  selectedLibrary.mode = mode;
  applyLibrary(false);
  toast(mode === "paid" ? "Paid mode on" : "Free mode on");
  loadOwner(); loadWallet();
}

async function savePricing() {
  const price = Number($("priceInput").value);
  const deposit = Number($("depositInput").value);
  if (price < 0 || deposit < 0) { toast("Price and deposit cannot be negative"); return; }
  const data = await api("/api/owner/settings", "POST", { mode: selectedLibrary.mode, price_per_hour: price, deposit: deposit, library_id: selectedLibrary.id });
  if (data && data.settings) settings = data.settings;
  selectedLibrary.price = price;
  selectedLibrary.deposit = deposit;
  applyLibrary(false);
  toast("Pricing saved for " + selectedLibrary.name);
  loadOwner();
}
async function forceRelease(id) {
  if (!canSeePage("owner")) { toast("Only owner or admin can force-release a desk."); return; }
  await api("/api/desks/" + id + "/release", "POST", bookingPayload());
  const desk = desks.find(d => d.id === id);
  if (!backendOn && desk) { desk.status = "free"; desk.student = null; }
  if (myDesk === id) myDesk = null;
  toast("Desk " + id + " released by owner.");
  if (backendOn) await loadDesks(); else renderAll();
  loadOwner();
}
async function loadAdmin() {
  if (role !== "admin") return;
  const libBox = $("adminLibraries");
  libBox.innerHTML = "";
  const libData = await api("/api/admin/libraries");
  let adminLibs = libData && libData.libraries ? libData.libraries : libraries.map(l => Object.assign({}, l, { status: "approved" }));
  const localPending = JSON.parse(localStorage.getItem("seatrelay_pending_libraries") || "[]");
  if (!libData) adminLibs = adminLibs.concat(localPending);
  if (!adminLibs.length) libBox.innerHTML = "<div><span>No libraries yet.</span></div>";
  adminLibs.forEach(lib => {
    const row = document.createElement("div");
    row.innerHTML = "<span>" + lib.name + "<br><small>" + lib.type + " - " + lib.area + " - " + lib.status + (lib.owner_email ? " - " + lib.owner_email : "") + "</small></span><b>" + (lib.mode === "paid" ? "Rs " + lib.price + "/hr" : "Free") + "</b>";
    if (lib.status === "pending") {
      const okBtn = document.createElement("button"); okBtn.className = "btn small-btn"; okBtn.textContent = "Approve"; okBtn.onclick = () => approveLibrary(lib.id, true);
      const noBtn = document.createElement("button"); noBtn.className = "btn outline small-btn"; noBtn.textContent = "Reject"; noBtn.onclick = () => approveLibrary(lib.id, false);
      row.appendChild(okBtn); row.appendChild(noBtn);
    }
    libBox.appendChild(row);
  });
  const data = await api("/api/admin/users");
  const box = $("adminUsers");
  if (!data || !data.users || !data.users.length) {
    box.innerHTML = "<div><span>No registered users yet.</span></div>";
    return;
  }
  box.innerHTML = "";
  data.users.forEach(user => {
    const row = document.createElement("div");
    row.innerHTML = "<span>" + user.name + "<br><small>" + user.email + "</small></span><b>" + user.role + "</b>";
    box.appendChild(row);
  });
}

async function approveLibrary(id, approve) {
  const data = await api("/api/admin/libraries/" + id + (approve ? "/approve" : "/reject"), "POST");
  if (!data) {
    // Demo fallback: move local pending library to local approved/rejected.
    let pending = JSON.parse(localStorage.getItem("seatrelay_pending_libraries") || "[]");
    const lib = pending.find(l => l.id === id);
    pending = pending.filter(l => l.id !== id);
    localStorage.setItem("seatrelay_pending_libraries", JSON.stringify(pending));
    if (approve && lib) {
      const approved = JSON.parse(localStorage.getItem("seatrelay_approved_libraries") || "[]");
      lib.status = "approved"; approved.push(lib);
      localStorage.setItem("seatrelay_approved_libraries", JSON.stringify(approved));
    }
    toast(approve ? "Demo approval saved on this device" : "Demo rejection saved on this device");
  } else {
    toast(data.message || (approve ? "Library approved" : "Library rejected"));
  }
  await loadLibraries();
  loadAdmin();
}

async function loadLibraries() {
  const data = await api("/api/libraries");
  if (data && data.libraries && data.libraries.length) {
    libraries = data.libraries;
  } else {
    const localApproved = JSON.parse(localStorage.getItem("seatrelay_approved_libraries") || "[]");
    const ids = new Set(libraries.map(l => l.id));
    localApproved.forEach(l => { if (!ids.has(l.id)) libraries.push(l); });
  }
  const found = libraries.find(l => l.id === selectedLibrary.id);
  if (found) selectedLibrary = found;
  renderOwnerLibraries();
}

function renderOwnerLibraries() {
  const sel = $("ownerLibrarySelect");
  if (!sel) return;
  sel.innerHTML = "";
  libraries.forEach(lib => {
    const opt = document.createElement("option");
    opt.value = lib.id; opt.textContent = lib.name + " - " + (lib.mode === "paid" ? "Rs " + lib.price + "/hr" : "Free");
    if (lib.id === selectedLibrary.id) opt.selected = true;
    sel.appendChild(opt);
  });
  const txt = $("ownerLibraryText");
  if (txt) txt.textContent = "Managing: " + selectedLibrary.name + " (" + selectedLibrary.area + "). Approved libraries only.";
}
function selectOwnerLibrary(id) {
  const lib = libraries.find(l => l.id === id);
  if (!lib) return;
  selectedLibrary = lib;
  applyLibrary(true);
  loadOwner();
}

// Forgot password flow
function openForgot() { $("forgotModal").classList.remove("hidden"); $("forgotEmail").value = $("loginEmail").value || ""; }
function closeForgot(event) { if (event && event.target !== event.currentTarget) return; $("forgotModal").classList.add("hidden"); }
async function submitForgot(event) {
  event.preventDefault();
  const email = $("forgotEmail").value.trim().toLowerCase();
  hideError("forgotError"); $("forgotInfo").classList.add("hidden");
  if (!validEmail(email)) { showError("forgotError", "Please enter a valid email."); return false; }
  const data = await api("/api/forgot-password", "POST", { email: email });
  if (!data) { showError("forgotError", "Server is not reachable right now. Try again in a minute."); return false; }
  if (!data.ok) { showError("forgotError", data.message || "Could not send reset code."); return false; }
  $("resetForm").classList.remove("hidden");
  const info = $("forgotInfo");
  info.textContent = data.test_mode ? "Test mode code: " + data.demo_code + " (email service is not configured in this demo)" : "Reset code sent to your email. It is valid for 10 minutes.";
  info.classList.remove("hidden");
  return false;
}
async function submitReset(event) {
  event.preventDefault();
  const email = $("forgotEmail").value.trim().toLowerCase();
  const code = $("resetCode").value.trim();
  const pass = $("resetPassword").value;
  hideError("resetError");
  if (!/^\d{6}$/.test(code)) { showError("resetError", "Enter the 6-digit code."); return false; }
  if (pass.length < 6) { showError("resetError", "New password must be at least 6 characters."); return false; }
  const data = await api("/api/reset-password", "POST", { email: email, code: code, new_password: pass });
  if (!data) { showError("resetError", "Server is not reachable right now."); return false; }
  if (!data.ok) { showError("resetError", data.message || "Password reset failed."); return false; }
  toast("Password changed. Login with your new password.");
  closeForgot();
  pickAuthMode("login");
  $("loginEmail").value = email;
  return false;
}

// Library owner registration
let regLat = 26.744, regLng = 83.384;
function openRegisterLibrary() { $("registerModal").classList.remove("hidden"); }
function closeRegisterLibrary(event) { if (event && event.target !== event.currentTarget) return; $("registerModal").classList.add("hidden"); }
function toggleRegFee() { $("regFeeWrap").classList.toggle("hidden", $("regMode").value === "free"); }
function captureLibraryLocation() {
  if (!navigator.geolocation) { $("regLocation").textContent = "Location is not available. Approximate Gorakhpur location will be used."; return; }
  navigator.geolocation.getCurrentPosition(
    pos => { regLat = pos.coords.latitude; regLng = pos.coords.longitude; $("regLocation").textContent = "Library location captured for nearest-library distance."; },
    () => { $("regLocation").textContent = "Location permission denied. Approximate Gorakhpur location will be used."; },
    { timeout: 10000 }
  );
}
async function submitRegisterLibrary(event) {
  event.preventDefault();
  hideError("regError"); $("regSuccess").classList.add("hidden");
  const body = {
    owner_name: $("regOwnerName").value.trim(), email: $("regEmail").value.trim().toLowerCase(),
    password: $("regPassword").value, library_name: $("regLibraryName").value.trim(),
    area: $("regArea").value.trim(), seats: Number($("regSeats").value),
    mode: $("regMode").value, price: Number($("regPrice").value || 0),
    timing: $("regTiming").value.trim() || "8 AM - 8 PM", lat: regLat, lng: regLng
  };
  if (!validName(body.owner_name)) { showError("regError", "Enter owner full name."); return false; }
  if (!validEmail(body.email)) { showError("regError", "Enter a valid owner email."); return false; }
  if (body.password.length < 6) { showError("regError", "Password must be at least 6 characters."); return false; }
  if (body.library_name.length < 3) { showError("regError", "Enter library name."); return false; }
  if (body.area.length < 3) { showError("regError", "Enter area / address."); return false; }
  if (!body.seats || body.seats < 1) { showError("regError", "Enter total seats."); return false; }
  if (body.mode === "paid" && (!body.price || body.price < 1)) { showError("regError", "Enter fee per hour."); return false; }
  const data = await api("/api/libraries/register", "POST", body);
  const okBox = $("regSuccess");
  if (data && !data.ok) { showError("regError", data.message || "Registration failed."); return false; }
  if (!data) {
    const pending = JSON.parse(localStorage.getItem("seatrelay_pending_libraries") || "[]");
    pending.push({ id: "local-" + Date.now(), name: body.library_name, type: body.mode === "paid" ? "Private reading room" : "Free library", area: body.area, seats: body.seats, pilotDesks: Math.min(12, body.seats), timing: body.timing, mode: body.mode, price: body.mode === "paid" ? body.price : 0, deposit: 20, detail: "Registered by owner. Demo pending approval on this device.", lat: body.lat, lng: body.lng, owner_email: body.email, status: "pending" });
    localStorage.setItem("seatrelay_pending_libraries", JSON.stringify(pending));
    okBox.textContent = "Demo mode: library saved on this device as pending approval. Admin can approve it from Admin panel on this device.";
  } else {
    okBox.textContent = "Library submitted for approval. After admin approval it will appear to students by location, and you can login as owner to manage it.";
  }
  okBox.classList.remove("hidden");
  toast("Library submitted for approval");
  return false;
}

// QR pass, real scannable code when the QR library loads
function drawQr(box, text, size) {
  box.innerHTML = "";
  if (window.QRCode) {
    new QRCode(box, { text: text, width: size || 126, height: size || 126 });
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
  showPage("scan");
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
  else if (q.includes("price")) ans = selectedLibrary.name + ": " + libraryPriceText() + ". Billing stops on release or relay.";
  else if (q.includes("library")) ans = "You are in " + selectedLibrary.name + ", " + selectedLibrary.area + ". Open Libraries to change it.";
  else if (q.includes("scan") || q.includes("qr")) ans = "Tap Scan desk QR, allow camera, and point it at the sticker on your desk. You can also type the desk code, like D-01.";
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



// Library selection and details
function deskName(id) {
  const desk = desks.find(d => d.id === id);
  return desk ? desk.name : "Desk " + id;
}

function libraryPriceText() {
  return selectedLibrary.mode === "paid"
    ? "Rs " + selectedLibrary.price + " / hour"
    : "Free, Rs " + selectedLibrary.deposit + " refundable deposit";
}

function applyLibrary(announce) {
  settings.mode = selectedLibrary.mode;
  settings.price_per_hour = selectedLibrary.price || 20;
  settings.deposit = selectedLibrary.deposit;
  localStorage.setItem("seatrelay_library", selectedLibrary.id);
  renderProfile();
  $("dashLibraryName").textContent = selectedLibrary.name;
  $("dashLibraryDetail").textContent = selectedLibrary.type + " - " + selectedLibrary.area + ". " + libraryPriceText() + ". Open " + selectedLibrary.timing + ".";
  $("floorTitle").textContent = selectedLibrary.name + " floor map";
  $("floorSub").textContent = selectedLibrary.name + " - " + selectedLibrary.pilotDesks + " pilot desks live in this demo, " + selectedLibrary.seats + " seats in the library. Scan the desk QR sticker, or tap a free desk here.";
  $("scanLibraryText").textContent = "Point your phone camera at the QR sticker on your desk in " + selectedLibrary.name + ".";
  $("stickerLibraryText").textContent = "Print one sticker for each desk in " + selectedLibrary.name + ". Students scan it to check in.";
  $("detailLibrary").textContent = selectedLibrary.name;
  $("detailPrice").textContent = libraryPriceText();
  renderLibraries();
  renderStickers();
  loadWallet();
  if (announce) toast(selectedLibrary.name + " selected - " + libraryPriceText());
}


// Approximate distance in km between two points
function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function libraryDistance(lib) {
  if (!userLocation || lib.lat == null) return null;
  return distanceKm(userLocation.lat, userLocation.lng, lib.lat, lib.lng);
}
function useMyLocation() {
  const status = $("locationStatus");
  if (!navigator.geolocation) {
    if (status) status.textContent = "Location is not available on this device. Showing all libraries.";
    toast("Location is not available on this device");
    return;
  }
  if (status) status.textContent = "Finding your location...";
  navigator.geolocation.getCurrentPosition(
    pos => {
      userLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      if (status) status.textContent = "Nearest library first. Your location is not stored.";
      renderLibraries();
      toast("Libraries sorted by distance");
    },
    () => {
      userLocation = null;
      if (status) status.textContent = "Location permission denied. Showing all libraries - you can still choose any library.";
      renderLibraries();
      toast("Location permission denied - showing all libraries");
    },
    { timeout: 10000, maximumAge: 60000 }
  );
}

function renderLibraries() {
  const grid = $("libraryGrid");
  if (!grid) return;
  grid.innerHTML = "";
  const list = libraries.slice();
  if (userLocation) list.sort((a, b) => libraryDistance(a) - libraryDistance(b));
  list.forEach((lib, index) => {
    const dist = libraryDistance(lib);
    const card = document.createElement("article");
    card.className = "card glass-panel library-card" + (lib.id === selectedLibrary.id ? " selected" : "");
    const modeText = lib.mode === "paid" ? "Paid - Rs " + lib.price + "/hour" : "Free - Rs " + lib.deposit + " refundable deposit";
    card.innerHTML =
      "<div class='library-top'><span class='badge'>" + lib.type + "</span>" +
      (lib.id === selectedLibrary.id ? "<span class='badge live-badge'>Selected</span>" : "") +
      (userLocation && index === 0 ? "<span class='badge nearest-badge'>Nearest</span>" : "") + "</div>" +
      "<h3>" + lib.name + "</h3>" +
      "<p class='muted'>" + lib.detail + "</p>" +
      "<div class='library-facts'>" +
      "<span><b>Area</b>" + lib.area + "</span>" +
      "<span><b>Seats</b>" + lib.seats + " total, " + lib.pilotDesks + " pilot desks live</span>" +
      "<span><b>Timing</b>" + lib.timing + "</span>" +
      "<span><b>Mode</b>" + modeText + "</span>" +
      (dist !== null ? "<span><b>Distance</b>" + dist.toFixed(1) + " km away</span>" : "") +
      "</div>";
    const btn = document.createElement("button");
    btn.className = "btn wide" + (lib.id === selectedLibrary.id ? " light" : "");
    btn.textContent = lib.id === selectedLibrary.id ? "Current library - view seats" : "Select this library";
    btn.onclick = () => selectLibrary(lib.id);
    card.appendChild(btn);
    grid.appendChild(card);
  });
}

function selectLibrary(id) {
  const lib = libraries.find(l => l.id === id);
  if (!lib) return;
  selectedLibrary = lib;
  applyLibrary(true);
  showPage("seats");
}

// Desk QR scanning, camera first with manual code fallback
function parseDeskCode(text) {
  if (!text) return null;
  const raw = String(text).trim();
  try {
    const url = new URL(raw);
    const fromUrl = Number(url.searchParams.get("desk"));
    if (fromUrl >= 1 && fromUrl <= 12) return fromUrl;
  } catch (e) { /* plain desk code, handled below */ }
  const match = raw.match(/(?:desk|d)[-\s]?0?(\d{1,2})/i) || raw.match(/^0?(\d{1,2})$/);
  if (!match) return null;
  const id = Number(match[1]);
  return id >= 1 && id <= 12 ? id : null;
}

async function checkInDesk(id, source) {
  if (!desks.length) await loadDesks();
  const desk = desks.find(d => d.id === id);
  if (!desk) { toast("Desk " + id + " not found in " + selectedLibrary.name); return false; }
  if (myDesk === id) { toast("You are already checked in at " + desk.name); showPage("dashboard"); return true; }
  if (myDesk !== null) { toast("You already have " + deskName(myDesk) + ". Release or relay it first."); return false; }
  if (desk.status === "relay") { toast(desk.name + " is relay available. Claim it with the relay token."); showPage("relay"); return false; }
  if (desk.status !== "free") { toast(desk.name + " is " + statusLabel(desk.status).toLowerCase() + " right now."); showPage("seats"); selectDesk(id); return false; }
  selected = id;
  const data = await api("/api/desks/" + id + "/book", "POST", bookingPayload());
  if (data && !data.ok) { toast(data.message); await loadDesks(); return false; }
  if (!data) {
    if (!chargeForBooking()) { toast("Wallet balance is low. Add money from Wallet first."); showPage("wallet"); return false; }
    desk.status = "occupied"; desk.student = userName;
  } else {
    billingStart = Date.now();
    await loadWallet();
  }
  myDesk = id;
  stopScan();
  toast("Checked in at " + desk.name + " by " + (source || "desk code") + " - " + selectedLibrary.name);
  if (backendOn) await loadDesks(); else renderAll();
  showPage("pass");
  return true;
}

function submitDeskCode(event) {
  event.preventDefault();
  const id = parseDeskCode($("deskCode").value);
  hideError("deskCodeError");
  if (!id) {
    showError("deskCodeError", "Enter a valid desk code, like D-01 or Desk 1.");
    $("deskCode").focus();
    return false;
  }
  checkInDesk(id, "desk code");
  return false;
}

async function startScan() {
  hideError("scanError");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError("scanError", "Camera is not available in this browser. Type the desk code instead.");
    return;
  }
  if (!("BarcodeDetector" in window)) {
    showError("scanError", "QR scanning is not supported in this browser. Use your phone camera app on the sticker, or type the desk code below.");
    return;
  }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  } catch (e) {
    showError("scanError", "Camera permission was denied. Allow camera access, or type the desk code below.");
    return;
  }
  const video = $("scanVideo");
  video.srcObject = scanStream;
  await video.play();
  $("scanPlaceholder").classList.add("hidden");
  $("startScanBtn").classList.add("hidden");
  $("stopScanBtn").classList.remove("hidden");
  $("scanStatus").textContent = "Camera on. Point it at the QR sticker on your desk.";
  scanning = true;
  const detector = new BarcodeDetector({ formats: ["qr_code"] });
  scanTimer = setInterval(async () => {
    if (!scanning || video.readyState < 2) return;
    try {
      const codes = await detector.detect(video);
      if (!codes.length) return;
      const id = parseDeskCode(codes[0].rawValue);
      if (!id) {
        $("scanStatus").textContent = "That QR is not a SeatRelay desk sticker. Try the desk QR again.";
        return;
      }
      stopScan();
      $("scanStatus").textContent = "Desk " + id + " found. Checking you in...";
      await checkInDesk(id, "QR scan");
    } catch (e) { /* keep scanning, one bad frame is normal */ }
  }, 350);
}

function stopScan() {
  scanning = false;
  if (scanTimer) clearInterval(scanTimer);
  scanTimer = null;
  if (scanStream) scanStream.getTracks().forEach(track => track.stop());
  scanStream = null;
  const video = $("scanVideo");
  if (video) video.srcObject = null;
  const startBtn = $("startScanBtn");
  const stopBtn = $("stopScanBtn");
  const placeholder = $("scanPlaceholder");
  if (startBtn) startBtn.classList.remove("hidden");
  if (stopBtn) stopBtn.classList.add("hidden");
  if (placeholder) placeholder.classList.remove("hidden");
}

// Printable desk QR stickers, one per desk
function renderStickers() {
  const grid = $("stickerGrid");
  if (!grid) return;
  grid.innerHTML = "";
  for (let id = 1; id <= 12; id++) {
    const url = SITE + "/?desk=" + id;
    const card = document.createElement("article");
    card.className = "sticker-card";
    card.innerHTML =
      "<div class='sticker-brand'><span class='brand-mark'><img src='logo.png' alt='SeatRelay logo'></span><span>SeatRelay<small>SCAN. SIT. RELAY.</small></span></div>" +
      "<h3>Desk " + id + "</h3>" +
      "<p class='sticker-library'>" + selectedLibrary.name + "</p>" +
      "<div class='fake-qr sticker-qr'></div>" +
      "<p class='sticker-code'>Desk code: D-" + String(id).padStart(2, "0") + "</p>" +
      "<p class='sticker-url'>" + url + "</p>" +
      "<p class='sticker-help'>Scan before sitting. Break, release or relay from your phone.</p>";
    grid.appendChild(card);
    drawQr(card.querySelector(".sticker-qr"), url, 132);
  }
}

function printStickers() {
  showPage("stickers");
  renderStickers();
  setTimeout(() => window.print(), 250);
}

// Deep link from a desk sticker, for example ?desk=1
(function readDeskLink() {
  const id = parseDeskCode(window.location.href);
  const hasDesk = new URLSearchParams(window.location.search).has("desk");
  if (hasDesk && id) {
    pendingDesk = id;
    const hint = $("deskHint");
    hint.textContent = "Desk " + id + " QR scanned. Login to check in to this desk.";
    hint.classList.remove("hidden");
  }
})();

// Start in demo state so page never looks empty
desks = demoDesks();
applyLibrary(false);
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
  if (!canSeePage("owner")) { toast("Only owner or admin can change fair mode."); return; }
  fairOn = !fairOn;
  localStorage.setItem("seatrelay_fair", fairOn ? "on" : "off");
  drawSettings();
  toast(fairOn ? "Exam-week fair mode on" : "Exam-week fair mode off");
}
drawSettings();

applyRoleAccess();


// PWA install support
let installPrompt = null;
function showInstallButtons(show) {
  ["installBtn", "installBtnProfile"].forEach(id => {
    const el = $(id);
    if (el) el.classList.toggle("hidden", !show);
  });
}
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  showInstallButtons(true);
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  showInstallButtons(false);
  toast("SeatRelay installed");
});
async function installApp() {
  if (!installPrompt) {
    toast("Use browser menu: Install app, or Share then Add to Home Screen");
    return;
  }
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  showInstallButtons(false);
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
