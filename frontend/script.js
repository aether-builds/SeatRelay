const $ = (id) => document.getElementById(id);

const state = {
  loggedIn: false, demoMode: false, role: "student",
  userName: "Afeefa Zareen Khan", userEmail: "afeefa0907@gmail.com",
  darkMode: true, paidMode: true,
  libraries: [
    { id: "lib-1", name: "Central Campus Hall", location: "Main Academic Block", podRate: 20, todayEarnings: 1840, monthEarnings: 42600 },
    { id: "lib-2", name: "Aether 24x7 Reading Lounge", location: "Knowledge Park Wing", podRate: 25, todayEarnings: 1290, monthEarnings: 31400 }
  ],
  activeLibId: "lib-1",
  desks: [], selectedDeskId: "A-01", filter: "all",
  activeSeat: null, onBreak: false, breakSeconds: 20 * 60, breakInterval: null,
  relayCode: null, waitlistJoined: false,
  wallet: 200, depositHeld: false, credits: 30, autoReleasedCount: 5,
  focusDurationMin: 25, focusSeconds: 25 * 60, focusRunning: false, focusInterval: null,
  todayMinutes: 105, sessionsDone: 4
};

function getActiveLibrary() {
  return state.libraries.find((l) => l.id === state.activeLibId) || state.libraries[0];
}

function initDesks() {
  const lib = getActiveLibrary();
  const zones = [
    { prefix: "A", name: "Quiet Study", price: 0 },
    { prefix: "B", name: "Collaborative", price: 0 },
    { prefix: "C", name: "Acoustic Pod", price: lib.podRate }
  ];
  const names = ["Riya S.", "Kabir M.", "Surya P.", "Ananya V."];
  state.desks = [];
  zones.forEach((z, zi) => {
    for (let i = 1; i <= 5; i++) {
      const id = `${z.prefix}-0${i}`;
      let status = "free", student = "—";
      if (id === "A-04" || id === "B-02") status = "relay";
      else if (id === "A-03" || id === "C-04") { status = "break"; student = names[(i + zi) % names.length]; }
      else if (i % 2 === 0 && id !== "A-02") { status = "occupied"; student = names[i % names.length]; }
      state.desks.push({ id, zone: z.name, status, student, price: z.price });
    }
  });
}

/* Auth & Demo */
document.querySelectorAll(".role-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".role-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.role = btn.dataset.role;
  });
});

$("loginBtn").addEventListener("click", () => {
  state.demoMode = false;
  state.userName = $("nameInput").value.trim() || "Afeefa Zareen Khan";
  completeAuth();
  showToast(`Welcome, ${state.userName.split(" ")[0]}!`);
});

function launchDemoMode(role) {
  state.demoMode = true;
  state.role = role;
  state.userName = role === "owner" ? "Afeefa (Librarian Demo)" : "Afeefa Zareen Khan";
  completeAuth();
  showToast(`${role === "owner" ? "Librarian" : "Student"} Demo Mode active.`);
}

let authTransitioning = false;

function completeAuth() {
  if (authTransitioning) return;
  const loginView = $("view-login");
  const appRoot = $("appRoot");
  const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const revealMainApp = () => {
    state.loggedIn = true;
    loginView.classList.remove("is-exiting", "is-entering");
    appRoot.classList.remove("auth-locked");
    $("sideName").textContent = state.userName;
    $("sideAvatar").textContent = state.userName.charAt(0).toUpperCase();
    $("sideRole").textContent = state.role === "owner" ? "Librarian / Owner" : "Student account";
    $("modePill").classList.toggle("demo-active", state.demoMode);
    $("backendText").textContent = state.demoMode ? "Demo sandbox" : "Live workspace";

    // Role-based visibility: only Librarians can see or open the Librarian Console
    $("studentMenuGroup").classList.remove("hidden");
    $("librarianMenuGroup").classList.toggle("hidden", state.role !== "owner");

    renderLibrarySelect();
    renderAll();
    switchView(state.role === "owner" ? "owner" : "home");

    if (!prefersReduced) {
      appRoot.classList.add("is-entering-main");
      setTimeout(() => {
        appRoot.classList.remove("is-entering-main");
        authTransitioning = false;
      }, 760);
    } else {
      authTransitioning = false;
    }
  };

  if (prefersReduced || !loginView.classList.contains("active")) {
    revealMainApp();
    return;
  }

  authTransitioning = true;
  loginView.classList.remove("is-entering");
  loginView.classList.add("is-exiting");
  setTimeout(revealMainApp, 380);
}

