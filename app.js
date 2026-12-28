/* ==================== STATE & STORAGE KEYS ==================== */
const IDB_NAME = "LithiumFilesDB";
const IDB_STORE = "media";
const USERS_STORE_KEY = "lithium_accounts_v1";
const SESSION_KEY = "lithium_active_session_v1";

let currentUser = null;
let authMode = 'login';
let mocks = [], historyList = [], importantQs = [];
let editingImpId = null, showAllImpAns = true;
let pendingImpFiles = { qImgData: null, aImgData: null, pdfBytes: null, pdfName: null, pdfPages: 0 };
let activePdfReader = { doc: null, page: 1, scale: 1.35, bytes: null, name: 'Document.pdf' };
let customLogoImg = null, deferredInstallPrompt = null;
let builderState = { editingId: null, passages: [], questions: [], editingQuestionIdx: null };
let examState = { active: false, mock: null, currentQ: 0, answers: [], marked: [], visited: [], totalSeconds: 900, initialSeconds: 900, timerInterval: null, zoomPct: 100 };
let activeReviewRecord = null;

function fmtMath(str) {
  return typeof formatMathHtml === 'function' ? formatMathHtml(str) : escapeHtml(str);
}

/* ==================== INDEXEDDB BLOB STORAGE ==================== */
function openMediaDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveMediaFile(id, dataObj) {
  try {
    const db = await openMediaDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put({ id, ...dataObj });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    if (!dataObj?.blob) {
      try { localStorage.setItem(`lithium_blob_${id}`, JSON.stringify(dataObj)); } catch {}
    }
  }
}

async function getMediaFile(id) {
  if (!id) return null;
  try {
    const db = await openMediaDB();
    const res = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (res) return res;
  } catch {}
  try { return JSON.parse(localStorage.getItem(`lithium_blob_${id}`) || "null"); } catch { return null; }
}

async function deleteMediaFile(id) {
  if (!id) return;
  try {
    const db = await openMediaDB();
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(id);
  } catch {}
  localStorage.removeItem(`lithium_blob_${id}`);
}

/* ==================== AUTH, ACCOUNTS & FORGOT PASSWORD ==================== */
function userKey(suffix) { return `lithium_u_${currentUser.id}_${suffix}`; }
function normalizeIdentifier(raw) {
  const s = raw.trim();
  if (s.includes('@')) return { ok: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), key: s.toLowerCase(), type: 'email', label: s.toLowerCase() };
  const digits = s.replace(/\D/g, '');
  const clean10 = digits.length > 10 && digits.startsWith('91') ? digits.slice(-10) : digits;
  return { ok: clean10.length >= 10 && clean10.length <= 15, key: `ph_${clean10}`, type: 'phone', label: clean10 };
}
function simpleHash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); }
function getAllAccounts() { try { return JSON.parse(localStorage.getItem(USERS_STORE_KEY) || "{}"); } catch { return {}; } }
function saveAllAccounts(a) { localStorage.setItem(USERS_STORE_KEY, JSON.stringify(a)); }

function switchAuthMode(mode, keepSuccess = false) {
  authMode = mode;
  document.getElementById('authTabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('authTabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('authNameField').classList.toggle('hidden', mode === 'login');
  document.getElementById('authRecoveryField').classList.toggle('hidden', mode === 'login');
  document.getElementById('authConfirmPassField').classList.toggle('hidden', mode !== 'reset');
  document.getElementById('authForgotRow').classList.toggle('hidden', mode !== 'login');
  document.getElementById('authBackLoginRow').classList.toggle('hidden', mode !== 'reset');

  if (mode === 'reset') {
    document.getElementById('authSubtitle').textContent = "Reset your PIN / Password using your registered account details.";
    document.getElementById('authNameLabel').textContent = "Registered Full Name *";
    document.getElementById('authRecoveryLabel').textContent = "Security Word (if set during signup)";
    document.getElementById('authRecoveryInput').placeholder = "Enter security word (leave blank if none)";
    document.getElementById('authPasswordLabel').textContent = "New PIN / Password *";
    document.getElementById('authSubmitBtn').textContent = "Reset PIN / Password";
  } else if (mode === 'register') {
    document.getElementById('authSubtitle').textContent = "Create a local account to save your mocks, PDFs & scores.";
    document.getElementById('authNameLabel').textContent = "Full Name *";
    document.getElementById('authRecoveryLabel').textContent = "Security Word (for Forgot Password, Optional)";
    document.getElementById('authRecoveryInput').placeholder = "e.g., Favourite subject or nickname";
    document.getElementById('authPasswordLabel').textContent = "PIN / Password *";
    document.getElementById('authSubmitBtn').textContent = "Create Account & Start";
  } else {
    document.getElementById('authSubtitle').textContent = "Sign in with your Phone Number or Email to manage your own mocks & progress.";
    document.getElementById('authPasswordLabel').textContent = "PIN / Password *";
    document.getElementById('authSubmitBtn').textContent = "Login to LITHIUM";
  }
  document.getElementById('authErrorBox').classList.add('hidden');
  if (!keepSuccess) document.getElementById('authSuccessBox').classList.add('hidden');
}

function showAuthError(msg) {
  document.getElementById('authSuccessBox').classList.add('hidden');
  const el = document.getElementById('authErrorBox'); el.textContent = msg; el.classList.remove('hidden');
}
function showAuthSuccess(msg) {
  document.getElementById('authErrorBox').classList.add('hidden');
  const el = document.getElementById('authSuccessBox'); el.textContent = msg; el.classList.remove('hidden');
}

function handleAuthSubmit() {
  const norm = normalizeIdentifier(document.getElementById('authIdentifierInput').value);
  const pass = document.getElementById('authPasswordInput').value;
  if (!norm.ok) return showAuthError("Enter a valid 10-digit Phone Number or Email address.");
  if (pass.length < 4) return showAuthError("PIN / Password must be at least 4 characters.");
  const accounts = getAllAccounts();

  if (authMode === 'register') {
    const name = document.getElementById('authNameInput').value.trim();
    if (name.length < 2) return showAuthError("Please enter your Full Name.");
    if (accounts[norm.key]) return showAuthError("Account already exists. Please Login or use Forgot PIN.");
    const recWord = document.getElementById('authRecoveryInput').value.trim().toLowerCase();
    const newUser = {
      id: norm.key, name, label: norm.label, type: norm.type,
      passHash: simpleHash(pass + "::lithium"),
      recoveryHash: recWord ? simpleHash(recWord + "::lithium_rec") : null
    };
    accounts[norm.key] = newUser; saveAllAccounts(accounts);
    loginSuccess(newUser, Object.keys(accounts).length === 1);
  } else if (authMode === 'reset') {
    const acc = accounts[norm.key];
    if (!acc) return showAuthError("No account found with this Phone Number or Email on this device.");
    const name = document.getElementById('authNameInput').value.trim().toLowerCase();
    if (!name || name !== (acc.name || '').trim().toLowerCase()) return showAuthError("Registered Full Name does not match this account.");
    if (acc.recoveryHash) {
      const recWord = document.getElementById('authRecoveryInput').value.trim().toLowerCase();
      if (simpleHash(recWord + "::lithium_rec") !== acc.recoveryHash) return showAuthError("Incorrect Security Word for this account.");
    }
    const confirmPass = document.getElementById('authConfirmPassInput').value;
    if (pass !== confirmPass) return showAuthError("New PIN / Password and Confirm PIN do not match.");
    acc.passHash = simpleHash(pass + "::lithium"); saveAllAccounts(accounts);
    document.getElementById('authPasswordInput').value = '';
    document.getElementById('authConfirmPassInput').value = '';
    document.getElementById('authRecoveryInput').value = '';
    switchAuthMode('login', true);
    showAuthSuccess("PIN / Password updated successfully! You can now log in.");
  } else {
    const acc = accounts[norm.key];
    if (!acc) return showAuthError("Account not found. Tap 'Create Account' to register.");
    if (acc.passHash !== simpleHash(pass + "::lithium")) return showAuthError("Incorrect PIN / Password. Tap 'Forgot PIN / Password?' to reset.");
    loginSuccess(acc, false);
  }
}

function applyUserProfileLabels() {
  if (!currentUser) return;
  document.getElementById('heroUserName').textContent = currentUser.name;
  document.getElementById('navUserName').textContent = currentUser.name;
  document.getElementById('navUserIdent').textContent = currentUser.label;
}

function loginSuccess(u, migrateLegacy = false) {
  currentUser = { id: u.id, name: u.name, label: u.label, type: u.type };
  localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
  if (migrateLegacy) {
    try {
      const lm = localStorage.getItem("ssc_eduquity_mocks_v2"), lh = localStorage.getItem("ssc_eduquity_history_v2"), li = localStorage.getItem("lithium_important_qs_v1");
      if (lm && !localStorage.getItem(userKey("mocks"))) localStorage.setItem(userKey("mocks"), lm);
      if (lh && !localStorage.getItem(userKey("history"))) localStorage.setItem(userKey("history"), lh);
      if (li && !localStorage.getItem(userKey("imp"))) localStorage.setItem(userKey("imp"), li);
    } catch {}
  }
  document.getElementById('authErrorBox').classList.add('hidden');
  document.getElementById('authSuccessBox').classList.add('hidden');
  document.getElementById('authPasswordInput').value = '';
  applyUserProfileLabels();
  loadData(); switchView('home');
}

function logoutUser() {
  if (examState.active || !confirm("Log out from LITHIUM?")) return;
  closeMainNav();
  if (typeof cleanupExtrasOnLogout === 'function') cleanupExtrasOnLogout();
  currentUser = null; localStorage.removeItem(SESSION_KEY); switchAuthMode('login'); switchView('auth');
}

function checkInitialSession() {
  try {
    const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (sess && sess.id) {
      currentUser = sess; applyUserProfileLabels(); loadData(); switchView('home'); return;
    }
  } catch {}
  switchAuthMode('login'); switchView('auth');
}

/* ==================== SIDE NAVIGATION DRAWER ==================== */
function openMainNav() {
  document.getElementById('mainNavDrawer').classList.add('open');
  document.getElementById('mainNavDrawer').setAttribute('aria-hidden', 'false');
  document.getElementById('mainNavBackdrop').classList.add('open');
}
function closeMainNav() {
  document.getElementById('mainNavDrawer').classList.remove('open');
  document.getElementById('mainNavDrawer').setAttribute('aria-hidden', 'true');
  document.getElementById('mainNavBackdrop').classList.remove('open');
}
function navigateFromSide(view) {
  closeMainNav();
  if (view === 'builder') { openPdfImporter(); return; }
  switchView(view);
}

/* ==================== 3D PERSPECTIVE MATHS & GEOMETRY CANVAS ==================== */
const MATH_SYMBOLS = ["π", "∑", "∫", "√x", "∞", "θ", "Δ", "α", "β", "λ", "a² + b² = c²", "sin²θ + cos²θ = 1", "e^(iπ) + 1 = 0", "x = (-b ± √D)/2a", "(a+b)²", "tan θ", "log₂ n", "dx/dt", "∠90°", "∏"];

function project3DPoint(x, y, z, ax, ay, cx, cy, scale) {
  const cosY = Math.cos(ay), sinY = Math.sin(ay);
  const cosX = Math.cos(ax), sinX = Math.sin(ax);
  const x1 = x * cosY - z * sinY;
  const z1 = x * sinY + z * cosY;
  const y2 = y * cosX - z1 * sinX;
  const z2 = y * sinX + z1 * cosX;
  const fov = 4.2;
  const persp = fov / (fov + z2 + 2.5);
  return { x: cx + x1 * scale * persp, y: cy + y2 * scale * persp, z: z2, s: persp };
}

function initMathWallpaper() {
  const canvas = document.getElementById('mathWallpaperCanvas'), ctx = canvas.getContext('2d');
  let W = canvas.width = window.innerWidth, H = canvas.height = window.innerHeight;
  window.addEventListener('resize', () => { W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; });

  const particles = Array.from({ length: 30 }, () => ({
    text: MATH_SYMBOLS[Math.floor(Math.random() * MATH_SYMBOLS.length)],
    x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random() * 2,
    vz: -0.005 - Math.random() * 0.008, rot: (Math.random() - 0.5) * 0.4
  }));

  const cubeVerts = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  const cubeEdges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  const octVerts = [[0,-1.2,0],[0,1.2,0],[-1,0,0],[1,0,0],[0,0,-1],[0,0,1]];
  const octEdges = [[0,2],[0,3],[0,4],[0,5],[1,2],[1,3],[1,4],[1,5],[2,4],[4,3],[3,5],[5,2]];

  let tick = 0;
  function drawFrame() {
    if (examState.active) { requestAnimationFrame(drawFrame); return; }
    tick += 0.012;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#050d1f"); grad.addColorStop(0.55, "#0a1e40"); grad.addColorStop(1, "#07142b");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(56, 189, 248, 0.055)"; ctx.lineWidth = 1;
    const g = 46, ox = (tick * 12) % g, oy = (tick * 9) % g;
    ctx.beginPath();
    for (let x = ox; x < W; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = oy; y < H; y += g) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    for (const p of particles) {
      p.z += p.vz;
      if (p.z <= -0.6) { p.z = 2.2; p.x = (Math.random() - 0.5) * 2; p.y = (Math.random() - 0.5) * 2; }
      const fov = 1.4 / (p.z + 1.0);
      const sx = W * 0.5 + p.x * W * 0.45 * fov;
      const sy = H * 0.5 + p.y * H * 0.45 * fov;
      const alpha = Math.min(0.32, Math.max(0.05, (2.2 - p.z) * 0.14));
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(p.rot);
      ctx.font = `700 ${Math.round(11 + fov * 10)}px "Segoe UI", monospace`;
      ctx.fillStyle = `rgba(147, 197, 253, ${alpha})`;
      ctx.fillText(p.text, 0, 0); ctx.restore();
    }

    const cScale = Math.min(W, H) * 0.13;
    const cProj = cubeVerts.map(v => project3DPoint(v[0], v[1], v[2], tick * 0.65, tick * 0.9, W * 0.84, H * 0.24, cScale));
    ctx.strokeStyle = "rgba(56, 189, 248, 0.24)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    cubeEdges.forEach(([a, b]) => { ctx.moveTo(cProj[a].x, cProj[a].y); ctx.lineTo(cProj[b].x, cProj[b].y); });
    ctx.stroke();
    ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
    cProj.forEach(pt => { ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.5 * pt.s, 0, Math.PI * 2); ctx.fill(); });

    const oScale = Math.min(W, H) * 0.12;
    const oProj = octVerts.map(v => project3DPoint(v[0], v[1], v[2], -tick * 0.7, tick * 0.8, W * 0.16, H * 0.78, oScale));
    ctx.strokeStyle = "rgba(251, 191, 36, 0.22)"; ctx.lineWidth = 1.5;
    ctx.beginPath();
    octEdges.forEach(([a, b]) => { ctx.moveTo(oProj[a].x, oProj[a].y); ctx.lineTo(oProj[b].x, oProj[b].y); });
    ctx.stroke();
    ctx.fillStyle = "rgba(251, 191, 36, 0.45)";
    oProj.forEach(pt => { ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.5 * pt.s, 0, Math.PI * 2); ctx.fill(); });

    requestAnimationFrame(drawFrame);
  }
  drawFrame();
}
function dismissSplash() { document.getElementById('splashScreen').classList.add('hide'); }