$("logoutBtn").addEventListener("click", () => {
  if (authTransitioning) return;
  const loginView = $("view-login");
  const appRoot = $("appRoot");
  const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  state.loggedIn = false;
  $("librarianMenuGroup").classList.add("hidden");
  appRoot.classList.remove("is-entering-main");
  appRoot.classList.add("auth-locked");
  switchView("login");

  if (!prefersReduced) {
    loginView.classList.remove("is-exiting");
    loginView.classList.add("is-entering");
    setTimeout(() => loginView.classList.remove("is-entering"), 500);
  }
});

/* Navigation & Theme */
function switchView(viewName) {
  if (viewName === "owner" && state.role !== "owner") {
    viewName = "home";
    showToast("Librarian Console is restricted to librarian accounts.");
  }

  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  const target = $(`view-${viewName}`);
  if (target) target.classList.add("active");
  document.querySelectorAll(".nav-btn, .bottom-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === viewName));
  const titles = {
    home: `Good evening, ${state.userName.split(" ")[0]}`,
    focus: "Focus Mode",
    floor: "Live Floor Map",
    myseat: "My Seat & Relay",
    wallet: "Wallet & Credits",
    assistant: "Seat Assistant",
    owner: "Librarian Console",
    qna: "Q&A & Help",
    settings: "Settings"
  };
  if (titles[viewName]) $("pageTitle").textContent = titles[viewName];
  renderAll();
}

document.querySelectorAll(".nav-btn, .bottom-btn").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => switchView(b.dataset.go)));

function toggleTheme() {
  state.darkMode = !state.darkMode;
  document.documentElement.setAttribute("data-theme", state.darkMode ? "dark" : "light");
  $("darkSwitch").classList.toggle("on", state.darkMode);
}
$("themeBtn").addEventListener("click", toggleTheme);
$("darkSwitch").addEventListener("click", toggleTheme);

/* Focus Mode */
function openFocusDrawer() { $("focusDrawerBackdrop").classList.remove("hidden"); }
function closeFocusDrawer(e) {
  if (!e || e.target === $("focusDrawerBackdrop")) $("focusDrawerBackdrop").classList.add("hidden");
}

function setFocusDuration(mins) {
  if (state.focusRunning) return;
  state.focusDurationMin = mins;
  state.focusSeconds = mins * 60;
  document.querySelectorAll(".dur-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.mins) === mins));
  updateFocusUI();
}

function toggleFocusRun() {
  if (state.focusRunning) {
    state.focusRunning = false;
    clearInterval(state.focusInterval);
    showToast("Focus timer paused.");
  } else {
    state.focusRunning = true;
    clearInterval(state.focusInterval);
    state.focusInterval = setInterval(() => {
      state.focusSeconds = Math.max(0, state.focusSeconds - 1);
      updateFocusUI();
      if (state.focusSeconds === 0) saveFocusSession(true);
    }, 1000);
    showToast("Focus Mode started!");
  }
  updateFocusUI();
}

function saveFocusSession(auto = false) {
  const doneMin = Math.max(1, state.focusDurationMin - Math.ceil(state.focusSeconds / 60) || state.focusDurationMin);
  clearInterval(state.focusInterval);
  state.focusRunning = false;
  state.todayMinutes += doneMin;
  state.sessionsDone += 1;
  state.focusSeconds = state.focusDurationMin * 60;
  updateFocusUI();
  showToast(auto ? `Completed ${doneMin}m focus block!` : `Saved ${doneMin}m to study log.`);
}

function resetFocus() {
  clearInterval(state.focusInterval);
  state.focusRunning = false;
  state.focusSeconds = state.focusDurationMin * 60;
  updateFocusUI();
}

function updateFocusUI() {
  const m = String(Math.floor(state.focusSeconds / 60)).padStart(2, "0");
  const s = String(state.focusSeconds % 60).padStart(2, "0");
  const clock = `${m}:${s}`;
  const ratio = state.focusSeconds / (state.focusDurationMin * 60);

  $("focusTime").textContent = clock;
  $("focusDialClock").textContent = clock;
  $("drawerClock").textContent = clock;
  $("fabClock").textContent = clock;
  $("topFocusBtn").textContent = `◉ Focus: ${clock}`;
  $("sideFocusPill").textContent = state.focusRunning ? clock : "OFF";

  $("focusDialRing").style.strokeDashoffset = (477.52 * (1 - ratio)).toFixed(2);
  $("focusDialSub").textContent = state.focusRunning ? "ALERTS SILENCED" : `${state.focusDurationMin} MIN GOAL`;

  const label = state.focusRunning ? "Pause" : "Start";
  $("homeFocusToggleBtn").textContent = label;
  $("drawerToggleBtn").textContent = label;
  $("focusMainBtn").textContent = state.focusRunning ? "Pause Focus" : "Start Focus";
  $("focusState").textContent = state.focusRunning ? "Focusing" : "Ready";
  $("focusPageBadge").textContent = state.focusRunning ? "Active" : "Ready";

  $("topFocusBtn").classList.toggle("live", state.focusRunning);
  $("sideFocusBtn")?.classList.toggle("focus-live", state.focusRunning);
  $("focusFab").classList.toggle("paused", !state.focusRunning && state.focusSeconds < state.focusDurationMin * 60);
  $("mobileFocusTab").classList.toggle("focus-live", state.focusRunning);

  const h = Math.floor(state.todayMinutes / 60);
  $("todayStudy").textContent = `${h}h ${state.todayMinutes % 60}m`;
  $("sessionCount").textContent = state.sessionsDone;
  $("creditCount").textContent = state.credits;
}

/* Floor & Booking */
document.querySelectorAll(".filter-btn").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll(".filter-btn").forEach((x) => x.classList.remove("active"));
  b.classList.add("active");
  state.filter = b.dataset.filter;
  renderFloor();
}));