/* ==================== WATCH-HANDS CIRCULAR DIAL LOGO & PWA INSTALL ==================== */
const WATCH_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="navyBg" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#0d2347"/>
      <stop offset="100%" stop-color="#07142b"/>
    </radialGradient>
    <pattern id="dialTex" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
      <rect width="16" height="16" fill="#182130"/>
      <path d="M0 8h16M8 0v16" stroke="#223044" stroke-width="2"/>
    </pattern>
  </defs>
  <rect width="512" height="512" fill="url(#navyBg)"/>
  <circle cx="256" cy="256" r="196" fill="none" stroke="#38bdf8" stroke-width="5" stroke-opacity="0.75"/>
  <circle cx="256" cy="256" r="180" fill="url(#dialTex)" stroke="#fbbf24" stroke-width="3" stroke-opacity="0.55"/>
  <line x1="256" y1="86" x2="256" y2="106" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
  <line x1="256" y1="406" x2="256" y2="426" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
  <line x1="86" y1="256" x2="106" y2="256" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
  <line x1="406" y1="256" x2="426" y2="256" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
  <g transform="translate(256,256) scale(0.64) translate(-256,-256)">
    <path d="M256 256 L10 112 L256 218 Z" fill="none" stroke="#eef2f6" stroke-width="20" stroke-linejoin="round"/>
    <polygon points="246,232 135,176 168,205 240,248" fill="#182130"/>
    <polygon points="118,168 48,132 102,162" fill="#182130"/>
    <polygon points="256,240 356,314 240,274" fill="#eef2f6"/>
    <path d="M256 256 L500 202 L262 282 Z" fill="none" stroke="#eef2f6" stroke-width="22" stroke-linejoin="round"/>
    <polygon points="295,248 395,228 398,246 296,268" fill="#182130"/>
    <polygon points="412,224 475,212 414,242" fill="#182130"/>
    <polygon points="264,234 142,286 276,276" fill="#eef2f6"/>
    <line x1="308" y1="146" x2="124" y2="490" stroke="#38bdf8" stroke-width="14" stroke-linecap="round"/>
    <circle cx="256" cy="256" r="34" fill="#e2e8f0" stroke="#07142b" stroke-width="7"/>
    <circle cx="256" cy="256" r="8" fill="#38bdf8"/>
  </g>
</svg>`;

let activeAppLogoUrl = './icon-192.png?v=2';
function drawLogoToCanvas(canvas) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (customLogoImg) {
    const ms = Math.min(customLogoImg.width, customLogoImg.height);
    ctx.drawImage(customLogoImg, (customLogoImg.width-ms)/2, (customLogoImg.height-ms)/2, ms, ms, 0, 0, w, h);
    applyHeaderLogo(canvas.toDataURL('image/png'));
  } else {
    const img = new Image(), url = URL.createObjectURL(new Blob([WATCH_LOGO_SVG], { type: 'image/svg+xml;charset=utf-8' }));
    img.onload = () => { ctx.drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); applyHeaderLogo(canvas.toDataURL('image/png')); };
    img.src = url;
  }
}
function applyHeaderLogo(url) {
  activeAppLogoUrl = url;
  ['headerAppLogo','drawerAppLogo','splashAppLogo','authAppLogo','navDrawerLogo','homeCardLogo','homeAiLogo','navAiLogo','aiHeaderLogo','aiBannerLogo'].forEach(id => {
    const el = document.getElementById(id); if (el) el.src = url;
  });
  document.querySelectorAll('.ai-avatar img, .ai-inline-logo').forEach(img => { img.src = url; });
}
function loadCustomLogoImage(e) { const f = e.target.files?.[0]; if (!f) return; const img = new Image(); img.onload = () => { customLogoImg = img; drawLogoToCanvas(document.getElementById('iconPreviewCanvas')); }; img.src = URL.createObjectURL(f); }
function downloadIconPng(size) {
  const c = document.createElement('canvas'); c.width = size; c.height = size; const ctx = c.getContext('2d');
  const trig = () => { const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `icon-${size}.png`; a.click(); };
  if (customLogoImg) { const ms = Math.min(customLogoImg.width, customLogoImg.height); ctx.drawImage(customLogoImg, (customLogoImg.width-ms)/2, (customLogoImg.height-ms)/2, ms, ms, 0, 0, size, size); trig(); }
  else { const img = new Image(), url = URL.createObjectURL(new Blob([WATCH_LOGO_SVG], { type: 'image/svg+xml;charset=utf-8' })); img.onload = () => { ctx.drawImage(img, 0, 0, size, size); URL.revokeObjectURL(url); trig(); }; img.src = url; }
}

function isAppInstalled() { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; }
function updateInstallButtonsVisibility() {
  const installed = isAppInstalled();
  const inExam = examState && examState.active;
  const quickBtn = document.getElementById('quickInstallBtn');
  if (quickBtn) quickBtn.classList.toggle('hidden', installed || inExam);
  ['mainInstallBtn', 'authInstallBox'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.toggle('hidden', installed); });
  const modalNativeBtn = document.getElementById('modalNativeInstallBtn');
  if (modalNativeBtn) modalNativeBtn.classList.toggle('hidden', !deferredInstallPrompt);
}

function initPwa() {
  drawLogoToCanvas(document.getElementById('iconPreviewCanvas'));
  if (typeof pdfjsLib !== 'undefined') pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const okProto = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const noteEl = document.getElementById('pwaProtocolNote');
  if ('serviceWorker' in navigator && okProto) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
    noteEl.innerHTML = isAppInstalled() ? '&#10004; <strong>LITHIUM is installed</strong> and running in standalone app mode!' : 'Ready to install! Tap <strong>Install LITHIUM on Home Screen</strong> below.';
  } else {
    noteEl.innerHTML = 'Opened locally. Open your <code>https://</code> GitHub Pages link to install <strong>LITHIUM</strong>.';
  }
  updateInstallButtonsVisibility();
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; updateInstallButtonsVisibility(); });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null; closeInstallModal(); updateInstallButtonsVisibility();
    noteEl.innerHTML = '&#10004; <strong>LITHIUM installed successfully!</strong> You can now launch it from your home screen.';
  });
}

async function triggerNativeInstall() {
  if (isAppInstalled()) return alert("LITHIUM is already installed on your device!");
  if (deferredInstallPrompt) {
    try {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') { deferredInstallPrompt = null; updateInstallButtonsVisibility(); closeInstallModal(); return; }
    } catch {}
  }
  openInstallModal();
}

function openInstallModal() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isInApp = /Telegram|FBAN|FBAV|Instagram|WhatsApp|Line\/|wv\)/i.test(ua);
  const body = document.getElementById('installGuideBody');

  if (isInApp) {
    body.innerHTML = `<strong>Opened inside an in-app browser (Telegram / WhatsApp):</strong><ol style="margin:6px 0 0 18px;"><li>Tap the top-right menu (<strong>&#8942;</strong> or <strong>Share</strong>) and choose <strong>Open in Chrome</strong> or <strong>Open in Safari</strong>.</li><li>Or tap <strong>Copy App Link</strong> below and paste it into Chrome / Safari.</li><li>Then tap <strong>Install App</strong> to add LITHIUM to your home screen.</li></ol>`;
  } else if (isIOS) {
    body.innerHTML = `<strong>How to install on iPhone / iPad (Safari):</strong><ol style="margin:6px 0 0 18px;"><li>Tap the <strong>Share</strong> icon (square with upward arrow) at the bottom/top of Safari.</li><li>Scroll down and tap <strong>Add to Home Screen</strong>.</li><li>Tap <strong>Add</strong> in the top-right corner.</li></ol>`;
  } else if (isAndroid) {
    body.innerHTML = `<strong>How to install on Android:</strong><ol style="margin:6px 0 0 18px;"><li>Tap the browser menu (<strong>&#8942;</strong> or <strong>&#8801;</strong>).</li><li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li><li>Confirm by tapping <strong>Install</strong>.</li></ol>`;
  } else {
    body.innerHTML = `<strong>How to install on Desktop (Chrome / Edge):</strong><ol style="margin:6px 0 0 18px;"><li>Click the <strong>Install icon</strong> (&#128187;+) on the right side of the address bar.</li><li>Or open browser menu (<strong>&#8942;</strong>) &rarr; <strong>Save and share</strong> / <strong>Apps</strong> &rarr; <strong>Install LITHIUM</strong>.</li></ol>`;
  }
  updateInstallButtonsVisibility();
  document.getElementById('installModal').classList.remove('hidden');
}
function closeInstallModal() { document.getElementById('installModal')?.classList.add('hidden'); }
async function copyAppLink(btn) {
  const url = window.location.href;
  try { await navigator.clipboard.writeText(url); } catch {
    const tmp = document.createElement('input'); tmp.value = url; document.body.appendChild(tmp); tmp.select(); document.execCommand('copy'); tmp.remove();
  }
  const old = btn.innerHTML; btn.innerHTML = '&#10004; Link Copied!'; setTimeout(() => { btn.innerHTML = old; }, 1800);
}

/* ==================== DEFAULT BUILT-IN STARTER MOCK ==================== */
const DEFAULT_MOCK = {
  id: "mock_builtin_dec4_2026", isBuiltIn: true,
  title: "Master Your Mind — Sample Editorial Mock #1", category: "SSC English (Editorial)",
  durationMinutes: 15, posMarks: 2, negMarks: 0.5,
  passages: [
    { id: "p_rc", title: "Reading Comprehension Passage (Q1–Q5)", isHtml: true, content: `<p><strong>Master your mind before it masters you</strong></p><p>Most of us speak with words and listen to them, but what are words? They are sounds that convey ideas, right? For example, when someone says “elephant,” it may immediately conjure in our minds an image of the animal we know as an elephant. However, to someone who does not speak English, the word will fail to bring any image to their mind. Hence, whether speaking or listening, it is of no use to get lost in words themselves; instead, we need to focus on the meanings behind them &amp; on the ideas they convey. Psychologists and behavioural experts say our mind is like a parachute, and it works best when it’s open.</p><p>It is also like a canvas upon which we can consciously create our life. The mind has tremendous power over our body, and it directs everything in our body. According to medical experts, 70 per cent of our diseases can be changed by changing the mind, because they originate from there.</p><p>If our mind is closed, it means we are holding on to something or wrapped up in a thought, image, idea, concept, or memory. On the other hand, an open mind is like a window with the curtains drawn back, so light can get in and go out. Remember! You have a mind, but you are not your mind. From the light of your consciousness, the faculty of mind emerges as the arena of creation.</p><p>The most common mistake is to lose yourself in what is on your mind, sometimes consciously or more often unconsciously, and develop a false sense of ‘I’ which, in simple words, is described as Ego. This is the moment when you cease to be a master of your mind. The feelings that arise from this mental state will always be uncomfortable and unnatural because you are acting against your true nature, which is free of attachment to anything in the mind. From the day we are born to the day we depart, 99 per cent of us will likely learn, practice, and perfect this mistake without realising it is the only reason we are ever unhappy, discontent, and not at peace.</p><p>You can clearly experience and see all of this in the practice of meditation and in the process of reflection and contemplation. If you contemplate and reflect a little more, if you meditate with some regularity, then you will start to see this as the root of all your emotional discomforts, the source of all your suffering, the origin of all your stress, which is in fact quite good though because it would give you a chance to do something and better yourself. But this doing is not between you and the world out there, not between you and other people; it’s actually between you and your mind. Thus, we must truly realise that our freedom and happiness are impossible until we stop living in our minds and losing ourselves in what is on our minds.</p>` },
    { id: "p_cloze", title: "Cloze Test Passage (Q21–Q25)", isHtml: true, content: `<p>Draupadi and the Pandavas are in the forest. Draupadi asks Yudhishthira why he is not angry about the situation the Pandavas find themselves in, said Kidambi Narayanan in a discourse. She points to Bhima and says, here is a man who deserves the best in life. Bhima once {{B1:(1) ___}} many rathas and lots of clothes. He has been humiliated in the Kaurava court and wants revenge. But he is patient and has not given way to his anger, because Yudhishthira does not approve of anger. She then points to Arjuna and compares him to Kartaviryarjuna. The latter had a thousand hands and could {{B2:(2) ___}} arrows using all of them. But what he did with a thousand hands, Arjuna could do with just two. In one shot, Arjuna could release 500 arrows. He had always been surrounded by horses and elephants. He just needs one ratha to conquer the world, and yet he is {{B3:(3) idle}} in the forest. She also points to Nakula and Sahadeva and asks if they deserve this fate. She cannot understand how Yudhishthira can be so calm.</p><p>Mahabali asked his grandfather Prahlada which was better — anger or patience? Prahlada said that if a person in a supervisory position was always patient, then his subordinates {{B4:(4) ___}} him for a ride. Nobody would respect him. Even his wife would treat him with disrespect. On the other hand, if a man was always angry, then everyone would keep away from him. He would be friendless. A man can be angry with thieves, but can he be angry with honest officers who work for the welfare of the kingdom?</p><p>However, the {{B5:(5) plight}} of the Pandavas can only be attributed to their fate. A character in Bhavabhuti's play <em>Uttara Rama Charita</em> talks about fate. He asks whether you can keep God from entering your house, if you close the front door. In the same way, you cannot keep out fate by shutting the door.</p>` }
  ],
  questions: [
    { section: "Reading Comprehension", passageId: "p_rc", text: 'Why does a spoken word like "elephant" fail to evoke any mental image for someone who does not speak English according to the first paragraph?', options: { A: "Because the human mind works best when kept open like a parachute or an uncurtained window letting light pass.", B: "Because seventy per cent of human diseases originate inside the mind and can be altered by changing mental patterns.", C: "Because losing oneself in mental contents creates a false ego that causes chronic unhappiness, discontent, and inner restlessness.", D: "Because words are merely acoustic symbols whose meanings depend on shared conceptual understanding rather than inherent power inside the sound itself." }, answer: "D", explanation: 'Words are sounds that convey ideas. "Elephant" brings an image only to someone who understands English.' },
    { section: "Reading Comprehension", passageId: "p_rc", text: 'Why does the author emphasize that "99 per cent of us will likely learn, practice, and perfect this mistake without realising it is the only reason we are ever unhappy, discontent, and not at peace" in the fourth paragraph?', options: { A: "To note that spoken words convey ideas effectively when speakers and listeners focus on underlying meanings rather than surface sounds.", B: "To illustrate that changing the human mind can alter seventy per cent of physical diseases originating within the mind.", C: "To show how deeply habitual unconscious ego identification is, explaining why most people overlook the inner source of their suffering.", D: "To point out that an open mind resembles a window with drawn curtains allowing awareness and light to flow freely." }, answer: "C", explanation: 'The 99% figure highlights how deeply habitual and unconscious ego identification is.' },
    { section: "Reading Comprehension", passageId: "p_rc", text: "Which phrase best captures the central subject of the passage?", options: { A: "How spoken terms evoke mental images among familiar listeners while failing to carry imagery for unfamiliar speakers", B: "How separating awareness from ego-driven mental attachment through reflection and meditation unlocks inner peace", C: "How mental states direct bodily functions and enable seventy per cent of physical illnesses to be altered", D: "How an open mind resembles an uncurtained window that allows light and awareness to pass freely" }, answer: "B", explanation: 'Option B captures the entire theme of overcoming ego-driven attachment through meditation and reflection.' },
    { section: "Reading Comprehension (Grammar)", passageId: "p_rc", text: 'Identify the correct passive voice form of the following sentence adapted from the passage:\n"Unconscious attachment creates a false ego in our minds, and regular meditation must reveal the hidden roots that cause emotional discomfort."', options: { A: "A false ego has been created in our minds by unconscious attachment, and the hidden roots that are caused by emotional discomfort must be revealed by regular meditation.", B: "A false ego is created in our minds by unconscious attachment, and the hidden roots that cause emotional discomfort must be revealed by regular meditation.", C: "A false ego is created in our minds by unconscious attachment, and the hidden roots that caused emotional discomfort must have been revealed by regular meditation.", D: "A false ego is created in our minds by unconscious attachment, and the hidden roots that causes emotional discomfort must be revealed by regular meditation." }, answer: "B", explanation: '"Creates" -> "is created"; "must reveal" -> "must be revealed"; "roots that cause" agrees with plural "roots".' },
    { section: "Reading Comprehension (Tone)", passageId: "p_rc", text: "The author's tone throughout the passage is best described as:", options: { A: "Analytical yet speculative", B: "Contemplative yet instructive", C: "Empathetic yet exploratory", D: "Earnest yet descriptive" }, answer: "B", explanation: 'Thoughtful reflection combined with direct guidance makes the tone contemplative yet instructive.' },
    { section: "Para-jumble", text: "Rearrange these five parts (1, 2, 3, 4, and 5) to form a meaningful, logical, and coherent paragraph:\n\n1. This photo was highly commended in the 2026 Nature Photographer of the Year competition.\n2. As the days grow shorter and chillier in the northern hemisphere, nature begins to show itself in all its wintry glory.\n3. Many images from the competition, including the overall title winner (shown below), featured dramatic shots of nature daubed in ice, frost and snow.\n4. Scroll down for a selection of eight more remarkable wintry shots from the competition.\n5. In the region of Ryazan, western Russia, a sika deer rests its head against the trunk of a pine tree in a moment of apparent contemplation.", options: { A: "5-2-1-3-4", B: "2-5-1-3-4", C: "1-2-5-3-4", D: "2-1-5-3-4" }, answer: "B", explanation: '2 introduces winter, 5 illustrates with the deer photo, 1 refers to "This photo", 3 expands on "the competition", 4 concludes.' },
    { section: "Vocabulary (Synonym)", text: "Select the most appropriate SYNONYM of the given word:\n\nIndigenous", options: { A: "Innate", B: "Ethnic", C: "Endemic", D: "Nomadic" }, answer: "C", explanation: '"Indigenous" means native/local, synonymous with "Endemic".' },
    { section: "Vocabulary (Synonym)", text: "Select the most appropriate SYNONYM of the given word:\n\nPrevail", options: { A: "Triumph", B: "Stifle", C: "Lag", D: "Hinder" }, answer: "A", explanation: '"Prevail" means to win or succeed, matching "Triumph".' },
    { section: "Idioms & Phrases", text: "Choose the correct meaning of the idiom given below:\n\nKnow the ropes", options: { A: "Understand procedures", B: "Be a sailor", C: "Learn to fight", D: "Fear nothing" }, answer: "A", explanation: '"Know the ropes" means to understand procedures and how things work.' },
    { section: "Vocabulary (Antonym)", text: "Select the most appropriate ANTONYM of the given word:\n\nPellucid", options: { A: "Limpid", B: "Transparent", C: "Murky", D: "Clear" }, answer: "C", explanation: '"Pellucid" means clear; its antonym is "Murky".' },
    { section: "Vocabulary (Antonym)", text: "Select the most appropriate ANTONYM of the given word:\n\nPlacate", options: { A: "Soothe", B: "Appease", C: "Infuriate", D: "Calm" }, answer: "C", explanation: '"Placate" means to calm; its antonym is "Infuriate".' },
    { section: "One-Word Substitution", text: 'What is the one-word substitute for:\n"A person who pretends to be knowledgeable or skilled but is actually a fraud."', options: { A: "Savant", B: "Virtuoso", C: "Charlatan", D: "Visionary" }, answer: "C", explanation: 'A "Charlatan" is a fraud pretending to be skilled.' },
    { section: "Spelling", text: "Identify the misspelt word.", options: { A: "Deliquesce", B: "Ennui", C: "Surreptious", D: "Halcyon" }, answer: "C", explanation: 'Correct spelling is "Surreptitious".' },
    { section: "Vocabulary / Spelling", text: "Choose the correctly spelt word that best completes the sentence meaningfully.\nHis ________ car blocked the main road for hours, causing a major traffic jam.", options: { A: "stationary", B: "stationery", C: "statuary", D: "statutory" }, answer: "A", explanation: '"Stationary" means unmoving/still.' },
    { section: "Active / Passive Voice", text: "Select the correct active voice of the given sentence.\nIt seems that great progress has been made by many developing nations.", options: { A: "It seemed that great progress has made many developing nations.", B: "It seems that great progress has made many developing nations.", C: "It seems that many developing nations have made great progress.", D: "It seemed that great progress has been made by many developing nations." }, answer: "C", explanation: '"Has been made by many developing nations" converts to "many developing nations have made great progress".' },
    { section: "Direct / Indirect Speech", text: "Choose the correct direct speech transformation of the sentence.\nDarci asked me if my father was at the office.", options: { A: 'Darci said, "Was your father at the office?"', B: 'Darci said, "Is your father at the office?"', C: 'Darci asked me, "Is your father at the office?"', D: 'Darci asked me, "Was your father at the office?"' }, answer: "C", explanation: '"asked me" stays, "if" drops, "my father" -> "your father", "was" -> "is".' },
    { section: "Fill in the Blank", text: "Select the most appropriate option to fill in the blank.\nDon’t leave the room ______ I am back.", options: { A: "until", B: "when", C: "while", D: "since" }, answer: "A", explanation: '"Until" means up to the time that I return.' },
    { section: "Sentence Improvement", isHtml: true, text: "Select the most appropriate option to substitute the <u>underlined</u> segment in the given sentence. If no substitution is required, select 'No substitution'.\n\nA deer is <u>likely to attack</u> by lions or tigers throughout its life.", options: { A: "subject to attack", B: "No substitution", C: "will be attacked", D: "going to attack" }, answer: "A", explanation: '"By lions or tigers" requires passive sense: "subject to attack".' },
    { section: "Error Spotting", text: "Find the part of the sentence that contains an error:\nNot only the students but also the faculty members was concerned about the accreditation results.", options: { A: "Not only the students", B: "but also the faculty members", C: "was concerned about", D: "the accreditation results." }, answer: "C", explanation: 'Verb agrees with nearer plural subject ("the faculty members"), so "were concerned about".' },
    { section: "Para-jumble (S1–S6)", text: "Rearrange the middle four parts (1, 2, 3, and 4) between S1 and S6 to form a coherent passage:\n\nS1. Kurseong is more than just a stopover on the way to Darjeeling.\n1. I settle into the restored colonial-era Manager’s Bungalow at the 155-year-old Singell Tea Estate, where my mornings begin with first flush Darjeeling tea, overlooking the Kurseong Hills.\n2. I am here to learn about the upcoming Ghum Winter Festival, which commemorates 27 years since the railway was inscribed on the UNESCO World Heritage List in December 1999.\n3. With the West Bengal Government giving in-principle approval to a proposed 21-km ropeway between Kurseong and Darjeeling, let us take a detour from the usual journey between the two hill towns and find out what makes Kurseong worth a longer stay.\n4. On clear days, I spot the tip of the Kanchenjunga, the world’s third-highest peak.\nS6. Kurseong Market leads me to its Railway Museum, a UNESCO World Heritage site that opened in 1881.", options: { A: "1-3-4-2", B: "3-1-4-2", C: "3-4-1-2", D: "4-3-1-2" }, answer: "B", explanation: 'S1 -> 3 -> 1 -> 4 -> 2 -> S6 forms the logical narrative.' },
    { section: "Cloze Test", passageId: "p_cloze", blankNum: 1, text: "Choose the correct tense for blank (1):", options: { A: "will possess", B: "has possessed", C: "possessed", D: "possesses" }, answer: "C", explanation: '"Once" refers to the past, requiring simple past "possessed".' },
    { section: "Cloze Test", passageId: "p_cloze", blankNum: 2, text: "Choose the correct verb form for blank (2):", options: { A: "shoot", B: "to shoot", C: "shooting", D: "shot" }, answer: "A", explanation: 'Modal "could" takes bare infinitive "shoot".' },
    { section: "Cloze Test (Vocabulary)", passageId: "p_cloze", blankNum: 3, text: "The word 'idle' (3) most nearly means:", options: { A: "Lazy by nature", B: "Hidden from enemies", C: "Revered as an image", D: "Without work or activity" }, answer: "D", explanation: 'Exiled in the forest, Arjuna sits without work or activity.' },
    { section: "Cloze Test", passageId: "p_cloze", blankNum: 4, text: "Choose the correct tense for blank (4):", options: { A: "had taken", B: "will take", C: "would take", D: "would have taken" }, answer: "C", explanation: 'Hypothetical conditional in reported speech pairs with "would take".' },
    { section: "Cloze Test (Vocabulary)", passageId: "p_cloze", blankNum: 5, text: "The word 'plight' (5) most nearly means:", options: { A: "Royal lineage", B: "Unfortunate condition", C: "Solemn pledge", D: "Hasty flight" }, answer: "B", explanation: '"Plight" means a difficult or unfortunate condition.' }
  ]
};