$("refreshBtn").addEventListener("click", () => { renderAll(); showToast("Floor map refreshed."); });

function makeDeskEl(d) {
  const btn = document.createElement("button");
  btn.type = "button";
  const active = state.selectedDeskId === d.id || state.activeSeat?.id === d.id;
  btn.className = `desk-btn ${d.status} ${active ? "selected" : ""}`;
  btn.textContent = d.id;
  if (state.filter !== "all" && d.status !== state.filter) btn.style.opacity = "0.25";
  btn.addEventListener("click", () => { state.selectedDeskId = d.id; renderFloor(); });
  return btn;
}

function renderFloor() {
  const lib = getActiveLibrary();
  $("topVenueLabel").textContent = `SMART LIBRARY · ${lib.name.toUpperCase()}`;
  $("homeFloorSub").textContent = `${lib.name} · ${state.desks.length} live desks`;
  $("zoneCHeading").textContent = `Zone C · Acoustic Pods (${state.paidMode ? `₹${lib.podRate}/hr` : "Free Mode"})`;

  const free = state.desks.filter((d) => d.status === "free").length;
  const occ = state.desks.filter((d) => d.status === "occupied").length;
  const brk = state.desks.filter((d) => d.status === "break").length;
  const relays = state.desks.filter((d) => d.status === "relay");

  $("freeCount").textContent = free;
  $("occupiedCount").textContent = occ;
  $("breakCount").textContent = brk;
  $("relayCount").textContent = relays.length;
  $("heroRelaySeat").textContent = relays[0] ? relays[0].id : "NONE";

  $("miniSeats").innerHTML = "";
  state.desks.slice(0, 12).forEach((d) => $("miniSeats").appendChild(makeDeskEl(d)));

  ["A", "B", "C"].forEach((p) => {
    const g = $(`deskGrid${p}`);
    g.innerHTML = "";
    state.desks.filter((d) => d.id.startsWith(p)).forEach((d) => g.appendChild(makeDeskEl(d)));
  });

  const sel = state.desks.find((d) => d.id === state.selectedDeskId) || state.desks[0];
  $("detailDesk").textContent = sel.id;
  $("detailLibrary").textContent = lib.name;
  $("detailZone").textContent = sel.zone;
  $("detailStatus").textContent = sel.status.toUpperCase();
  const fee = state.paidMode ? sel.price : 0;
  $("detailPrice").textContent = fee > 0 ? `₹${fee}/hour` : "Free";
  $("bookBtn").disabled = !((sel.status === "free" || sel.status === "relay") && !state.activeSeat);
  $("bookBtn").textContent = state.activeSeat ? "Pehle current seat release karo" : `Scan QR & check in (${sel.id})`;
}

$("bookBtn").addEventListener("click", () => {
  const desk = state.desks.find((d) => d.id === state.selectedDeskId);
  if (!desk || state.activeSeat) return;
  const fee = state.paidMode ? desk.price : 0;
  if (fee > 0 && state.wallet < fee) return showToast("Wallet balance kam hai.");
  if (fee > 0) { state.wallet -= fee; getActiveLibrary().todayEarnings += fee; getActiveLibrary().monthEarnings += fee; }
  desk.status = "occupied"; desk.student = state.userName;
  state.activeSeat = { id: desk.id, zone: desk.zone, checkinTime: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), price: fee };
  showToast(`Checked in at ${desk.id}!`);
  switchView("myseat");
});