/* ==================== PER-USER DATA & HELPERS ==================== */
function loadData() {
  if (!currentUser) return;
  try {
    const s = JSON.parse(localStorage.getItem(userKey("mocks")) || "null");
    if (Array.isArray(s) && s.length) { mocks = s; if (!mocks.some(m => m.id === DEFAULT_MOCK.id)) mocks.unshift(DEFAULT_MOCK); }
    else { mocks = [structuredClone(DEFAULT_MOCK)]; saveMocks(); }
  } catch { mocks = [structuredClone(DEFAULT_MOCK)]; }
  try { historyList = JSON.parse(localStorage.getItem(userKey("history")) || "[]"); if (!Array.isArray(historyList)) historyList = []; } catch { historyList = []; }
  try { importantQs = JSON.parse(localStorage.getItem(userKey("imp")) || "[]"); if (!Array.isArray(importantQs)) importantQs = []; } catch { importantQs = []; }
  updateBadges();
  if (typeof loadPlaylistData === 'function') loadPlaylistData();
}
function saveMocks() { if (!currentUser) return; localStorage.setItem(userKey("mocks"), JSON.stringify(mocks)); updateBadges(); }
function saveHistory() { if (!currentUser) return; localStorage.setItem(userKey("history"), JSON.stringify(historyList)); updateBadges(); }
function saveImportantStorage() { if (!currentUser) return; localStorage.setItem(userKey("imp"), JSON.stringify(importantQs)); updateBadges(); }
function updateBadges() {
  ['navMocksCountBadge', 'homeStatMocks'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = mocks.length; });
  ['navImpCountBadge', 'homeStatImp'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = importantQs.length; });
  ['navHistCountBadge', 'homeStatAtt'].forEach(id => { const el = document.getElementById(id); if (el) el.textContent = historyList.length; });
}
function escapeHtml(str) { return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function formatPassageHtml(passage, activeBlankNum) {
  let html = passage.isHtml ? passage.content : escapeHtml(passage.content).split(/\n\s*\n/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  return html.replace(/\{\{B(\d+):([^}]+)\}\}/g, (_, num, label) => Number(num) === activeBlankNum ? `<span class="active-blank">${label}</span>` : `<strong>${label}</strong>`);
}
function formatDate(iso) { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }

/* ==================== IMPORTANT QUESTIONS ==================== */
function compressImageFile(file, maxDim = 1400, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) { if (w > h) { h = Math.round(h * (maxDim / w)); w = maxDim; } else { w = Math.round(w * (maxDim / h)); h = maxDim; } }
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image.")); };
    img.src = url;
  });
}

function openImpForm(presetType = 'mcq', editId = null) {
  editingImpId = editId;
  pendingImpFiles = { qImgData: null, aImgData: null, pdfBytes: null, pdfName: null, pdfPages: 0 };
  document.getElementById('impFormCard').classList.remove('hidden');
  ['impQImgStatus','impAImgStatus','impPdfStatus'].forEach(id => document.getElementById(id).textContent = '');
  ['impQImgInput','impAImgInput','impPdfInput'].forEach(id => { try { document.getElementById(id).value = ''; } catch {} });

  const subjSel = document.getElementById('impSubjectInput');
  if (editId) {
    const item = importantQs.find(q => q.id === editId); if (!item) return;
    document.getElementById('impFormHeading').textContent = "Edit Important Question";
    const subjVal = item.subject || 'Maths';
    if (!Array.from(subjSel.options).some(o => o.value === subjVal)) {
      const opt = document.createElement('option'); opt.value = subjVal; opt.textContent = subjVal;
      subjSel.appendChild(opt);
    }
    subjSel.value = subjVal;
    document.getElementById('impTypeInput').value = item.type || 'mcq';
    document.getElementById('impTagInput').value = item.tag || '';
    document.getElementById('impQTextInput').value = item.text || '';
    document.getElementById('impOptA').value = item.options?.A || ''; document.getElementById('impOptB').value = item.options?.B || '';
    document.getElementById('impOptC').value = item.options?.C || ''; document.getElementById('impOptD').value = item.options?.D || '';
    document.getElementById('impCorrectOpt').value = item.answer || 'A';
    document.getElementById('impDirectAnsInput').value = item.directAnswer || '';
    document.getElementById('impExpInput').value = item.explanation || '';
    if (item.qImgId) document.getElementById('impQImgStatus').textContent = "Existing question image kept (select new to replace).";
    if (item.aImgId) document.getElementById('impAImgStatus').textContent = "Existing answer image kept.";
    if (item.pdfId) document.getElementById('impPdfStatus').textContent = `Existing PDF: ${item.pdfName || 'Document'}`;
  } else {
    document.getElementById('impFormHeading').textContent = presetType === 'image' ? "Add Important Question Image" : (presetType === 'pdf' ? "Add Important Questions via PDF" : "Add Important Question");
    subjSel.value = 'Maths'; document.getElementById('impTypeInput').value = presetType;
    ['impTagInput','impQTextInput','impOptA','impOptB','impOptC','impOptD','impDirectAnsInput','impExpInput'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('impCorrectOpt').value = 'A';
  }
  toggleImpTypeFields();
  document.getElementById('impFormCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
function closeImpForm() { document.getElementById('impFormCard').classList.add('hidden'); editingImpId = null; }
function toggleImpTypeFields() {
  const t = document.getElementById('impTypeInput').value;
  document.getElementById('impImagePanel').classList.toggle('hidden', t !== 'image');
  document.getElementById('impPdfPanel').classList.toggle('hidden', t !== 'pdf');
  document.getElementById('impMcqOptionsBox').classList.toggle('hidden', t !== 'mcq');
  document.getElementById('impDirectAnsBox').classList.toggle('hidden', t === 'mcq');
  document.getElementById('impQTextLabel').textContent = t === 'image' ? 'Caption / Question Title (Optional)' : (t === 'pdf' ? 'PDF Title / Notes (Optional)' : 'Question / Concept *');
}
async function previewImpFile(event, slot) {
  const file = event.target.files?.[0]; if (!file) return;
  const st = document.getElementById(slot === 'qImg' ? 'impQImgStatus' : 'impAImgStatus'); st.textContent = "Optimizing image...";
  try {
    const dataUrl = await compressImageFile(file);
    if (slot === 'qImg') pendingImpFiles.qImgData = dataUrl; else pendingImpFiles.aImgData = dataUrl;
    st.textContent = `✓ Ready (${file.name})`;
  } catch (err) { st.textContent = "Error: " + err.message; }
}
async function handleImpPdfSelect(event) {
  const file = event.target.files?.[0]; if (!file) return;
  const st = document.getElementById('impPdfStatus'); st.textContent = `Loading "${file.name}"...`;
  try {
    const bytes = await readFileAsUint8Array(file);
    if (!String.fromCharCode(...bytes.slice(0, 5)).startsWith("%PDF")) throw new Error("Not a valid PDF file.");
    pendingImpFiles.pdfBytes = bytes; pendingImpFiles.pdfName = file.name;
    if (!document.getElementById('impQTextInput').value.trim()) document.getElementById('impQTextInput').value = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ');
    st.textContent = `✓ PDF Loaded (${file.name}, ${(bytes.length / 1024).toFixed(0)} KB)`;
  } catch (err) { st.textContent = "Error: " + err.message; }
}
async function handleBatchImpImages(event) {
  const files = Array.from(event.target.files || []); if (!files.length) return;
  const subj = prompt(`Add ${files.length} image(s) to Important Questions.\nEnter Subject (Maths, English, Reasoning, GS / GK):`, "Maths") || "Maths";
  for (const f of files) {
    try {
      const dataUrl = await compressImageFile(f);
      const qImgId = `img_${Date.now()}_${Math.random().toString(36).slice(2,6)}`;
      await saveMediaFile(qImgId, { dataUrl, mimeType: 'image/jpeg', name: f.name });
      importantQs.unshift({ id: `imp_${Date.now()}_${Math.random().toString(36).slice(2,6)}`, subject: subj.trim() || 'Maths', type: 'image', tag: 'Screenshot', text: f.name.replace(/\.[^.]+$/, ''), qImgId, directAnswer: '', explanation: '', savedAt: new Date().toISOString() });
    } catch {}
  }
  saveImportantStorage(); renderImportantQuestions(); event.target.value = '';
  alert(`Added ${files.length} image question(s) to Important Qs!`);
}
async function saveImportantQuestion() {
  const subject = document.getElementById('impSubjectInput').value, type = document.getElementById('impTypeInput').value;
  const tag = document.getElementById('impTagInput').value.trim(), text = document.getElementById('impQTextInput').value.trim(), explanation = document.getElementById('impExpInput').value.trim();

  if (type === 'pdf') {
    const mode = document.getElementById('impPdfModeSelect').value, existingItem = editingImpId ? importantQs.find(q => q.id === editingImpId) : null;
    if (!pendingImpFiles.pdfBytes && !existingItem?.pdfId) return alert("Please select a PDF file.");
    if (mode === 'extract' && pendingImpFiles.pdfBytes) {
      try {
        const lines = await extractTextFromPdfBytes(pendingImpFiles.pdfBytes, 'en');
        const parsed = parseMockFromLines(lines, pendingImpFiles.pdfName || 'PDF');
        if (!parsed.questions.length) {
          if (!confirm("No questions detected in this PDF (it may be scanned images). Save as an in-app PDF document instead?")) return;
        } else {
          parsed.questions.slice().reverse().forEach(q => {
            importantQs.unshift({ id: `imp_${Date.now()}_${Math.random().toString(36).slice(2,6)}`, subject, type: 'mcq', tag: tag || pendingImpFiles.pdfName, text: q.text, options: q.options, answer: q.answer, explanation: q.explanation, savedAt: new Date().toISOString() });
          });
          saveImportantStorage(); closeImpForm(); renderImportantQuestions();
          alert(`Extracted ${parsed.questions.length} Important Questions from PDF!`); return;
        }
      } catch (err) { alert("Could not extract text: " + err.message + "\nSaving PDF as readable document instead."); }
    }
    let pdfId = existingItem?.pdfId || null, pdfName = existingItem?.pdfName || pendingImpFiles.pdfName;
    if (pendingImpFiles.pdfBytes) {
      if (existingItem?.pdfId) await deleteMediaFile(existingItem.pdfId);
      pdfId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2,6)}`;
      await saveMediaFile(pdfId, { bytes: Array.from(pendingImpFiles.pdfBytes), mimeType: 'application/pdf', name: pdfName });
    }
    upsertImportantItem({ id: editingImpId || `imp_${Date.now()}`, subject, type: 'pdf', tag, text: text || pdfName || 'Important PDF Document', pdfId, pdfName, directAnswer: document.getElementById('impDirectAnsInput').value.trim(), explanation, savedAt: new Date().toISOString() });
    return;
  }
  if (type === 'image') {
    const existingItem = editingImpId ? importantQs.find(q => q.id === editingImpId) : null;
    if (!pendingImpFiles.qImgData && !existingItem?.qImgId) return alert("Please upload a Question Image.");
    let qImgId = existingItem?.qImgId || null, aImgId = existingItem?.aImgId || null;
    if (pendingImpFiles.qImgData) { if (existingItem?.qImgId) await deleteMediaFile(existingItem.qImgId); qImgId = `img_${Date.now()}_${Math.random().toString(36).slice(2,6)}`; await saveMediaFile(qImgId, { dataUrl: pendingImpFiles.qImgData, mimeType: 'image/jpeg' }); }
    if (pendingImpFiles.aImgData) { if (existingItem?.aImgId) await deleteMediaFile(existingItem.aImgId); aImgId = `aimg_${Date.now()}_${Math.random().toString(36).slice(2,6)}`; await saveMediaFile(aImgId, { dataUrl: pendingImpFiles.aImgData, mimeType: 'image/jpeg' }); }
    upsertImportantItem({ id: editingImpId || `imp_${Date.now()}`, subject, type: 'image', tag, text: text || 'Image Question', qImgId, aImgId, directAnswer: document.getElementById('impDirectAnsInput').value.trim(), explanation, savedAt: new Date().toISOString() });
    return;
  }
  if (!text) return alert("Enter question or concept.");
  let item = { id: editingImpId || `imp_${Date.now()}`, subject, type, tag, text, explanation, savedAt: new Date().toISOString() };
  if (type === 'mcq') {
    const A = document.getElementById('impOptA').value.trim(), B = document.getElementById('impOptB').value.trim(), C = document.getElementById('impOptC').value.trim(), D = document.getElementById('impOptD').value.trim();
    if (!A || !B || !C || !D) return alert("Fill all 4 options A–D.");
    item.options = { A, B, C, D }; item.answer = document.getElementById('impCorrectOpt').value;
  } else item.directAnswer = document.getElementById('impDirectAnsInput').value.trim();
  upsertImportantItem(item);
}
function upsertImportantItem(item) {
  if (editingImpId) { const i = importantQs.findIndex(q => q.id === editingImpId); if (i >= 0) importantQs[i] = item; else importantQs.unshift(item); }
  else importantQs.unshift(item);
  saveImportantStorage(); closeImpForm(); renderImportantQuestions();
}
function toggleAllImpAnswers() { showAllImpAns = !showAllImpAns; renderImportantQuestions(); }
function toggleSingleImpAns(id) { document.getElementById(`impAns_${id}`)?.classList.toggle('hidden'); }
async function deleteImportantQ(id) {
  if (!confirm("Remove this item from Important Qs?")) return;
  const item = importantQs.find(q => q.id === id);
  if (item) { if (item.qImgId) await deleteMediaFile(item.qImgId); if (item.aImgId) await deleteMediaFile(item.aImgId); if (item.pdfId) await deleteMediaFile(item.pdfId); }
  importantQs = importantQs.filter(q => q.id !== id); saveImportantStorage(); renderImportantQuestions();
}
async function renderImportantQuestions() {
  const search = document.getElementById('impSearchInput').value.trim().toLowerCase(), subj = document.getElementById('impSubjectFilter').value, fmt = document.getElementById('impFormatFilter').value;
  const filtered = importantQs.filter(q => (subj === 'ALL' || q.subject === subj) && (fmt === 'ALL' || (q.type || 'mcq') === fmt) && (!search || q.text.toLowerCase().includes(search) || (q.tag || '').toLowerCase().includes(search) || (q.pdfName || '').toLowerCase().includes(search) || (q.explanation || '').toLowerCase().includes(search)));
  const list = document.getElementById('importantList');
  if (!filtered.length) { list.innerHTML = `<div class="card empty-state">No important questions yet. Add Text/MCQs, <strong>Images</strong>, or <strong>PDFs</strong> above!</div>`; return; }

  list.innerHTML = filtered.map((q, i) => {
    const optsHtml = q.type === 'mcq' && q.options ? ['A','B','C','D'].map(k => `<div style="font-size:0.88rem; margin-top:4px; color:#334155;"><strong>${k}.</strong> ${fmtMath(q.options[k])}</div>`).join('') : '';
    const ansDisplay = q.type === 'mcq' ? `Option ${q.answer}: ${fmtMath(q.options?.[q.answer] || '')}` : fmtMath(q.directAnswer || '');
    const mediaBadge = q.type === 'image' ? `<span class="media-type-badge">&#128444; Image</span>` : (q.type === 'pdf' ? `<span class="media-type-badge">&#128196; PDF</span>` : '');
    const imgPlaceholder = q.qImgId ? `<img id="thumb_${q.id}_q" class="imp-img-thumb" alt="Question Image" onclick="openImgLightboxById('${q.qImgId}', '${q.id}')" />` : '';
    const aImgPlaceholder = q.aImgId ? `<img id="thumb_${q.id}_a" class="imp-img-thumb" style="margin-top:8px;" alt="Answer Image" onclick="openImgLightboxById('${q.aImgId}', '${q.id}', true)" />` : '';
    const pdfBox = q.type === 'pdf' && q.pdfId ? `<div class="imp-pdf-box"><div><strong style="color:#0f766e;">&#128196; ${escapeHtml(q.pdfName || 'Important.pdf')}</strong><div style="font-size:0.78rem; color:var(--muted);">Stored safely in app storage</div></div><button class="btn btn-primary btn-sm" onclick="openImpPdfReader('${q.pdfId}', '${q.id}')">Open PDF Inside App</button></div>` : '';
    return `<div class="imp-card"><div class="imp-head"><div style="display:flex; gap:7px; align-items:center; flex-wrap:wrap;"><span class="subj-badge">${escapeHtml(q.subject)}</span>${mediaBadge}${q.tag ? `<span class="cat-pill" style="margin-bottom:0;">${escapeHtml(q.tag)}</span>` : ''}<span style="font-size:0.75rem; color:var(--muted);">${formatDate(q.savedAt)}</span></div><div style="display:flex; gap:6px; flex-wrap:wrap;"><button class="btn btn-outline btn-sm" onclick="toggleSingleImpAns('${q.id}')">Show/Hide Ans</button><button class="btn btn-outline btn-sm" onclick="openImpForm('${q.type || 'mcq'}', '${q.id}')">Edit</button><button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteImportantQ('${q.id}')">Delete</button></div></div><div style="font-weight:600; white-space:pre-line; margin-bottom:4px;">${i + 1}. ${q.isHtml ? q.text : fmtMath(q.text)}</div>${imgPlaceholder}${pdfBox}${optsHtml}<div id="impAns_${q.id}" class="imp-answer-box ${showAllImpAns ? '' : 'hidden'}">${ansDisplay ? `<div><strong>Answer:</strong> ${ansDisplay}</div>` : ''}${q.explanation ? `<div style="margin-top:4px; color:#1e293b;"><strong>Trick / Notes:</strong> ${fmtMath(q.explanation)}</div>` : ''}${aImgPlaceholder}${!ansDisplay && !q.explanation && !q.aImgId ? '<span style="color:var(--muted);">No answer/notes added yet (tap Edit to add).</span>' : ''}</div></div>`;
  }).join('');

  for (const q of filtered) {
    if (q.qImgId) { const rec = await getMediaFile(q.qImgId), el = document.getElementById(`thumb_${q.id}_q`); if (rec?.dataUrl && el) el.src = rec.dataUrl; }
    if (q.aImgId) { const rec = await getMediaFile(q.aImgId), el = document.getElementById(`thumb_${q.id}_a`); if (rec?.dataUrl && el) el.src = rec.dataUrl; }
  }
}

async function openImgLightboxById(fileId, impId, isSolution = false) {
  const rec = await getMediaFile(fileId); if (!rec?.dataUrl) return alert("Image not found in storage.");
  const item = importantQs.find(q => q.id === impId);
  document.getElementById('lightboxTitle').textContent = isSolution ? 'Solution Image' : (item?.text || 'Image Preview');
  document.getElementById('lightboxImg').src = rec.dataUrl;
  document.getElementById('imgLightbox').classList.remove('hidden');
}
function closeImgLightbox() { document.getElementById('imgLightbox').classList.add('hidden'); }

/* ==================== IN-APP PDF READER ==================== */
async function openImpPdfReader(pdfId, impId) {
  const rec = await getMediaFile(pdfId); if (!rec?.bytes) return alert("PDF data not found.");
  const item = importantQs.find(q => q.id === impId), bytes = new Uint8Array(rec.bytes);
  try {
    const doc = await loadPdfDocumentRobust(bytes);
    activePdfReader = { doc, page: 1, scale: 1.35, bytes, name: rec.name || item?.pdfName || item?.text || 'Important.pdf' };
    document.getElementById('pdfReaderTitle').textContent = activePdfReader.name;
    document.getElementById('pdfReaderModal').classList.remove('hidden');
    await renderPdfReaderPage();
  } catch (err) { alert("Could not open PDF: " + err.message); }
}
async function renderPdfReaderPage() {
  const { doc, page, scale } = activePdfReader; if (!doc) return;
  document.getElementById('pdfReaderPageLabel').textContent = `Page ${page} / ${doc.numPages}`;
  const pdfPage = await doc.getPage(page), viewport = pdfPage.getViewport({ scale }), canvas = document.getElementById('pdfReaderCanvas');
  canvas.width = viewport.width; canvas.height = viewport.height;
  await pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
}
function pdfReaderPrev() { if (activePdfReader.doc && activePdfReader.page > 1) { activePdfReader.page--; renderPdfReaderPage(); } }
function pdfReaderNext() { if (activePdfReader.doc && activePdfReader.page < activePdfReader.doc.numPages) { activePdfReader.page++; renderPdfReaderPage(); } }
function pdfReaderZoom(d) { if (activePdfReader.doc) { activePdfReader.scale = Math.min(3, Math.max(0.6, activePdfReader.scale + d)); renderPdfReaderPage(); } }
function downloadActiveImpPdf() {
  if (!activePdfReader.bytes) return;
  const url = URL.createObjectURL(new Blob([activePdfReader.bytes], { type: 'application/pdf' })), a = document.createElement('a');
  a.href = url; a.download = activePdfReader.name; a.click(); URL.revokeObjectURL(url);
}
function closePdfReader() { document.getElementById('pdfReaderModal').classList.add('hidden'); activePdfReader.doc = null; }

/* ==================== BOOKMARKING & PRACTICE ==================== */
function isQuestionBookmarked(t) { return importantQs.some(iq => iq.text.trim() === String(t).trim()); }
function toggleExamQuestionImportant() { toggleBookmarkObject(examState.mock.questions[examState.currentQ], examState.mock.title); updateExamBookmarkBtn(); }
function toggleReviewQuestionImportant(idx) { toggleBookmarkObject(activeReviewRecord.questionsSnapshot[idx], activeReviewRecord.mockTitle); renderReviewQuestions(document.querySelector('#view-review .filter-btn.active')?.dataset?.filter || 'all'); }
function toggleBookmarkObject(q, sourceTitle) {
  const idx = importantQs.findIndex(iq => iq.text.trim() === String(q.text).trim());
  if (idx >= 0) importantQs.splice(idx, 1);
  else importantQs.unshift({ id: `imp_${Date.now()}_${Math.random().toString(36).slice(2,6)}`, subject: /math|quant|trig|geom|alg/i.test(q.section) ? 'Maths' : (/reason/i.test(q.section) ? 'Reasoning' : 'English'), type: 'mcq', tag: q.section || sourceTitle, text: q.text, isHtml: !!q.isHtml, options: structuredClone(q.options), answer: q.answer, explanation: q.explanation || '', savedAt: new Date().toISOString() });
  saveImportantStorage();
}
function updateExamBookmarkBtn() {
  const btn = document.getElementById('examBookmarkBtn'); if (!examState.mock) return;
  const saved = isQuestionBookmarked(examState.mock.questions[examState.currentQ].text);
  btn.innerHTML = saved ? '&#11088; Saved Imp.' : '&#9734; Save Imp.';
  btn.className = saved ? 'btn btn-amber btn-sm' : 'btn btn-outline btn-sm';
}
function practiceImportantAsMock() {
  const mcqList = importantQs.filter(q => q.type === 'mcq' && q.options);
  if (!mcqList.length) return alert("Add at least 1 4-option Text MCQ in Important Questions first!");
  const mini = { id: `mock_imp_practice`, isBuiltIn: false, title: `Important Questions Revision (${mcqList.length} Qs)`, category: "Important Qs Practice", durationMinutes: Math.max(5, Math.ceil(mcqList.length * 0.7)), posMarks: 2, negMarks: 0.5, passages: [], questions: mcqList.map(iq => ({ section: `${iq.subject}${iq.tag ? ' • ' + iq.tag : ''}`, text: iq.text, isHtml: !!iq.isHtml, options: structuredClone(iq.options), answer: iq.answer, explanation: iq.explanation || '' })) };
  examState.mock = mini;
  document.getElementById('instCategory').textContent = mini.category; document.getElementById('instTitle').textContent = mini.title;
  document.getElementById('instQCount').textContent = mini.questions.length; document.getElementById('instDuration').textContent = `${mini.durationMinutes} Min`;
  document.getElementById('instMaxMarks').textContent = mini.questions.length * 2; document.getElementById('instMarking').textContent = `+2 / -0.5`;
  switchView('instructions');
}

/* ==================== NAVIGATION & LIBRARY ==================== */
const VIEWS = ['auth', 'home', 'library', 'important', 'builder', 'history', 'install', 'instructions', 'exam', 'review', 'playlist', 'news', 'ai', 'criclive', 'linguist', 'map'];
function switchView(viewName) {
  if (!currentUser && viewName !== 'auth') viewName = 'auth';
  document.querySelectorAll('section[id^="view-"], main[id^="view-"]').forEach(el => el.classList.add('hidden'));
  VIEWS.forEach(v => document.getElementById(`view-${v}`)?.classList.add('hidden'));
  document.getElementById(`view-${viewName}`)?.classList.remove('hidden');

  const inExam = viewName === 'exam', loggedIn = !!currentUser && viewName !== 'auth';
  document.body.classList.toggle('exam-mode', inExam);
  document.getElementById('mainMenuBtn').classList.toggle('hidden', inExam || !loggedIn);
  document.getElementById('examTopControls').classList.toggle('hidden', !inExam);
  document.getElementById('drawerToggleBtn').classList.toggle('hidden', !inExam);
  updateInstallButtonsVisibility();
  document.querySelectorAll('.side-nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.view === viewName));

  if (viewName === 'ai' && typeof initLithiumAiView === 'function') initLithiumAiView();
  if (viewName === 'criclive' && typeof initCricliveView === 'function') initCricliveView();
  if (viewName === 'linguist' && typeof initLinguistView === 'function') initLinguistView();
  if (viewName !== 'criclive' && typeof pauseCricliveAutoRefresh === 'function') pauseCricliveAutoRefresh();
  if (viewName === 'library') renderLibrary();
  if (viewName === 'important') renderImportantQuestions();
  if (viewName === 'history') renderHistory();
  if (viewName === 'playlist' && typeof renderPlaylistView === 'function') renderPlaylistView();
  if (viewName === 'news' && typeof initNewsView === 'function') initNewsView();
  if (viewName === 'map' && typeof initMapView === 'function') initMapView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderLibrary() {
  const search = document.getElementById('searchMocksInput').value.trim().toLowerCase(), catFilter = document.getElementById('categoryFilter').value;
  const cats = Array.from(new Set(mocks.map(m => m.category || 'General')));
  const catSelect = document.getElementById('categoryFilter'), prev = catSelect.value;
  catSelect.innerHTML = `<option value="ALL">All Categories</option>` + cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  if (cats.includes(prev)) catSelect.value = prev;

  const filtered = mocks.filter(m => (catFilter === 'ALL' || (m.category || 'General') === catFilter) && (!search || m.title.toLowerCase().includes(search) || (m.category || '').toLowerCase().includes(search)));
  const grid = document.getElementById('mocksGrid');
  if (!filtered.length) { grid.innerHTML = `<div class="card empty-state" style="grid-column:1/-1;">No mocks found.</div>`; return; }

  grid.innerHTML = '';
  filtered.forEach((mock, idx) => {
    const attempts = historyList.filter(h => h.mockId === mock.id), maxScore = Number((mock.questions.length * mock.posMarks).toFixed(2)), bestScore = attempts.length ? Math.max(...attempts.map(a => a.score)) : null;
    const card = document.createElement('div'); card.className = 'mock-card'; card.style.animationDelay = `${Math.min(idx * 0.05, 0.3)}s`;
    card.innerHTML = `<div><span class="cat-pill">${escapeHtml(mock.category || 'SSC English')}</span><div class="mock-title">${escapeHtml(mock.title)}</div><div class="mock-meta"><span>${mock.questions.length} Qs</span><span>• ${mock.durationMinutes} Mins</span><span>• +${mock.posMarks} / -${mock.negMarks}</span></div><div class="mock-stats-strip"><span>Attended: <strong>${attempts.length}</strong></span><span>Best: <strong>${bestScore !== null ? `${bestScore} / ${maxScore}` : 'Not attempted'}</strong></span></div></div><div class="mock-actions"><button class="btn btn-primary" style="flex:1;" onclick="prepareExam('${mock.id}')">Attend Mock</button><button class="btn btn-teal btn-sm" onclick="exportMockAsPdfById('${mock.id}')">&#128196; PDF</button><button class="btn btn-outline btn-sm" onclick="editMock('${mock.id}')">Edit</button>${mock.isBuiltIn ? '' : `<button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteMock('${mock.id}')">Delete</button>`}</div>`;
    grid.appendChild(card);
  });
}
function deleteMock(id) { if (confirm("Delete this mock?")) { mocks = mocks.filter(m => m.id !== id); saveMocks(); renderLibrary(); } }

/* ==================== BUILDER ==================== */
function switchBuilderMode(mode) {
  document.getElementById('builderPdfPane').classList.toggle('hidden', mode !== 'pdf');
  document.getElementById('builderVisualPane').classList.toggle('hidden', mode !== 'visual');
  document.getElementById('builderJsonPane').classList.toggle('hidden', mode !== 'json');
  document.getElementById('tabPdfBuilder').className = mode === 'pdf' ? 'btn btn-primary' : 'btn btn-outline';
  document.getElementById('tabVisualBuilder').className = mode === 'visual' ? 'btn btn-primary' : 'btn btn-outline';
  document.getElementById('tabJsonImport').className = mode === 'json' ? 'btn btn-primary' : 'btn btn-outline';
}
function openPdfImporter() { switchBuilderMode('pdf'); switchView('builder'); }
function openNewMockBuilder() {
  builderState = { editingId: null, passages: [], questions: [], editingQuestionIdx: null };
  document.getElementById('builderHeading').textContent = 'Create New Mock Test';
  document.getElementById('mTitle').value = ''; document.getElementById('mCategory').value = 'SSC English (Editorial)';
  document.getElementById('mDuration').value = 15; document.getElementById('mPosMarks').value = 2; document.getElementById('mNegMarks').value = 0.5;
  document.getElementById('mTargetQCount').value = 25;
  togglePassageForm(false); closeQuestionForm(); renderBuilderLists(); switchBuilderMode('visual'); switchView('builder');
}
function editMock(id) {
  const target = mocks.find(m => m.id === id); if (!target) return;
  const clone = structuredClone(target);
  builderState = { editingId: target.isBuiltIn ? null : target.id, passages: clone.passages || [], questions: clone.questions || [], editingQuestionIdx: null };
  document.getElementById('builderHeading').textContent = target.isBuiltIn ? `Clone & Edit: ${target.title}` : `Edit: ${target.title}`;
  document.getElementById('mTitle').value = target.isBuiltIn ? `${target.title} (Copy)` : target.title;
  document.getElementById('mCategory').value = target.category || 'SSC English';
  document.getElementById('mDuration').value = target.durationMinutes; document.getElementById('mPosMarks').value = target.posMarks; document.getElementById('mNegMarks').value = target.negMarks;
  document.getElementById('mTargetQCount').value = builderState.questions.length || 1;
  togglePassageForm(false); closeQuestionForm(); renderBuilderLists(); switchBuilderMode('visual'); switchView('builder');
}
function updateBuilderMaxMarks() {
  const pos = Math.max(0.5, parseFloat(document.getElementById('mPosMarks')?.value) || 2);
  const badge = document.getElementById('builderMaxMarksBadge');
  if (badge) badge.textContent = `Max Marks: ${Number((builderState.questions.length * pos).toFixed(2))} (${builderState.questions.length} Qs)`;
}
function applyBuilderTargetQCount() {
  const target = Math.min(200, Math.max(1, parseInt(document.getElementById('mTargetQCount').value, 10) || 1)), cur = builderState.questions.length;
  if (target === cur) return;
  if (target < cur) {
    if (!confirm(`Trim questions from ${cur} down to ${target}? Extra questions at the end will be removed.`)) return;
    closeQuestionForm();
    builderState.questions = builderState.questions.slice(0, target);
  } else {
    for (let i = 0; i < target - cur; i++) builderState.questions.push({ section: 'General', passageId: '', text: `Question ${cur + i + 1} (Tap Edit to fill in)`, options: { A: 'Option A', B: 'Option B', C: 'Option C', D: 'Option D' }, answer: 'A', explanation: '' });
  }
  renderBuilderLists();
}
function togglePassageForm(f) { const b = document.getElementById('passageFormBox'); const show = f !== undefined ? f : b.classList.contains('hidden'); b.classList.toggle('hidden', !show); if (show) { document.getElementById('pTitleInput').value = ''; document.getElementById('pBodyInput').value = ''; } }
function savePassageToBuilder() {
  const t = document.getElementById('pTitleInput').value.trim(), c = document.getElementById('pBodyInput').value.trim();
  if (!t || !c) return alert("Enter passage title and text.");
  builderState.passages.push({ id: `p_${Date.now()}`, title: t, content: c, isHtml: false }); togglePassageForm(false); renderBuilderLists();
}
function removePassageFromBuilder(pid) { builderState.passages = builderState.passages.filter(p => p.id !== pid); builderState.questions.forEach(q => { if (q.passageId === pid) q.passageId = ''; }); renderBuilderLists(); }
function openQuestionForm(editIdx = null) {
  builderState.editingQuestionIdx = editIdx;
  const box = document.getElementById('questionFormBox'); box.classList.remove('hidden');
  const pSelect = document.getElementById('qPassageSelect');
  pSelect.innerHTML = `<option value="">None (Standalone)</option>` + builderState.passages.map(p => `<option value="${p.id}">${escapeHtml(p.title)}</option>`).join('');
  if (editIdx !== null) {
    const q = builderState.questions[editIdx];
    document.getElementById('qFormHeading').textContent = `Edit Q#${editIdx + 1}`;
    document.getElementById('qSectionInput').value = q.section || 'General English'; pSelect.value = q.passageId || '';
    document.getElementById('qTextInput').value = q.text; document.getElementById('qOptA').value = q.options.A; document.getElementById('qOptB').value = q.options.B;
    document.getElementById('qOptC').value = q.options.C; document.getElementById('qOptD').value = q.options.D;
    document.getElementById('qCorrectSelect').value = q.answer; document.getElementById('qExpInput').value = q.explanation || '';
  } else {
    document.getElementById('qFormHeading').textContent = `Add Q#${builderState.questions.length + 1}`;
    document.getElementById('qSectionInput').value = 'General English'; pSelect.value = '';
    ['qTextInput','qOptA','qOptB','qOptC','qOptD','qExpInput'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('qCorrectSelect').value = 'A';
  }
}
function closeQuestionForm() { document.getElementById('questionFormBox').classList.add('hidden'); builderState.editingQuestionIdx = null; }
function saveQuestionToBuilder() {
  const text = document.getElementById('qTextInput').value.trim(), A = document.getElementById('qOptA').value.trim(), B = document.getElementById('qOptB').value.trim(), C = document.getElementById('qOptC').value.trim(), D = document.getElementById('qOptD').value.trim();
  if (!text || !A || !B || !C || !D) return alert("Fill in question text and all 4 options.");
  const qObj = { section: document.getElementById('qSectionInput').value.trim() || 'General English', passageId: document.getElementById('qPassageSelect').value || '', text, options: { A, B, C, D }, answer: document.getElementById('qCorrectSelect').value, explanation: document.getElementById('qExpInput').value.trim() || 'No explanation provided.' };
  if (builderState.editingQuestionIdx !== null) builderState.questions[builderState.editingQuestionIdx] = qObj; else builderState.questions.push(qObj);
  closeQuestionForm(); renderBuilderLists();
}
function removeQuestionFromBuilder(idx) { closeQuestionForm(); builderState.questions.splice(idx, 1); renderBuilderLists(); }
function renderBuilderLists() {
  const pList = document.getElementById('builderPassagesList');
  pList.innerHTML = !builderState.passages.length ? `<p style="font-size:0.84rem; color:var(--muted);">No passages added.</p>` : builderState.passages.map(p => `<div class="item-box"><div class="item-box-head"><strong>${escapeHtml(p.title)}</strong><button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="removePassageFromBuilder('${p.id}')">Remove</button></div><div style="font-size:0.82rem; color:var(--muted);">${escapeHtml(p.content).slice(0,150)}...</div></div>`).join('');
  document.getElementById('builderQCount').textContent = builderState.questions.length;
  const tInput = document.getElementById('mTargetQCount'); if (tInput && builderState.questions.length) tInput.value = builderState.questions.length;
  updateBuilderMaxMarks();
  const qList = document.getElementById('builderQuestionsList');
  qList.innerHTML = !builderState.questions.length ? `<p style="font-size:0.86rem; color:var(--muted);">No questions added yet.</p>` : builderState.questions.map((q, idx) => `<div class="item-box"><div class="item-box-head"><strong>Q${idx+1}. <span style="font-weight:500; color:var(--muted); font-size:0.82rem;">(${escapeHtml(q.section)} • Ans: ${q.answer})</span></strong><div style="display:flex; gap:6px;"><button class="btn btn-outline btn-sm" onclick="openQuestionForm(${idx})">Edit</button><button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="removeQuestionFromBuilder(${idx})">Remove</button></div></div><div style="font-size:0.88rem;">${escapeHtml(q.text).slice(0,130)}...</div></div>`).join('');
}
function saveMockFromBuilder() {
  const title = document.getElementById('mTitle').value.trim(); if (!title) return alert("Enter Mock Title.");
  if (!builderState.questions.length) return alert("Add at least 1 question.");
  const newMock = { id: builderState.editingId || `mock_${Date.now()}`, isBuiltIn: false, title, category: document.getElementById('mCategory').value.trim() || 'SSC English', durationMinutes: Math.max(1, parseInt(document.getElementById('mDuration').value, 10) || 15), posMarks: Math.max(0.5, parseFloat(document.getElementById('mPosMarks').value) || 2), negMarks: Math.max(0, parseFloat(document.getElementById('mNegMarks').value) || 0), passages: builderState.passages, questions: builderState.questions };
  if (builderState.editingId) { const i = mocks.findIndex(m => m.id === builderState.editingId); if (i >= 0) mocks[i] = newMock; else mocks.unshift(newMock); } else mocks.unshift(newMock);
  saveMocks(); alert("Mock saved!"); switchView('library');
}
function loadSampleJsonTemplate() {
  document.getElementById('jsonImportArea').value = JSON.stringify({ title: "SSC English Mock #2", category: "SSC English", durationMinutes: 15, posMarks: 2, negMarks: 0.5, passages: [{ id: "p1", title: "Passage", content: "Paragraph 1.\n\nParagraph 2." }], questions: [{ section: "RC", passageId: "p1", text: "Question?", options: { A: "A1", B: "B1", C: "C1", D: "D1" }, answer: "A", explanation: "Reason." }] }, null, 2);
}
function importMockFromJson() {
  try {
    const parsed = JSON.parse(document.getElementById('jsonImportArea').value.trim());
    if (!parsed.title || !Array.isArray(parsed.questions) || !parsed.questions.length) return alert("Invalid JSON schema.");
    mocks.unshift({ id: `mock_${Date.now()}`, isBuiltIn: false, title: String(parsed.title), category: String(parsed.category || 'SSC English'), durationMinutes: Number(parsed.durationMinutes) || 15, posMarks: Number(parsed.posMarks) || 2, negMarks: parsed.negMarks !== undefined ? Number(parsed.negMarks) : 0.5, passages: Array.isArray(parsed.passages) ? parsed.passages : [], questions: parsed.questions.map(q => ({ section: q.section || 'General English', passageId: q.passageId || '', blankNum: q.blankNum || null, text: String(q.text || ''), options: { A: String(q.options?.A || ''), B: String(q.options?.B || ''), C: String(q.options?.C || ''), D: String(q.options?.D || '') }, answer: ['A','B','C','D'].includes(q.answer) ? q.answer : 'A', explanation: String(q.explanation || '') })) });
    saveMocks(); alert("Imported!"); switchView('library');
  } catch (err) { alert("JSON Error: " + err.message); }
}

/* ==================== HISTORY & BACKUP ==================== */
function renderHistory() {
  const statsEl = document.getElementById('historyStatsRow'), listEl = document.getElementById('historyList');
  if (!historyList.length) { statsEl.innerHTML = ''; listEl.innerHTML = `<div class="card empty-state">No mocks attended yet.</div>`; return; }
  const avgPct = Math.round(historyList.reduce((a, h) => a + (h.maxScore > 0 ? (h.score / h.maxScore) * 100 : 0), 0) / historyList.length);
  const avgAcc = Math.round(historyList.reduce((a, h) => a + h.accuracy, 0) / historyList.length);
  const bestPct = Math.round(Math.max(...historyList.map(h => h.maxScore > 0 ? (h.score / h.maxScore) * 100 : 0)));
  statsEl.innerHTML = `<div class="stat-box"><strong>${historyList.length}</strong><span>Mocks Attended</span></div><div class="stat-box"><strong>${avgPct}%</strong><span>Avg Score %</span></div><div class="stat-box ok"><strong>${bestPct}%</strong><span>Best Score %</span></div><div class="stat-box"><strong>${avgAcc}%</strong><span>Avg Accuracy</span></div>`;
  listEl.innerHTML = historyList.map(att => {
    const tm = String(Math.floor(att.timeTakenSec / 60)).padStart(2, '0'), ts = String(att.timeTakenSec % 60).padStart(2, '0'), canReattempt = mocks.some(m => m.id === att.mockId);
    return `<div class="attempt-card"><div class="attempt-info"><h4>${escapeHtml(att.mockTitle)}</h4><div class="attempt-meta"><span>📅 ${formatDate(att.attendedAt)}</span><span style="color:var(--green);">✓ ${att.correct}</span><span style="color:var(--red);">✗ ${att.wrong}</span><span>• ${att.skipped} Skip</span><span>• Acc: ${att.accuracy}%</span><span>• ${tm}:${ts}</span></div></div><div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;"><div class="attempt-score-badge">${att.score} / ${att.maxScore}</div><button class="btn btn-primary btn-sm" onclick="openAttemptReview('${att.attemptId}')">Review Solutions</button>${canReattempt ? `<button class="btn btn-outline btn-sm" onclick="prepareExam('${att.mockId}')">Re-attempt</button>` : ''}<button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deleteAttempt('${att.attemptId}')">Delete</button></div></div>`;
  }).join('');
}
function deleteAttempt(id) { if (confirm("Remove this attempt?")) { historyList = historyList.filter(a => a.attemptId !== id); saveHistory(); renderHistory(); } }
function clearAllHistory() { if (historyList.length && confirm("Delete ALL past attempts?")) { historyList = []; saveHistory(); renderHistory(); } }
function exportAllData() {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), user: currentUser?.name, mocks, historyList, importantQs: importantQs.filter(q => q.type !== 'image' && q.type !== 'pdf') }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `lithium_${currentUser?.label || 'backup'}_${new Date().toISOString().slice(0,10)}.json`; a.click(); URL.revokeObjectURL(url);
}
function importBackupFile(event) {
  const file = event.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (Array.isArray(data.mocks)) { const ids = new Set(mocks.map(m => m.id)); data.mocks.forEach(m => { if (!ids.has(m.id)) mocks.push(m); }); saveMocks(); }
      if (Array.isArray(data.historyList)) { const ids = new Set(historyList.map(h => h.attemptId)); data.historyList.forEach(h => { if (!ids.has(h.attemptId)) historyList.push(h); }); historyList.sort((a,b) => new Date(b.attendedAt) - new Date(a.attendedAt)); saveHistory(); }
      if (Array.isArray(data.importantQs)) { const ids = new Set(importantQs.map(q => q.id)); data.importantQs.forEach(q => { if (!ids.has(q.id)) importantQs.push(q); }); saveImportantStorage(); }
      alert("Backup restored!"); switchView('library');
    } catch (err) { alert("Invalid backup: " + err.message); }
  };
  r.readAsText(file); event.target.value = '';
}