$("waitlistBtn").addEventListener("click", () => {
  state.waitlistJoined = !state.waitlistJoined;
  $("waitlistText").textContent = state.waitlistJoined ? "Waitlist position: #1" : "Waitlist position: not joined";
  renderAll();
});

function renderMySeat() {
  const s = state.activeSeat;
  $("mySeatTitle").textContent = s ? `Active Seat: ${s.id}` : "Abhi koi seat nahi hai";
  $("mySeatPill").textContent = s ? (state.onBreak ? "On Break" : "Checked In") : "No session";
  $("sessionDesk").textContent = s ? s.id : "—";
  $("checkinTime").textContent = s ? s.checkinTime : "—";
  $("billingText").textContent = s ? (s.price ? `₹${s.price}/hr` : "Free") : "₹0";
  $("depositText").textContent = state.depositHeld ? "₹20 held" : "Not held";
  const m = String(Math.floor(state.breakSeconds / 60)).padStart(2, "0");
  const sec = String(state.breakSeconds % 60).padStart(2, "0");
  $("breakTime").textContent = `${m}:${sec}`;
  const code = state.relayCode || (s ? `${s.id}-RELAY` : "----");
  $("relayLink").textContent = `seatrelay.app/relay/${code}`;
  $("qrBox").innerHTML = `<svg viewBox="0 0 100 100" style="width:92px;display:block;margin:0 auto 4px"><rect width="100" height="100" fill="#fff"/><rect x="10" y="10" width="24" height="24" fill="#071318"/><rect x="66" y="10" width="24" height="24" fill="#071318"/><rect x="10" y="66" width="24" height="24" fill="#071318"/><rect x="44" y="44" width="16" height="16" fill="#10b981"/></svg><b>${code}</b>`;
}

$("breakBtn").addEventListener("click", () => {
  if (!state.activeSeat) return showToast("Pehle seat par check-in karein.");
  state.onBreak = true;
  const d = state.desks.find((x) => x.id === state.activeSeat.id);
  if (d) d.status = "break";
  clearInterval(state.breakInterval);
  state.breakInterval = setInterval(() => {
    state.breakSeconds = Math.max(0, state.breakSeconds - 1);
    renderMySeat();
    if (state.breakSeconds === 0) releaseSeat(true);
  }, 1000);
  renderAll();
  showToast("20-min Break Mode started.");
});

$("resumeBtn").addEventListener("click", () => {
  if (!state.activeSeat) return;
  state.onBreak = false; state.breakSeconds = 20 * 60; clearInterval(state.breakInterval);
  const d = state.desks.find((x) => x.id === state.activeSeat.id);
  if (d) d.status = "occupied";
  renderAll();
});

$("skipBreakBtn").addEventListener("click", () => { if (state.activeSeat) releaseSeat(true); });
$("endBtn").addEventListener("click", () => { if (state.activeSeat) releaseSeat(false); });

$("releaseBtn").addEventListener("click", () => {
  if (!state.activeSeat) return showToast("No active seat to relay.");
  const id = state.activeSeat.id; clearInterval(state.breakInterval);
  const d = state.desks.find((x) => x.id === id);
  if (d) { d.status = "relay"; d.student = "Relay Queue"; }
  state.relayCode = `${id}-${Math.floor(100 + Math.random() * 900)}`;
  state.credits += 10; state.activeSeat = null; state.onBreak = false;
  renderAll();
  showToast(`Relay QR generated for ${id}! +10 credits.`);
});

function releaseSeat(auto) {
  const id = state.activeSeat.id; clearInterval(state.breakInterval);
  const d = state.desks.find((x) => x.id === id);
  if (d) { d.status = "free"; d.student = "—"; }
  if (auto) state.autoReleasedCount += 1;
  state.activeSeat = null; state.onBreak = false; state.breakSeconds = 20 * 60;
  renderAll();
  showToast(auto ? `Break expired: ${id} released.` : `Seat ${id} released.`);
}

$("copyRelayBtn").addEventListener("click", () => {
  const text = $("relayLink").textContent;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  showToast("Relay link copied.");
});
$("claimRelayBtn").addEventListener("click", () => {
  if (!state.relayCode) return;
  const d = state.desks.find((x) => x.id === state.relayCode.split("-")[0]);
  if (d) { d.status = "occupied"; d.student = "Next Student"; }
  state.relayCode = null; renderAll(); showToast("Next student claimed seat!");
});