/* ==================== EDUQUITY CBT EXAM ENGINE ==================== */
function prepareExam(mockId) {
  const mock = mocks.find(m => m.id === mockId); if (!mock) return alert("Mock not found.");
  examState.mock = structuredClone(mock);
  document.getElementById('instCategory').textContent = mock.category || 'SSC English';
  document.getElementById('instTitle').textContent = mock.title;
  document.getElementById('instQCount').textContent = mock.questions.length;
  document.getElementById('instDuration').textContent = `${mock.durationMinutes} Min`;
  document.getElementById('instMaxMarks').textContent = Number((mock.questions.length * mock.posMarks).toFixed(2));
  document.getElementById('instMarking').textContent = `+${mock.posMarks} / -${mock.negMarks}`;
  switchView('instructions');
}
function beginActiveExam() {
  const m = examState.mock, n = m.questions.length;
  examState.active = true; examState.currentQ = 0;
  examState.answers = new Array(n).fill(null); examState.marked = new Array(n).fill(false);
  examState.visited = new Array(n).fill(false); examState.visited[0] = true;
  examState.initialSeconds = m.durationMinutes * 60; examState.totalSeconds = m.durationMinutes * 60; examState.zoomPct = 100;
  document.getElementById('zoomArea').style.fontSize = '100%';
  document.getElementById('examPartTitle').textContent = `${m.title} (${n} Qs)`;
  document.getElementById('drawerMockTitle').textContent = m.title;
  document.getElementById('drawerCandidateMeta').textContent = `${currentUser?.name || 'Candidate'} • ${n} Qs`;
  document.getElementById('drawerTotalQ').textContent = n;
  document.getElementById('qMarksBadge').innerHTML = `Marks: <strong style="color:var(--green);">+${m.posMarks}</strong> | <strong style="color:var(--red);">-${m.negMarks}</strong>`;
  switchView('exam'); buildExamPalette(); loadExamQuestion(0); startExamTimer();
}
function openDrawer() { document.getElementById('sideDrawer').classList.add('open'); document.getElementById('sideDrawer').setAttribute('aria-hidden', 'false'); document.getElementById('drawerBackdrop').classList.add('open'); }
function closeDrawer() { document.getElementById('sideDrawer').classList.remove('open'); document.getElementById('sideDrawer').setAttribute('aria-hidden', 'true'); document.getElementById('drawerBackdrop').classList.remove('open'); }
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeDrawer(); closeMainNav(); closeImgLightbox(); closePdfReader(); closeInstallModal(); if (typeof closeCricliveModal === 'function') closeCricliveModal(); } });

function startExamTimer() {
  clearInterval(examState.timerInterval); updateExamTimerDisplay();
  examState.timerInterval = setInterval(() => {
    examState.totalSeconds--; updateExamTimerDisplay();
    if (examState.totalSeconds <= 0) { clearInterval(examState.timerInterval); submitActiveExam(true); }
  }, 1000);
}
function updateExamTimerDisplay() {
  const sec = Math.max(0, examState.totalSeconds), m = String(Math.floor(sec / 60)).padStart(2, '0'), s = String(sec % 60).padStart(2, '0');
  const el = document.getElementById('timerBox'); el.textContent = `Time Left: ${m}:${s}`; el.classList.toggle('warning', sec <= 120);
}
function changeZoom(d) { examState.zoomPct = Math.min(150, Math.max(80, examState.zoomPct + d)); document.getElementById('zoomArea').style.fontSize = `${examState.zoomPct}%`; }
function resetZoom() { examState.zoomPct = 100; document.getElementById('zoomArea').style.fontSize = '100%'; }

function buildExamPalette() {
  const grid = document.getElementById('paletteGrid'); grid.innerHTML = '';
  examState.mock.questions.forEach((_, idx) => {
    const btn = document.createElement('button'); btn.className = 'p-btn'; btn.textContent = idx + 1;
    btn.onclick = () => { loadExamQuestion(idx); closeDrawer(); }; grid.appendChild(btn);
  });
  updateExamPalette();
}
function updateExamPalette() {
  const btns = document.getElementById('paletteGrid').children;
  let ansCount = 0, notAnsCount = 0, markedCount = 0, notVisCount = 0;
  examState.mock.questions.forEach((_, idx) => {
    const btn = btns[idx]; btn.className = 'p-btn';
    if (idx === examState.currentQ) btn.classList.add('current');
    if (examState.marked[idx] && examState.answers[idx] !== null) { btn.classList.add('marked-ans'); markedCount++; ansCount++; }
    else if (examState.marked[idx]) { btn.classList.add('marked'); markedCount++; }
    else if (examState.answers[idx] !== null) { btn.classList.add('ans'); ansCount++; }
    else if (examState.visited[idx]) { btn.classList.add('not-ans'); notAnsCount++; }
    else notVisCount++;
  });
  document.getElementById('cntAns').textContent = ansCount; document.getElementById('cntNotAns').textContent = notAnsCount;
  document.getElementById('cntMarked').textContent = markedCount; document.getElementById('cntNotVis').textContent = notVisCount;
  document.getElementById('drawerAnsCount').textContent = ansCount;
}
function loadExamQuestion(idx) {
  const m = examState.mock; examState.currentQ = idx; examState.visited[idx] = true; const q = m.questions[idx];
  document.getElementById('qNumberLabel').textContent = `Question No. ${idx + 1} of ${m.questions.length}`;
  document.getElementById('qSectionLabel').textContent = q.section || 'General English';
  const wg = document.getElementById('questionWorkspaceGrid'), pp = document.getElementById('passagePane');
  const lp = q.passageId ? (m.passages || []).find(p => p.id === q.passageId) : null;
  if (lp) { wg.className = 'split-grid'; pp.classList.remove('hidden'); document.getElementById('passageTitle').textContent = lp.title; document.getElementById('passageContent').innerHTML = formatPassageHtml(lp, q.blankNum || null); }
  else { wg.className = ''; pp.classList.add('hidden'); }
  document.getElementById('qText').innerHTML = q.isHtml ? q.text : fmtMath(q.text);
  const oc = document.getElementById('optionsContainer'); oc.innerHTML = '';
  ['A','B','C','D'].forEach(key => {
    const row = document.createElement('label');
    row.className = 'option-row' + (examState.answers[idx] === key ? ' selected' : '');
    row.innerHTML = `<input type="radio" name="q_${idx}" value="${key}" ${examState.answers[idx] === key ? 'checked' : ''}><span class="opt-key">${key}.</span><span>${fmtMath(q.options[key])}</span>`;
    row.querySelector('input').onchange = () => {
      examState.answers[idx] = key;
      oc.querySelectorAll('.option-row').forEach((r, rIdx) => r.classList.toggle('selected', ['A','B','C','D'][rIdx] === key));
      updateExamPalette();
    };
    oc.appendChild(row);
  });
  document.getElementById('prevBtn').disabled = idx === 0;
  document.getElementById('nextBtn').innerHTML = idx === m.questions.length - 1 ? 'Save' : 'Save &amp; Next &#8594;';
  updateExamBookmarkBtn(); updateExamPalette();
}
function clearResponse() { examState.answers[examState.currentQ] = null; examState.marked[examState.currentQ] = false; loadExamQuestion(examState.currentQ); }
function markForReview() { examState.marked[examState.currentQ] = true; if (examState.currentQ < examState.mock.questions.length - 1) loadExamQuestion(examState.currentQ + 1); else updateExamPalette(); }
function prevQuestion() { if (examState.currentQ > 0) loadExamQuestion(examState.currentQ - 1); }
function saveAndNext() { if (examState.currentQ < examState.mock.questions.length - 1) loadExamQuestion(examState.currentQ + 1); else updateExamPalette(); }
function confirmSubmitExam() {
  const total = examState.mock.questions.length, answered = examState.answers.filter(a => a !== null).length, marked = examState.marked.filter(Boolean).length;
  if (confirm(`Submit "${examState.mock.title}"?\n\nAnswered: ${answered}\nUnattempted: ${total - answered}\nMarked for Review: ${marked}`)) submitActiveExam(false);
}
function submitActiveExam(auto = false) {
  if (!examState.active) return;
  examState.active = false; clearInterval(examState.timerInterval); closeDrawer();
  if (auto) alert("Time is up! Your exam has been automatically submitted and saved.");
  const m = examState.mock; let correct = 0, wrong = 0, skipped = 0;
  m.questions.forEach((q, idx) => { if (examState.answers[idx] === null) skipped++; else if (examState.answers[idx] === q.answer) correct++; else wrong++; });
  const score = Number(((correct * m.posMarks) - (wrong * m.negMarks)).toFixed(2)), maxScore = Number((m.questions.length * m.posMarks).toFixed(2));
  const attempted = correct + wrong, accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0, timeTakenSec = examState.initialSeconds - Math.max(0, examState.totalSeconds);
  const attemptRecord = { attemptId: `att_${Date.now()}`, mockId: m.id, mockTitle: m.title, attendedAt: new Date().toISOString(), score, maxScore, posMarks: m.posMarks, negMarks: m.negMarks, correct, wrong, skipped, accuracy, timeTakenSec, userAnswers: [...examState.answers], questionsSnapshot: structuredClone(m.questions) };
  historyList.unshift(attemptRecord); saveHistory(); showReviewScreen(attemptRecord);
}
function openAttemptReview(id) { const r = historyList.find(h => h.attemptId === id); if (r) showReviewScreen(r); }
function showReviewScreen(record) {
  activeReviewRecord = record; switchView('review');
  document.getElementById('revMockTitle').textContent = record.mockTitle;
  document.getElementById('revDateLine').textContent = `Attended on: ${formatDate(record.attendedAt)}`;
  document.getElementById('resScore').textContent = `${record.score} / ${record.maxScore}`;
  document.getElementById('resCorrect').textContent = record.correct; document.getElementById('resWrong').textContent = record.wrong;
  document.getElementById('resSkipped').textContent = record.skipped; document.getElementById('resAccuracy').textContent = `${record.accuracy}%`;
  const tm = String(Math.floor(record.timeTakenSec / 60)).padStart(2, '0'), ts = String(record.timeTakenSec % 60).padStart(2, '0');
  document.getElementById('resTime').textContent = `${tm}:${ts}`;
  renderReviewQuestions('all', document.querySelector('#view-review .filter-btn'));
}
function renderReviewQuestions(filter, btnEl) {
  if (btnEl) { document.querySelectorAll('#view-review .filter-btn').forEach(b => b.classList.remove('active')); btnEl.classList.add('active'); btnEl.dataset.filter = filter; }
  const list = document.getElementById('solutionsList'); list.innerHTML = ''; const r = activeReviewRecord;
  r.questionsSnapshot.forEach((q, idx) => {
    const ua = r.userAnswers[idx], st = ua === null ? 'skipped' : (ua === q.answer ? 'correct' : 'wrong');
    if (filter !== 'all' && filter !== st) return;
    const pc = st === 'correct' ? 'pill-ok' : (st === 'wrong' ? 'pill-bad' : 'pill-skip');
    const pt = st === 'correct' ? `Correct (+${r.posMarks})` : (st === 'wrong' ? `Incorrect (-${r.negMarks}) • Marked: ${ua}` : 'Unattempted (0)');
    const isBookmarked = isQuestionBookmarked(q.text);
    const optsHtml = ['A','B','C','D'].map(k => `<div class="sol-opt ${k===q.answer?'correct-opt':(k===ua?'wrong-opt':'')}"><strong>${k}.</strong> ${fmtMath(q.options[k])}</div>`).join('');
    const card = document.createElement('div'); card.className = 'sol-card';
    card.innerHTML = `<div class="sol-top"><strong>Q${idx+1}. <span style="color:var(--muted); font-weight:500; font-size:0.84rem;">(${escapeHtml(q.section)})</span></strong><div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;"><button class="btn ${isBookmarked ? 'btn-amber' : 'btn-outline'} btn-sm" onclick="toggleReviewQuestionImportant(${idx})">${isBookmarked ? '&#11088; Saved Imp.' : '&#9734; Save Imp.'}</button><span class="status-pill ${pc}">${pt}</span></div></div><div style="margin-bottom:10px; white-space:pre-line; font-weight:500;">${q.isHtml ? q.text : fmtMath(q.text)}</div>${optsHtml}<div class="exp-box"><strong>Solution (${q.answer}):</strong> ${fmtMath(q.explanation)}</div>`;
    list.appendChild(card);
  });
  if (!list.innerHTML) list.innerHTML = '<div class="card empty-state">No questions in this filter.</div>';
}

/* ==================== INIT ==================== */
initPwa();
if (typeof initGeminiUi === 'function') initGeminiUi();
initMathWallpaper();
checkInitialSession();
setTimeout(dismissSplash, 2000);