/* Wallet & Assistant */
document.querySelectorAll("[data-add-money]").forEach((b) => b.addEventListener("click", () => { state.wallet += Number(b.dataset.addMoney); renderWallet(); showToast("Wallet updated."); }));
$("payHourBtn").addEventListener("click", () => { if (state.wallet >= 20) { state.wallet -= 20; renderWallet(); showToast("Paid ₹20."); } });
$("depositBtn").addEventListener("click", () => { state.depositHeld = !state.depositHeld; renderWallet(); });
function renderWallet() {
  $("walletBalance").textContent = `₹${state.wallet}`;
  $("walletDeposit").textContent = state.depositHeld ? "₹20 held" : "₹0 held";
  $("walletCredits").textContent = `${state.credits} credits`;
}

document.querySelectorAll(".quick-btn").forEach((b) => b.addEventListener("click", () => replyAsst(b.dataset.question)));
$("chatSendBtn").addEventListener("click", () => { const q = $("chatInput").value.trim(); if (q) { $("chatInput").value = ""; replyAsst(q); } });
function replyAsst(q) {
  const box = $("chatBox");
  box.innerHTML += `<div class="msg user">${q}</div>`;
  const free = state.desks.filter((d) => d.status === "free").length;
  box.innerHTML += `<div class="msg bot">Abhi <b>${free} desks free</b> hain. Break mode 20 min ka hai aur Relay se +10 credits milte hain.</div>`;
  box.scrollTop = box.scrollHeight;
}

/* Librarian */
document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.paidMode = btn.dataset.mode === "paid";
    renderAll();
    showToast(state.paidMode ? "Paid mode enabled." : "Free mode enabled.");
  });
});

function renderLibrarySelect() {
  $("librarySwitcher").innerHTML = state.libraries.map((l) => `<option value="${l.id}" ${l.id === state.activeLibId ? "selected" : ""}>${l.name}</option>`).join("");
}
function switchLibrary(id) { state.activeLibId = id; initDesks(); renderLibrarySelect(); renderAll(); }
function handleAddLibrary(e) {
  e.preventDefault();
  const name = $("newLibName").value.trim(), loc = $("newLibLocation").value.trim(), rate = Number($("newLibRate").value) || 20;
  const nl = { id: `lib-${Date.now()}`, name, location: loc, podRate: rate, todayEarnings: 0, monthEarnings: 0 };
  state.libraries.push(nl); state.activeLibId = nl.id;
  $("newLibName").value = ""; $("newLibLocation").value = "";
  initDesks(); renderLibrarySelect(); renderAll(); showToast(`Added "${name}"!`);
}

function renderOwner() {
  const lib = getActiveLibrary();
  const busy = state.desks.filter((d) => d.status !== "free").length;
  $("ownerOccupancy").textContent = `${Math.round((busy / state.desks.length) * 100)}%`;
  $("ownerOccupancyText").textContent = `${busy} of ${state.desks.length} busy`;
  $("ownerEarnings").textContent = `₹${lib.todayEarnings.toLocaleString()}`;
  $("ownerMonthEarnings").textContent = `Monthly: ₹${lib.monthEarnings.toLocaleString()}`;
  $("ownerReleased").textContent = state.autoReleasedCount;
  $("ownerLibCount").textContent = state.libraries.length;
  $("peakBars").innerHTML = [40, 75, 95, 82, 64].map((v, i) => `<div class="bar-col"><small>${v}%</small><div class="bar-fill" style="height:${v}%"></div><span>${9 + i * 2}h</span></div>`).join("");
  $("registeredLibrariesList").innerHTML = state.libraries.map((l) => `<div class="history-row"><div><b>${l.name}</b><div class="muted">${l.location} · ₹${l.podRate}/hr</div></div><b class="green-text">₹${l.monthEarnings.toLocaleString()}/mo</b></div>`).join("");
  $("ownerRows").innerHTML = state.desks.map((d) => `<tr><td><b>${d.id}</b></td><td>${d.zone}</td><td><span class="pill">${d.status.toUpperCase()}</span></td><td>${d.student}</td><td>${d.status !== "free" ? `<button type="button" class="soft-btn small" onclick="forceFree('${d.id}')">Force free</button>` : "—"}</td></tr>`).join("");
}
function forceFree(id) { const d = state.desks.find((x) => x.id === id); if (d) { d.status = "free"; d.student = "—"; } renderAll(); }

function renderAll() {
  renderFloor(); renderMySeat(); updateFocusUI(); renderWallet(); renderOwner();
  $("assistantFree").textContent = `${state.desks.filter((d) => d.status === "free").length} seats`;
  $("assistantRelay").textContent = `${state.desks.filter((d) => d.status === "relay").length} seats`;
  $("assistantWaitlist").textContent = state.waitlistJoined ? "#1 in queue" : "Not joined";
}

function showToast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("show"), 2500);
}

initDesks();
renderLibrarySelect(); 
renderAll();