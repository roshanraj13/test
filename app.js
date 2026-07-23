// ═══════════════════════════════════════════════════════════════════════
// JAI FITNESS — Renderer Process (app.js)
// ═══════════════════════════════════════════════════════════════════════

let ownerMode = false;
let pinBuffer = '';
const TABS = ['attend','dash','members','payments','logs','reports','history','whatsapp','settings'];

// ── Startup ──────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  startClock();
  loadTodayAttendance();
  setDefaultDates();
  await loadSettings();
  startBgSlideshow();
  // Auto-start fingerprint scanner on launch (attendance tab is default)
  startContinuousFingerScan();
});

function startBgSlideshow() {
  const slides = document.querySelectorAll('#gymBgSlideshow .slide');
  if (!slides.length) return;
  let idx = 0;
  setInterval(() => {
    slides[idx].classList.remove('active');
    idx = (idx + 1) % slides.length;
    slides[idx].classList.add('active');
  }, 6000);
}

function setDefaultDates() {
  const today = new Date().toISOString().slice(0,10);
  const rFrom = document.getElementById('rptFrom');
  const rTo = document.getElementById('rptTo');
  if (rFrom) rFrom.value = today;
  if (rTo) rTo.value = today;
  const pDate = document.getElementById('pDate');
  if (pDate) pDate.value = today;
  const mJoin = document.getElementById('mJoin');
  if (mJoin) mJoin.value = today;
  const logLbl = document.getElementById('logDateLabel');
  if (logLbl) logLbl.textContent = new Date().toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'});
}

async function loadSettings() {
  try {
    const s = await window.api.getSettings();
    if (s.gym_name) {
      document.getElementById('sGymName').value = s.gym_name;
      document.querySelector('.logo strong').textContent = s.gym_name;
      document.title = s.gym_name;
    }
    if (s.owner_phone) document.getElementById('sPhone').value = s.owner_phone;
    if (s.address) document.getElementById('sAddress').value = s.address;
  } catch(e) {}
}

// ── Clock ────────────────────────────────────────────────────────────────
function startClock() {
  const el = document.getElementById('clock');
  function tick() {
    el.textContent = new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit',hour12:true});
  }
  tick();
  setInterval(tick, 1000);
}

// ── Navigation ───────────────────────────────────────────────────────────
function navTo(tab, el) {
  if (!ownerMode && tab !== 'attend') {
    requestOwnerAccess(tab);
    return;
  }
  TABS.forEach(t => {
    const tabEl = document.getElementById('tab-'+t);
    if (tabEl) tabEl.classList.add('hidden');
  });
  const target = document.getElementById('tab-'+tab);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');

  const titles = {attend:'Attendance',dash:'Dashboard',members:'Members',payments:'Payments',logs:'In / Out log',reports:'Reports & Export',history:'Payment History',whatsapp:'WhatsApp reminders',settings:'Settings'};
  document.getElementById('pageTitle').textContent = titles[tab] || tab;

  // Load data for the tab
  if (tab === 'attend') {
    loadTodayAttendance();
    startContinuousFingerScan(); // auto-start scanner
  } else {
    stopContinuousFingerScan(); // pause scanner when leaving attendance tab
  }
  if (tab === 'dash') loadDashboard();
  if (tab === 'members') loadMembers();
  if (tab === 'payments') loadPayments();
  if (tab === 'logs') loadLogs();
  if (tab === 'whatsapp') loadWhatsApp();
}

// ── PIN / Owner Mode ─────────────────────────────────────────────────────
let pendingTab = null;

function requestOwnerAccess(tab) {
  pendingTab = tab || null;
  pinBuffer = '';
  updateDots();
  document.getElementById('pinError').style.display = 'none';
  document.getElementById('pinOverlay').style.display = 'flex';
}

function cancelPin() {
  document.getElementById('pinOverlay').style.display = 'none';
  pinBuffer = '';
  updateDots();
  pendingTab = null;
}

function numpad(n) {
  if (pinBuffer.length >= 4) return;
  pinBuffer += n;
  updateDots();
  if (pinBuffer.length === 4) setTimeout(checkPin, 120);
}

function delPin() {
  pinBuffer = pinBuffer.slice(0,-1);
  updateDots();
}

function updateDots() {
  for (let i=0;i<4;i++) {
    document.getElementById('d'+i).classList.toggle('filled', i < pinBuffer.length);
  }
}

async function checkPin() {
  try {
    const ok = await window.api.verifyPin(pinBuffer);
    if (ok) {
      document.getElementById('pinOverlay').style.display = 'none';
      ownerMode = true;
      document.getElementById('ownerBtn').style.display = 'none';
      document.getElementById('ownerLoggedIn').style.display = 'block';
      document.querySelectorAll('.owner-nav').forEach(e => e.style.display = 'block');
      document.querySelectorAll('.nav-item.locked').forEach(e => e.classList.remove('locked'));
      showToast('Owner access granted ✓', 'success');
      if (pendingTab) {
        const el = document.getElementById('nav-'+pendingTab);
        navTo(pendingTab, el);
        pendingTab = null;
      }
    } else {
      document.getElementById('pinError').style.display = 'block';
      pinBuffer = '';
      updateDots();
    }
  } catch(e) {
    showToast('Error verifying PIN', 'error');
    pinBuffer = '';
    updateDots();
  }
}

function ownerLogout() {
  ownerMode = false;
  document.getElementById('ownerBtn').style.display = '';
  document.getElementById('ownerLoggedIn').style.display = 'none';
  document.querySelectorAll('.owner-nav').forEach(e => e.style.display = 'none');
  document.querySelectorAll('.nav-item').forEach(e => {
    if (e.dataset.tab !== 'attend') e.classList.add('locked');
  });
  // Go back to attendance
  navTo('attend', document.querySelector('[data-tab="attend"]'));
  showToast('Logged out of owner mode');
}

// ── Attendance ───────────────────────────────────────────────────────────

// Loud alert beep sound (generated, no external file needed)
function playAlertSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const beep = (freq, start, dur) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = 'square';
      gain.gain.setValueAtTime(0.35, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + dur);
    };
    // Three urgent beeps
    beep(880, 0, 0.18);
    beep(880, 0.25, 0.18);
    beep(880, 0.5, 0.18);
  } catch(e) { console.error('Audio alert failed', e); }
}

async function markAttend() {
  const input = document.getElementById('enrollInput');
  const id = input.value.trim().toUpperCase();
  if (!id) return;
  await processAttendance(id);
  input.value = '';
}

async function processAttendance(id) {
  try {
    const res = await window.api.markAttendance(id);
    if (!res.success) {
      showToast(res.message || 'Enrollment not found', 'error');
      return;
    }

    const card = document.getElementById('resultCard');
    const avatar = document.getElementById('resultAvatar');
    const nameEl = document.getElementById('resultName');
    const planEl = document.getElementById('resultPlan');
    const timeEl = document.getElementById('resultTime');
    const actionEl = document.getElementById('resultAction');
    const warningEl = document.getElementById('expiredWarning');

    card.className = 'result-card ' + (res.action === 'in' ? 'in-card' : 'out-card');

    // Show member photo or initials on the attendance card
    const member = await window.api.getMemberByEnrollment(id);
    if (member && member.photo) {
      avatar.innerHTML = '';
      const photoImg = document.createElement('img');
      photoImg.src = member.photo;
      photoImg.alt = res.member;
      photoImg.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:10px;display:block';
      avatar.appendChild(photoImg);
    } else {
      avatar.innerHTML = `<span style="font-size:22px;font-weight:600;color:#185FA5">${initials(res.member)}</span>`;
    }
    nameEl.textContent = res.member;
    planEl.textContent = (res.plan||'') + ' · ' + id;
    timeEl.textContent = res.time;
    timeEl.style.color = res.action === 'in' ? '#1D9E75' : '#E24B4A';
    actionEl.textContent = res.action === 'in' ? '✅ Checked in' : '👋 Checked out';

    document.getElementById('attendResult').style.display = 'block';

    const daysBadge = document.getElementById('daysLeftBadge');
    if (res.expired) {
      warningEl.style.display = 'block';
      warningEl.textContent = `⚠️ MEMBERSHIP EXPIRED on ${res.expiry_date} — Please renew at the front desk`;
      daysBadge.style.display = 'none';
      playAlertSound();
      showToast(`⚠️ ${res.member} — EXPIRED MEMBERSHIP (since ${res.expiry_date})`, 'error');
    } else {
      warningEl.style.display = 'none';
      if (res.days_left !== null && res.days_left !== undefined) {
        let cls = 'good', msg = '';
        if (res.days_left <= 3) { cls = 'urgent'; msg = `🔴 Only ${res.days_left} day${res.days_left===1?'':'s'} left — renew today!`; }
        else if (res.days_left <= 7) { cls = 'urgent'; msg = `🟠 ${res.days_left} days left for renewal`; }
        else if (res.days_left <= 30) { cls = 'warn'; msg = `🟡 ${res.days_left} days left for renewal`; }
        else { cls = 'good'; msg = `✅ ${res.days_left} days remaining — membership valid until ${res.expiry_date}`; }
        daysBadge.className = 'days-left-badge ' + cls;
        daysBadge.textContent = msg;
        daysBadge.style.display = 'block';
      } else {
        daysBadge.style.display = 'none';
      }
      showToast(`${res.member} — ${res.action === 'in' ? 'Checked in' : 'Checked out'} at ${res.time}`, res.action === 'in' ? 'success' : 'info');
      // Show motivational slogan on check-in (not expired members)
      if (res.action === 'in') setTimeout(showSlogan, 600);
    }

    loadTodayAttendance();
  } catch(e) {
    showToast('Error marking attendance', 'error');
  }
}

async function loadTodayAttendance() {
  try {
    const rows = await window.api.getAttendanceToday();
    const container = document.getElementById('todayLogMini');
    if (!container) return;
    if (!rows || rows.length === 0) { container.innerHTML = ''; return; }
    container.innerHTML = rows.slice(0,5).map(r => `
      <div class="log-row">
        <div class="log-dot ${r.out_time ? 'out' : 'in'}"></div>
        <strong style="font-size:13px">${r.member_name}</strong>
        <span style="color:var(--muted);font-size:11px">${r.out_time ? 'out ' + r.out_time : 'in ' + r.in_time}</span>
        <span style="margin-left:auto;font-size:11px;color:var(--muted)">${r.enrollment}</span>
      </div>`).join('');
  } catch(e) {}
}

// ── Fingerprint Continuous Auto-Scan ────────────────────────────────────
let fingerPollActive = false;
let fingerPollRunning = false;
let unknownScanCooldown = false;

function setFingerStatus(state, text) {
  const dot = document.getElementById('fingerDot');
  const label = document.getElementById('fingerStatusText');
  if (!dot || !label) return;
  dot.className = 'finger-status-dot ' + state;
  label.textContent = text;
}

async function startContinuousFingerScan() {
  if (fingerPollRunning) return;
  fingerPollRunning = true;
  fingerPollActive = true;
  setFingerStatus('scanning', 'Connecting to fingerprint scanner...');

  // Tell main process to start
  const init = await window.api.fingerStartContinuous();
  if (!init.rdAvailable) {
    setFingerStatus('offline', '🖐 Fingerprint scanner not connected — use enrollment number');
    fingerPollRunning = false;
    return;
  }

  setFingerStatus('ready', '🖐 Place finger on scanner to mark attendance');

  // Polling loop — runs every 2.5s (poll duration = 2s capture + 0.5s gap)
  while (fingerPollActive) {
    try {
      const result = await window.api.fingerPoll();

      if (!fingerPollActive) break; // tab was switched during the await

      if (result.status === 'identified') {
        // ✅ Known member — mark attendance
        setFingerStatus('success', `✅ Recognised — marking attendance...`);
        await processAttendance(result.enrollment);
        // Wait 3s before scanning again (avoid double-scan)
        await sleep(3000);
        setFingerStatus('ready', '🖐 Place finger on scanner to mark attendance');

      } else if (result.status === 'unknown') {
        // Finger detected but not enrolled
        if (!unknownScanCooldown) {
          unknownScanCooldown = true;
          setFingerStatus('error', '❓ Finger not recognised — use enrollment number or enroll fingerprint');
          await sleep(3000);
          unknownScanCooldown = false;
          setFingerStatus('ready', '🖐 Place finger on scanner to mark attendance');
        }

      } else if (result.status === 'rd_unavailable') {
        setFingerStatus('offline', '🖐 Scanner disconnected — use enrollment number');
        await sleep(5000); // wait longer before retrying if service dropped
        setFingerStatus('scanning', 'Reconnecting to scanner...');

      } else {
        // 'no_finger' or 'stopped' — normal idle, just wait and poll again
        await sleep(500);
      }

    } catch(e) {
      await sleep(2000);
    }
  }

  fingerPollRunning = false;
  setFingerStatus('offline', 'Fingerprint scanner paused');
}

function stopContinuousFingerScan() {
  fingerPollActive = false;
  if (window.api && window.api.fingerStopContinuous) {
    window.api.fingerStopContinuous();
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

// Manual fallback (kept for enroll flow only)
async function fingerScanAttend() {
  setFingerStatus('scanning', 'Scanning...');
  try {
    const res = await window.api.fingerIdentify();
    if (!res.success) {
      setFingerStatus('error', '❓ ' + (res.message || 'Not recognised'));
      setTimeout(() => setFingerStatus('ready', '🖐 Place finger on scanner to mark attendance'), 3000);
      return;
    }
    await processAttendance(res.enrollment);
  } catch(e) {
    setFingerStatus('error', 'Scan failed');
  }
}

async function enrollFingerprint() {
  const enrollment = document.getElementById('mEnrollment').value;
  if (!enrollment) {
    showToast('Save the member first, then edit them to enroll fingerprint', 'error');
    return;
  }
  const statusEl = document.getElementById('fingerEnrollStatus');
  const btn = document.getElementById('enrollFingerBtn');
  statusEl.textContent = 'Place finger on scanner...';
  btn.disabled = true;
  try {
    const res = await window.api.fingerEnroll(enrollment);
    if (res.success) {
      statusEl.textContent = '✅ Fingerprint enrolled!';
      statusEl.style.color = 'var(--green)';
      showToast(res.message, 'success');
    } else {
      statusEl.textContent = '❌ ' + (res.message || 'Failed');
      statusEl.style.color = 'var(--red)';
      showToast(res.message || 'Fingerprint enrollment failed', 'error');
    }
  } catch(e) {
    statusEl.textContent = '❌ Scanner error';
    showToast('Fingerprint enrollment failed', 'error');
  }
  btn.disabled = false;
}

// ── Dashboard ────────────────────────────────────────────────────────────
async function loadDashboard() {
  try {
    const [d, expAttempts, revTrend, peakHours] = await Promise.all([
      window.api.getDashboardStats(),
      window.api.getExpiredAttemptsToday(),
      window.api.getRevenueTrend(),
      window.api.getPeakHours()
    ]);

    // Clickable stat boxes — each opens drill-down modal
    document.getElementById('statsGrid').innerHTML = `
      <div class="stat clickable-stat" onclick="showDashModal('total',d)" title="View all members">
        <div class="stat-label">Total members</div><div class="stat-val stat-number">${d.total}</div><div class="stat-hint">👉 Click to view</div></div>
      <div class="stat clickable-stat" onclick="showDashModal('today',d)" title="View today's log">
        <div class="stat-label">Active today</div><div class="stat-val green stat-number">${d.todayIn}</div><div class="stat-hint">👉 Click to view</div></div>
      <div class="stat clickable-stat" onclick="showDashModal('expiring',d)" title="Send renewal reminders">
        <div class="stat-label">Expiring ≤30d</div><div class="stat-val amber stat-number">${d.expiring}</div><div class="stat-hint">👉 Click to view</div></div>
      <div class="stat clickable-stat" onclick="showDashModal('inactive',d)" title="View inactive members">
        <div class="stat-label">Inactive</div><div class="stat-val red stat-number">${d.expired}</div><div class="stat-hint">👉 Click to view</div></div>
      <div class="stat clickable-stat" style="grid-column:span 2" onclick="navTo('payments',document.getElementById('nav-payments'))" title="View payments">
        <div class="stat-label">Revenue this month</div><div class="stat-val stat-number">₹${Number(d.revenue).toLocaleString('en-IN')}</div><div class="stat-hint">👉 View payments</div></div>
      <div class="stat clickable-stat" onclick="showDashModal('active',d)">
        <div class="stat-label">Active members</div><div class="stat-val green stat-number">${d.active}</div><div class="stat-hint">👉 Click to view</div></div>
      <div class="stat clickable-stat ${expAttempts.length>0?'stat-alert':''}" onclick="navTo('logs',document.getElementById('nav-logs'))">
        <div class="stat-label">⚠️ Expired access today</div><div class="stat-val ${expAttempts.length>0?'red':''} stat-number">${expAttempts.length}</div><div class="stat-hint">👉 View log</div></div>`;

    // Revenue trend chart
    renderRevenueChart(revTrend);

    // Peak hours heatmap
    renderHeatmap(peakHours);

    const act = document.getElementById('recentActivity');
    act.innerHTML = d.recentLogs && d.recentLogs.length
      ? d.recentLogs.map(r => `
          <div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--border)">
            <div class="log-dot ${r.out_time?'out':'in'}"></div>
            <strong style="font-size:13px">${r.member_name}</strong>
            <span style="font-size:12px;color:var(--muted)">${r.out_time?'checked out':'checked in'}</span>
            <span style="margin-left:auto;font-size:12px;color:var(--muted)">${r.in_time}</span>
          </div>`).join('')
      : '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">No activity today yet</div>';

    const exp = document.getElementById('expiringList');
    exp.innerHTML = d.expiringMembers && d.expiringMembers.length
      ? d.expiringMembers.map(m => {
          const days = Math.ceil((new Date(m.expiry_date) - new Date()) / 86400000);
          return `<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;border-bottom:1px solid var(--border)">
            <strong style="font-size:13px;flex:1">${m.name}</strong>
            <span style="font-size:12px;color:var(--muted)">${m.expiry_date}</span>
            <span style="font-size:12px;font-weight:500;color:${days<=7?'var(--red)':'var(--amber)'}">${days}d</span>
          </div>`;}).join('')
      : '<div style="padding:20px;text-align:center;color:var(--muted);font-size:13px">No expiring memberships</div>';
  } catch(e) { console.error(e); }
}

function renderRevenueChart(months) {
  const el = document.getElementById('revenueChart');
  if (!el) return;
  const max = Math.max(1, ...months.map(m => m.total));
  el.innerHTML = months.map(m => {
    const pct = Math.max(4, Math.round((m.total / max) * 140));
    return `<div class="rev-bar-col">
      <div class="rev-bar-value">₹${m.total >= 1000 ? (m.total/1000).toFixed(1)+'k' : m.total}</div>
      <div class="rev-bar" style="height:${pct}px" title="₹${m.total.toLocaleString('en-IN')}"></div>
      <div class="rev-bar-label">${m.label}</div>
    </div>`;
  }).join('');
}

function renderHeatmap(data) {
  const el = document.getElementById('heatmapGrid');
  if (!el) return;
  const { grid, days, maxVal } = data;
  const colors = ['#f0efe9','#FAEEDA','#f5b896','#E24B4A'];

  let html = '<div class="heat-label"></div>';
  for (let h = 0; h < 24; h++) {
    html += `<div class="heat-hour-label">${h === 0 ? '12a' : h < 12 ? h+'a' : h === 12 ? '12p' : (h-12)+'p'}</div>`;
  }
  days.forEach((day, di) => {
    html += `<div class="heat-label">${day}</div>`;
    for (let h = 0; h < 24; h++) {
      const val = grid[di][h];
      const intensity = Math.floor((val / maxVal) * (colors.length - 1));
      const color = colors[Math.min(intensity, colors.length-1)];
      html += `<div class="heat-cell" style="background:${color}" title="${day} ${h}:00 — ${val} check-ins"></div>`;
    }
  });
  el.innerHTML = html;
}

// ── Eyeball toggle (no PIN - just toggle) ────────────────────────────────
let numbersHidden = false;
function toggleEyeball() {
  numbersHidden = !numbersHidden;
  document.querySelectorAll('.stat-number').forEach(el => {
    el.classList.toggle('blurred', numbersHidden);
  });
  const btn = document.getElementById('eyeballBtn');
  btn.textContent = numbersHidden ? '👁‍🗨 Show numbers' : '👁 Hide numbers';
  showToast(numbersHidden ? 'Numbers hidden' : 'Numbers visible');
}

// ── Dashboard drill-down modal ───────────────────────────────────────────
let _dashData = null;
function showDashModal(type, d) {
  _dashData = d;
  const modal = document.getElementById('dashModal');
  const title = document.getElementById('dashModalTitle');
  const body = document.getElementById('dashModalBody');

  const today = new Date().toISOString().slice(0,10);
  const soon = new Date(); soon.setDate(soon.getDate()+30);
  const soonStr = soon.toISOString().slice(0,10);

  let members = [], heading = '';

  if (type === 'total') {
    members = d.expiredMembers ? [...d.expiringMembers, ...d.expiredMembers] : d.expiringMembers || [];
    // For total, navigate to members tab
    closeModal && closeModal('dashModal');
    modal.style.display = 'none';
    navTo('members', document.getElementById('nav-members'));
    return;
  } else if (type === 'inactive') {
    members = d.expiredMembers || [];
    heading = `🔴 Inactive members (${members.length})`;
  } else if (type === 'expiring') {
    members = d.expiringMembers || [];
    heading = `🟡 Expiring within 30 days (${members.length})`;
  } else if (type === 'active') {
    modal.style.display = 'none';
    navTo('members', document.getElementById('nav-members'));
    return;
  } else if (type === 'today') {
    modal.style.display = 'none';
    navTo('logs', document.getElementById('nav-logs'));
    return;
  }

  title.textContent = heading;
  if (!members.length) {
    body.innerHTML = '<div style="padding:30px;text-align:center;color:var(--muted)">No members in this category</div>';
  } else {
    body.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr>
        <th style="padding:10px 14px;text-align:left;color:var(--muted);font-size:11px;font-weight:400;border-bottom:1px solid var(--border)">Enrollment</th>
        <th style="padding:10px 14px;text-align:left;color:var(--muted);font-size:11px;font-weight:400;border-bottom:1px solid var(--border)">Name</th>
        <th style="padding:10px 14px;text-align:left;color:var(--muted);font-size:11px;font-weight:400;border-bottom:1px solid var(--border)">Phone</th>
        <th style="padding:10px 14px;text-align:left;color:var(--muted);font-size:11px;font-weight:400;border-bottom:1px solid var(--border)">Expiry</th>
        <th style="padding:10px 14px;text-align:left;color:var(--muted);font-size:11px;font-weight:400;border-bottom:1px solid var(--border)">Status</th>
        <th style="padding:10px 14px;border-bottom:1px solid var(--border)"></th>
      </tr></thead>
      <tbody>${members.map(m => {
        const status = computeStatus(m);
        const days = m.expiry_date ? Math.ceil((new Date(m.expiry_date) - new Date()) / 86400000) : null;
        return `<tr>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border);font-size:11px;font-family:monospace">${m.enrollment}</td>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border)"><strong>${m.name}</strong></td>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border);font-size:12px">${m.phone||'-'}</td>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border);font-size:12px">${m.expiry_date||'-'}<br><span style="font-size:10px;color:${days<0?'var(--red)':'var(--amber)'}">${days<0?Math.abs(days)+' days ago':days+' days left'}</span></td>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border)"><span class="badge ${status}">${status}</span></td>
          <td style="padding:10px 14px;border-bottom:1px solid var(--border)"><button class="act-btn" onclick="document.getElementById('dashModal').style.display='none';recordPaymentFor('${m.enrollment}','${m.name}','${m.plan||''}','${m.fee_amount||0}')">Renew</button></td>
        </tr>`;}).join('')}
      </tbody></table>`;
  }
  modal.style.display = 'flex';
}
async function loadMembers() {
  const search = document.getElementById('memberSearch')?.value || '';
  const statusFilter = document.getElementById('memberStatusFilter')?.value || '';
  try {
    const members = await window.api.getMembers(search, statusFilter);
    const el = document.getElementById('membersTable');
    if (!members || members.length === 0) {
      el.innerHTML = '<div style="padding:30px;text-align:center;color:var(--muted)">No members found.</div>';
      return;
    }
    el.innerHTML = `<table>
      <thead><tr><th>Photo</th><th>Enrollment</th><th>Name</th><th>Phone</th><th>Plan</th><th>Joined</th><th>Expires</th><th>Status</th><th></th></tr></thead>
      <tbody>${members.map(m => {
        const status = m.computedStatus || computeStatus(m);
        const thumb = m.photo
          ? `<div class="member-thumb"><img src="${m.photo}" alt="${m.name}"></div>`
          : `<div class="member-thumb" style="background:#f0f0f0">👤</div>`;
        return `<tr>
          <td>${thumb}</td>
          <td style="font-family:monospace;font-size:12px">${m.enrollment}</td>
          <td><strong style="font-size:13px">${m.name}</strong></td>
          <td style="font-size:12px">${m.phone||'-'}</td>
          <td style="font-size:12px">${m.plan||'-'}</td>
          <td style="font-size:12px">${m.join_date||'-'}</td>
          <td style="font-size:12px">${m.expiry_date||'-'}</td>
          <td><span class="badge ${status}">${status}</span></td>
          <td style="display:flex;gap:5px;flex-wrap:wrap">
            <button class="act-btn" onclick="editMember('${m.enrollment}')">Edit</button>
            <button class="act-btn" onclick="recordPaymentFor('${m.enrollment}','${m.name}','${m.plan||''}','${m.fee_amount||0}')">Pay</button>
            <button class="act-btn" onclick="deleteMember('${m.enrollment}','${m.name}')">Del</button>
          </td>
        </tr>`;}).join('')}
      </tbody></table>`;
  } catch(e) { showToast('Error loading members', 'error'); }
}

// ── Photo Management ─────────────────────────────────────────────────────
let webcamStream = null;

function setPhotoPreview(dataUrl) {
  if (!dataUrl) { clearPhoto(); return; }
  const preview = document.getElementById('mPhotoPreview');
  if (!preview) return;
  // Replace ALL inner content with just the image
  preview.innerHTML = '';
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = 'Member photo';
  img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:8px;display:block';
  preview.appendChild(img);
  document.getElementById('mPhoto').value = dataUrl;
  const clearBtn = document.getElementById('clearPhotoBtn');
  if (clearBtn) clearBtn.style.display = 'inline-flex';
}

function clearPhoto() {
  const preview = document.getElementById('mPhotoPreview');
  if (preview) {
    preview.innerHTML = '<span class="photo-placeholder">👤</span><span class="photo-placeholder-text">No photo</span>';
  }
  const mPhoto = document.getElementById('mPhoto');
  if (mPhoto) mPhoto.value = '';
  const clearBtn = document.getElementById('clearPhotoBtn');
  if (clearBtn) clearBtn.style.display = 'none';
  stopWebcam();
}

function handlePhotoUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const originalSrc = e.target.result;
    const imgEl = new Image();
    imgEl.onload = () => {
      const canvas = document.createElement('canvas');
      const maxSize = 400;
      let w = imgEl.width, h = imgEl.height;
      if (w > h) { if (w > maxSize) { h = Math.round(h * maxSize / w); w = maxSize; } }
      else { if (h > maxSize) { w = Math.round(w * maxSize / h); h = maxSize; } }
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(imgEl, 0, 0, w, h);
      const compressed = canvas.toDataURL('image/jpeg', 0.80);
      setPhotoPreview(compressed);
    };
    imgEl.onerror = () => {
      // If compression fails, use original
      setPhotoPreview(originalSrc);
    };
    imgEl.src = originalSrc;
  };
  reader.readAsDataURL(file);
  // Reset file input so same file can be re-selected
  event.target.value = '';
}

async function startWebcam() {
  try {
    webcamStream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 400 }, height: { ideal: 400 }, facingMode: 'user' }
    });
    const video = document.getElementById('webcamVideo');
    video.srcObject = webcamStream;
    document.getElementById('webcamSection').style.display = 'flex';
    document.getElementById('webcamBtn').style.display = 'none';
  } catch(e) {
    showToast('Webcam not available — please use Upload instead', 'error');
  }
}

function captureWebcam() {
  const video = document.getElementById('webcamVideo');
  const canvas = document.getElementById('webcamCanvas');
  const size = 400;
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext('2d');
  // Center-crop from video
  const vw = video.videoWidth, vh = video.videoHeight;
  const side = Math.min(vw, vh);
  const sx = (vw - side) / 2, sy = (vh - side) / 2;
  ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.80);
  setPhotoPreview(dataUrl);
  stopWebcam();
  showToast('Photo captured!', 'success');
}

function stopWebcam() {
  if (webcamStream) {
    webcamStream.getTracks().forEach(t => t.stop());
    webcamStream = null;
  }
  const ws = document.getElementById('webcamSection');
  if (ws) ws.style.display = 'none';
  const wb = document.getElementById('webcamBtn');
  if (wb) wb.style.display = 'inline-flex';
}

function computeStatus(m) {
  if (!m.expiry_date) return 'active';
  const today = new Date().toISOString().slice(0,10);
  const exp = m.expiry_date;
  const soon = new Date(); soon.setDate(soon.getDate()+30);
  const soonStr = soon.toISOString().slice(0,10);
  if (exp < today) return 'inactive';
  if (exp <= soonStr) return 'expiring';
  return 'active';
}

function showAddMember() {
  document.getElementById('modalTitle').textContent = 'Add new member';
  document.getElementById('mEnrollment').value = '';
  ['mName','mPhone','mWA','mEmergency','mFee'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('mJoin').value = new Date().toISOString().slice(0,10);
  document.getElementById('mExpiry').value = '';
  document.getElementById('fingerEnrollRow').style.display = 'none';
  clearPhoto();
  updateFee();
  document.getElementById('memberModal').style.display = 'flex';
}

async function editMember(enrollment) {
  try {
    const m = await window.api.getMemberByEnrollment(enrollment);
    if (!m) return;
    document.getElementById('modalTitle').textContent = 'Edit member — ' + enrollment;
    document.getElementById('mEnrollment').value = enrollment;
    document.getElementById('mName').value = m.name || '';
    document.getElementById('mPhone').value = m.phone || '';
    document.getElementById('mWA').value = m.whatsapp || '';
    document.getElementById('mEmergency').value = m.emergency_contact || '';
    document.getElementById('mFee').value = m.fee_amount || '';
    document.getElementById('mJoin').value = m.join_date || '';
    document.getElementById('mExpiry').value = m.expiry_date || '';
    // Load existing photo
    if (m.photo) {
      setPhotoPreview(m.photo);
    } else {
      clearPhoto();
    }
    document.getElementById('fingerEnrollRow').style.display = 'flex';
    const statusEl = document.getElementById('fingerEnrollStatus');
    statusEl.style.color = 'var(--muted)';
    statusEl.textContent = m.fingerprint_template ? '✅ Fingerprint already enrolled' : 'Not enrolled yet';
    document.getElementById('memberModal').style.display = 'flex';
  } catch(e) { showToast('Error loading member', 'error'); }
}

function updateFee() {
  const sel = document.getElementById('mPlan');
  if (!sel) return;
  const parts = sel.value.split('|');
  if (parts.length >= 3) {
    document.getElementById('mFee').value = parts[2];
    // Auto-calc expiry
    const months = parseInt(parts[1]) || 1;
    const joinVal = document.getElementById('mJoin').value;
    if (joinVal) {
      const exp = new Date(joinVal);
      exp.setMonth(exp.getMonth() + months);
      document.getElementById('mExpiry').value = exp.toISOString().slice(0,10);
    }
  }
}

document.getElementById('mJoin')?.addEventListener('change', updateFee);

async function saveMember() {
  const name = document.getElementById('mName').value.trim();
  const phone = document.getElementById('mPhone').value.trim();
  if (!name || !phone) { showToast('Name and phone are required', 'error'); return; }

  const planSel = document.getElementById('mPlan').value.split('|');
  const data = {
    name, phone,
    whatsapp: document.getElementById('mWA').value || phone,
    emergency_contact: document.getElementById('mEmergency').value,
    plan: planSel[0],
    plan_months: parseInt(planSel[1]) || 1,
    fee_amount: parseFloat(document.getElementById('mFee').value) || 0,
    join_date: document.getElementById('mJoin').value,
    expiry_date: document.getElementById('mExpiry').value,
    status: 'active',
    photo: document.getElementById('mPhoto').value || ''
  };

  const enrollment = document.getElementById('mEnrollment').value;
  try {
    if (enrollment) {
      await window.api.updateMember(enrollment, data);
      showToast('Member updated: ' + name, 'success');
    } else {
      const res = await window.api.addMember(data);
      showToast('Member added — Enrollment: ' + res.enrollment, 'success');
    }
    closeModal('memberModal');
    loadMembers();
  } catch(e) { showToast('Error saving member', 'error'); }
}

async function deleteMember(enrollment, name) {
  if (!confirm(`Delete member "${name}" (${enrollment})? This cannot be undone.`)) return;
  try {
    await window.api.deleteMember(enrollment);
    showToast('Member deleted: ' + name);
    loadMembers();
  } catch(e) { showToast('Error deleting member', 'error'); }
}

async function exportMembers() {
  try {
    const members = await window.api.getMembers('');
    await window.api.exportPDF('members', members);
  } catch(e) { showToast('Export failed', 'error'); }
}

// ── Payments ──────────────────────────────────────────────────────────────
let paySort = 'desc'; // default newest first
function togglePaySort() {
  paySort = paySort === 'desc' ? 'asc' : 'desc';
  const btn = document.getElementById('paySortBtn');
  btn.className = `sort-btn ${paySort}`;
  loadPayments();
}
function clearPayFilters() {
  document.getElementById('paySearch').value = '';
  document.getElementById('payFromDate').value = '';
  document.getElementById('payToDate').value = '';
  paySort = 'desc';
  document.getElementById('paySortBtn').className = 'sort-btn desc';
  loadPayments();
}

async function loadPayments() {
  const search = document.getElementById('paySearch')?.value || '';
  const fromDate = document.getElementById('payFromDate')?.value || '';
  const toDate = document.getElementById('payToDate')?.value || '';
  try {
    const [allPayments, stats] = await Promise.all([window.api.getPayments(search), window.api.getPaymentStats()]);

    // Apply date filter
    let payments = allPayments;
    if (fromDate) payments = payments.filter(p => (p.payment_date||'') >= fromDate);
    if (toDate) payments = payments.filter(p => (p.payment_date||'') <= toDate);

    // Apply sort
    payments = payments.sort((a,b) => {
      const da = a.payment_date || '';
      const db2 = b.payment_date || '';
      return paySort === 'asc' ? da.localeCompare(db2) : db2.localeCompare(da);
    });

    const filteredTotal = payments.reduce((s,p) => s+(p.amount||0), 0);

    document.getElementById('payStats').innerHTML = `
      <div class="stat"><div class="stat-label">This month</div><div class="stat-val green">₹${Number(stats.monthly).toLocaleString('en-IN')}</div></div>
      <div class="stat"><div class="stat-label">Total collected</div><div class="stat-val">₹${Number(stats.total).toLocaleString('en-IN')}</div></div>
      <div class="stat"><div class="stat-label">Filtered total</div><div class="stat-val">₹${filteredTotal.toLocaleString('en-IN')}</div></div>
      <div class="stat"><div class="stat-label">Showing</div><div class="stat-val">${payments.length} records</div></div>`;

    const el = document.getElementById('paymentsTable');
    if (!payments || payments.length === 0) {
      el.innerHTML = '<div style="padding:30px;text-align:center;color:var(--muted)">No payments found for selected filters.</div>';
      return;
    }
    el.innerHTML = `<table>
      <thead><tr><th>Receipt</th>
        <th style="cursor:pointer;user-select:none" onclick="togglePaySort()">Date ${paySort==='desc'?'↓':'↑'}</th>
        <th>Enrollment</th><th>Member</th><th>Plan</th><th>Amount</th><th>Mode</th><th>Actions</th></tr></thead>
      <tbody>${payments.map(p => `<tr>
        <td style="font-family:monospace;font-size:11px">${p.receipt_no||'-'}</td>
        <td style="font-size:12px">${p.payment_date||'-'}</td>
        <td style="font-size:12px">${p.enrollment}</td>
        <td>${p.member_name}</td>
        <td style="font-size:12px">${p.plan||'-'}</td>
        <td style="font-weight:500">₹${Number(p.amount||0).toLocaleString('en-IN')}</td>
        <td><span class="badge active">${p.payment_mode||'Cash'}</span></td>
        <td style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="act-btn" onclick='printReceipt(${JSON.stringify(p)})'>🖨 PDF</button>
          <button class="act-btn" style="background:#25D366;color:#fff;border-color:#25D366" onclick='sendReceiptWA(${JSON.stringify(p)})'>💬 Send</button>
        </td>
      </tr>`).join('')}</tbody></table>`;
  } catch(e) { showToast('Error loading payments', 'error'); }
}

function showAddPayment() {
  ['pEnroll','pName','pPlan','pAmount','pNotes'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('pDate').value = new Date().toISOString().slice(0,10);
  document.getElementById('pMode').value = 'Cash';
  document.getElementById('payModal').style.display = 'flex';
}

function recordPaymentFor(enrollment, name, plan, fee) {
  // Switch to Payments tab first so the modal is actually visible
  navTo('payments', document.getElementById('nav-payments'));
  showAddPayment();
  document.getElementById('pEnroll').value = enrollment;
  document.getElementById('pName').value = name;
  document.getElementById('pPlan').value = plan;
  document.getElementById('pAmount').value = fee;
  if (!plan || !fee) prefillPayment();
}

async function prefillPayment() {
  const enrollment = document.getElementById('pEnroll').value.toUpperCase();
  if (!enrollment) return;
  try {
    const m = await window.api.getMemberByEnrollment(enrollment);
    if (m) {
      document.getElementById('pName').value = m.name;
      document.getElementById('pPlan').value = m.plan || '';
      document.getElementById('pAmount').value = m.fee_amount || '';
    }
  } catch(e) {}
}

async function savePayment() {
  const enrollment = document.getElementById('pEnroll').value.trim().toUpperCase();
  const amount = parseFloat(document.getElementById('pAmount').value);
  if (!enrollment || isNaN(amount) || amount <= 0) {
    showToast('Enrollment and valid amount required', 'error'); return;
  }
  // Extract plan_months from plan string e.g. "Basic - 3 Months"
  const planStr = document.getElementById('pPlan').value || '';
  const monthsMatch = planStr.match(/(\d+)\s*month/i);
  const plan_months = monthsMatch ? parseInt(monthsMatch[1]) : 1;

  const data = {
    enrollment,
    member_name: document.getElementById('pName').value,
    plan: planStr,
    plan_months,
    amount,
    payment_mode: document.getElementById('pMode').value,
    payment_date: document.getElementById('pDate').value,
    notes: document.getElementById('pNotes').value
  };
  try {
    const res = await window.api.addPayment(data);
    showToast(`Payment saved! Receipt: ${res.receipt_no} | New expiry: ${res.new_expiry || 'updated'}`, 'success');
    closeModal('payModal');
    const member = await window.api.getMemberByEnrollment(enrollment);
    await window.api.printReceipt({ ...data, receipt_no: res.receipt_no, expiry_date: res.new_expiry || (member?.expiry_date) });
    loadPayments();
    // Auto-send to owner + member WhatsApp
    const payment = { ...data, receipt_no: res.receipt_no, expiry_date: res.new_expiry || (member?.expiry_date), phone: member?.phone, whatsapp: member?.whatsapp };
    sendReceiptWA(payment);
  } catch(e) { showToast('Error saving payment', 'error'); }
}

async function printReceipt(p) {
  try {
    await window.api.printReceipt(p);
    showToast('Receipt saved as PDF');
  } catch(e) { showToast('Error generating receipt', 'error'); }
}

async function sendReceiptWA(p) {
  try {
    // Always fetch the latest member record — older payments may not have phone/whatsapp saved
    let phone = p.phone || p.whatsapp;
    let expiry = p.expiry_date;
    if (!phone || !expiry) {
      const member = await window.api.getMemberByEnrollment(p.enrollment);
      if (member) {
        phone = phone || member.whatsapp || member.phone;
        expiry = expiry || member.expiry_date;
      }
    }
    if (!phone) {
      showToast('No phone number found for ' + p.member_name + '. Add it via Members → Edit.', 'error');
      return;
    }

    showToast('Generating receipt & opening WhatsApp...', 'info');
    const res = await window.api.sendReceiptWhatsapp({ ...p, phone, whatsapp: phone, expiry_date: expiry });
    if (res.success) {
      showToast('WhatsApp opened — attach the receipt PDF from the folder that opened', 'success');
    }
  } catch(e) { showToast('Error sending receipt', 'error'); }
}

async function exportPayments() {
  try {
    const payments = await window.api.getPayments('');
    await window.api.exportPDF('payments', payments);
  } catch(e) { showToast('Export failed', 'error'); }
}

// ── In/Out Log ────────────────────────────────────────────────────────────
async function loadLogs() {
  try {
    const rows = await window.api.getAttendanceToday();
    const el = document.getElementById('logsTable');
    if (!rows || rows.length === 0) {
      el.innerHTML = '<div style="padding:30px;text-align:center;color:var(--muted)">No entries today yet.</div>';
    } else {
      el.innerHTML = `<table>
        <thead><tr><th>Enrollment</th><th>Member</th><th>In time</th><th>Out time</th><th>Duration</th><th>Status</th></tr></thead>
        <tbody>${rows.map(r => {
          const isAM = (r.in_time||'').toUpperCase().includes('AM');
          const rowClass = isAM ? 'log-row-am' : 'log-row-pm';
          const timeBadge = isAM
            ? `<span class="am-badge">AM</span>`
            : `<span class="pm-badge">PM</span>`;
          return `<tr class="${rowClass}">
            <td style="font-size:12px;font-family:monospace">${r.enrollment}</td>
            <td><strong style="font-size:13px">${r.member_name}</strong></td>
            <td style="font-size:13px">${r.in_time||'-'} ${timeBadge}</td>
            <td style="font-size:13px">${r.out_time||'—'}</td>
            <td style="font-size:12px">${r.duration_minutes ? r.duration_minutes + ' min' : '—'}</td>
            <td><span class="badge ${r.out_time ? 'left' : 'present'}">${r.out_time ? 'Left' : 'Inside'}</span></td>
          </tr>`;}).join('')}</tbody></table>`;
    }

    // Expired attempts table
    const expRows = await window.api.getExpiredAttemptsToday();
    const expEl = document.getElementById('expiredTable');
    if (!expRows || expRows.length === 0) {
      expEl.innerHTML = '<div style="padding:24px;text-align:center;color:var(--muted)">No expired membership access attempts today ✅</div>';
    } else {
      expEl.innerHTML = `<table>
        <thead><tr><th>Time</th><th>Enrollment</th><th>Member</th><th>Phone</th><th>Expired on</th><th></th></tr></thead>
        <tbody>${expRows.map(r => `<tr>
          <td style="font-size:12px">${r.time}</td>
          <td style="font-size:12px;font-family:monospace">${r.enrollment}</td>
          <td><strong style="font-size:13px">${r.member_name}</strong></td>
          <td style="font-size:12px">${r.phone||'-'}</td>
          <td><span class="badge expired-attempt">${r.expiry_date}</span></td>
          <td><button class="act-btn" onclick="recordPaymentFor('${r.enrollment}','${r.member_name}','','')">Renew now</button></td>
        </tr>`).join('')}</tbody></table>`;
    }
  } catch(e) { showToast('Error loading log', 'error'); }
}

async function exportLogs() {
  try {
    const from = new Date().toISOString().slice(0,10);
    const rows = await window.api.getAttendanceReport(from, from);
    await window.api.exportPDF('attendance', rows);
  } catch(e) { showToast('Export failed', 'error'); }
}

// ── Reports ───────────────────────────────────────────────────────────────
async function exportAttendance() {
  const from = document.getElementById('rptFrom').value;
  const to = document.getElementById('rptTo').value;
  if (!from || !to) { showToast('Select date range', 'error'); return; }
  try {
    const rows = await window.api.getAttendanceReport(from, to);
    await window.api.exportPDF('attendance', rows);
  } catch(e) { showToast('Export failed', 'error'); }
}

async function exportExpiring() {
  try {
    const all = await window.api.getMembers('');
    const today = new Date().toISOString().slice(0,10);
    const soon = new Date(); soon.setDate(soon.getDate()+30);
    const soonStr = soon.toISOString().slice(0,10);
    const expiring = all.filter(m => m.expiry_date >= today && m.expiry_date <= soonStr);
    await window.api.exportPDF('members', expiring);
  } catch(e) { showToast('Export failed', 'error'); }
}

// ── WhatsApp ──────────────────────────────────────────────────────────────
async function loadWhatsApp() {
  try {
    const all = await window.api.getMembers('');
    const today = new Date().toISOString().slice(0,10);
    const soon = new Date(); soon.setDate(soon.getDate()+30);
    const soonStr = soon.toISOString().slice(0,10);
    const expiring = all.filter(m => m.expiry_date >= today && m.expiry_date <= soonStr);
    const expired = all.filter(m => m.expiry_date && m.expiry_date < today);

    // Expiring table
    const el = document.getElementById('waTable');
    el.innerHTML = expiring.length ? `<table>
      <thead><tr><th>Member</th><th>Phone</th><th>Expiry</th><th>Days left</th><th></th></tr></thead>
      <tbody>${expiring.map(m => {
        const days = Math.ceil((new Date(m.expiry_date) - new Date()) / 86400000);
        return `<tr>
          <td><strong>${m.name}</strong></td>
          <td style="font-size:12px">${m.whatsapp||m.phone||'-'}</td>
          <td style="font-size:12px">${m.expiry_date}</td>
          <td style="font-weight:500;color:${days<=7?'var(--red)':'var(--amber)'}">${days} days</td>
          <td><button class="btn success" style="font-size:11px;padding:5px 10px" onclick='sendWA(${JSON.stringify(m)},"expiring")'>💬 Send</button></td>
        </tr>`;}).join('')}
      </tbody></table>`
    : '<div style="padding:24px;text-align:center;color:var(--muted)">No memberships expiring in 30 days 🎉</div>';

    // Expired table
    const expEl = document.getElementById('waExpiredTable');
    expEl.innerHTML = expired.length ? `<table>
      <thead><tr><th>Member</th><th>Phone</th><th>Expired on</th><th>Days ago</th><th></th></tr></thead>
      <tbody>${expired.map(m => {
        const days = Math.abs(Math.ceil((new Date(m.expiry_date) - new Date()) / 86400000));
        return `<tr>
          <td><strong>${m.name}</strong></td>
          <td style="font-size:12px">${m.whatsapp||m.phone||'-'}</td>
          <td style="font-size:12px">${m.expiry_date}</td>
          <td style="font-weight:500;color:var(--red)">${days} days ago</td>
          <td style="display:flex;gap:4px">
            <button class="btn primary" style="font-size:11px;padding:5px 10px" onclick='sendWA(${JSON.stringify(m)},"expired")'>💬 Send</button>
            <button class="act-btn" onclick="recordPaymentFor('${m.enrollment}','${m.name}','${m.plan||''}','${m.fee_amount||0}')">Renew</button>
          </td>
        </tr>`;}).join('')}
      </tbody></table>`
    : '<div style="padding:24px;text-align:center;color:var(--muted)">No expired memberships ✅</div>';

  } catch(e) { showToast('Error loading data', 'error'); }
}

// ── WhatsApp Direct Integration (whatsapp-web.js) ─────────────────────────
let waCurrentStatus = 'disconnected';

// Called once when app starts — register status listener
function initWhatsAppListeners() {
  window.api.waOnStatusUpdate((data) => {
    waCurrentStatus = data.status;
    updateWAStatusUI(data);
  });
  window.api.waOnBulkProgress((data) => {
    updateBulkProgress(data);
  });
  // Check if already connected from a previous session
  window.api.waGetStatus().then(status => {
    waCurrentStatus = status;
    updateWAStatusUI({ status });
  });
}
initWhatsAppListeners();

function updateWAStatusUI(data) {
  const dot = document.getElementById('waStatusDot');
  const text = document.getElementById('waStatusText');
  const desc = document.getElementById('waStatusDesc');
  const connectBtn = document.getElementById('waConnectBtn');
  const disconnectBtn = document.getElementById('waDisconnectBtn');
  const qrArea = document.getElementById('waQRArea');
  const qrImg = document.getElementById('waQRImg');
  if (!dot || !text) return;

  // Heartbeat pings — just keep dot green, no flicker
  if (data.status === 'connected' && data.heartbeat) {
    dot.style.background = '#1D9E75';
    dot.style.animation = 'none';
    waCurrentStatus = 'connected';
    return;
  }
  if (data.status === 'state_change') return;

  switch(data.status) {
    case 'connecting':
    case 'loading':
      dot.style.background = '#BA7517';
      dot.style.animation = 'fingerPulse 0.6s infinite';
      text.textContent = data.status === 'loading' ? 'Loading ' + (data.percent||0) + '%...' : 'Connecting...';
      desc.textContent = 'Starting WhatsApp — takes 15-30 seconds the first time...';
      if (connectBtn) connectBtn.disabled = true;
      if (qrArea) qrArea.style.display = 'none';
      break;
    case 'qr':
      dot.style.background = '#BA7517';
      dot.style.animation = 'fingerPulse 1s infinite';
      text.textContent = '📱 Scan QR code with your phone';
      desc.textContent = 'WhatsApp → ⋮ → Linked Devices → Link a Device → scan below';
      if (qrArea) qrArea.style.display = 'flex';
      if (qrImg && data.qr) qrImg.src = data.qr;
      if (connectBtn) connectBtn.style.display = 'none';
      waCurrentStatus = 'qr';
      break;
    case 'authenticated':
      dot.style.background = '#1D9E75';
      dot.style.animation = 'fingerPulse 1s infinite';
      text.textContent = '✅ Authenticated — syncing...';
      desc.textContent = 'Almost ready...';
      if (qrArea) qrArea.style.display = 'none';
      waCurrentStatus = 'authenticated';
      break;
    case 'connected':
      dot.style.background = '#1D9E75';
      dot.style.animation = 'none';
      text.textContent = '✅ WhatsApp connected';
      desc.textContent = 'Ready! Click "Send All" to deliver messages directly to all members instantly.';
      if (qrArea) qrArea.style.display = 'none';
      if (connectBtn) connectBtn.style.display = 'none';
      if (disconnectBtn) disconnectBtn.style.display = 'inline-flex';
      waCurrentStatus = 'connected';
      break;
    case 'reconnecting':
      dot.style.background = '#BA7517';
      dot.style.animation = 'fingerPulse 0.8s infinite';
      text.textContent = '⟳ Reconnecting (' + data.attempt + '/' + data.maxAttempts + ')...';
      desc.textContent = 'Connection lost — reconnecting automatically, please wait...';
      if (connectBtn) connectBtn.style.display = 'none';
      waCurrentStatus = 'disconnected';
      break;
    case 'reconnect_failed':
      dot.style.background = '#E24B4A';
      dot.style.animation = 'none';
      text.textContent = '❌ Could not reconnect';
      desc.textContent = 'Auto-reconnect failed after 5 attempts. Click below to try manually.';
      if (connectBtn) { connectBtn.disabled = false; connectBtn.style.display = 'inline-flex'; connectBtn.textContent = '📱 Reconnect'; }
      if (disconnectBtn) disconnectBtn.style.display = 'none';
      waCurrentStatus = 'disconnected';
      break;
    case 'auth_failure':
      dot.style.background = '#E24B4A';
      dot.style.animation = 'none';
      text.textContent = '❌ Authentication failed';
      desc.textContent = 'Session expired or scan failed. Click Connect to scan a new QR code.';
      if (qrArea) qrArea.style.display = 'none';
      if (connectBtn) { connectBtn.disabled = false; connectBtn.style.display = 'inline-flex'; connectBtn.textContent = '📱 Connect again'; }
      if (disconnectBtn) disconnectBtn.style.display = 'none';
      waCurrentStatus = 'disconnected';
      break;
    case 'error':
      dot.style.background = '#E24B4A';
      dot.style.animation = 'none';
      text.textContent = '❌ ' + (data.message || 'Error');
      desc.textContent = 'Make sure Google Chrome is installed, then try again.';
      if (connectBtn) { connectBtn.disabled = false; connectBtn.style.display = 'inline-flex'; connectBtn.textContent = '📱 Try again'; }
      waCurrentStatus = 'disconnected';
      break;
    case 'disconnected':
    default:
      dot.style.background = '#ccc';
      dot.style.animation = 'none';
      text.textContent = 'Not connected';
      desc.textContent = 'Connect your WhatsApp to send bulk messages directly — no browser, no manual clicking.';
      if (qrArea) qrArea.style.display = 'none';
      if (connectBtn) { connectBtn.disabled = false; connectBtn.style.display = 'inline-flex'; connectBtn.textContent = '📱 Connect WhatsApp'; }
      if (disconnectBtn) disconnectBtn.style.display = 'none';
      waCurrentStatus = 'disconnected';
      break;
  }
}

// Poll status every 10 seconds as safety net for missed events
let waStatusPollTimer = null;
function startWaStatusPolling() {
  clearInterval(waStatusPollTimer);
  waStatusPollTimer = setInterval(async () => {
    try {
      const status = await window.api.waGetStatus();
      if (status !== waCurrentStatus) {
        waCurrentStatus = status;
        updateWAStatusUI({ status });
      }
    } catch(e) {}
  }, 10000);
}
startWaStatusPolling();

async function waConnect() {
  const btn = document.getElementById('waConnectBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Starting...'; }
  showToast('Initialising WhatsApp connection...', 'info');
  try {
    await window.api.waInit();
  } catch(e) {
    showToast('Failed to start WhatsApp: ' + e.message, 'error');
    if (btn) { btn.disabled = false; btn.textContent = '📱 Connect WhatsApp'; }
  }
}

async function waDisconnectNow() {
  if (!confirm('Disconnect WhatsApp? You will need to scan the QR code again next time.')) return;
  await window.api.waDisconnect();
  showToast('WhatsApp disconnected');
}

function buildMessage(m, type) {
  const tplId = (type === 'expired') ? 'waExpiredTpl' : 'waTpl';
  const tpl = document.getElementById(tplId)?.value || 'Hi {name}! Your membership expires on {expiry}.';
  return tpl
    .replace(/{name}/g, m.name)
    .replace(/{expiry}/g, m.expiry_date||'')
    .replace(/{phone}/g, m.phone||'')
    .replace(/{plan}/g, m.plan||'')
    .replace(/{enrollment}/g, m.enrollment||'');
}

async function sendWA(m, type) {
  const phone = (m.whatsapp||m.phone||'').replace(/\D/g,'');
  if (!phone) { showToast('No phone number for ' + m.name, 'error'); return; }
  const msg = buildMessage(m, type);
  try {
    const res = await window.api.waSendMessage(phone, msg);
    if (res.method === 'direct') {
      showToast('✅ Message sent to ' + m.name, 'success');
    } else {
      showToast('WhatsApp opened for ' + m.name + ' (connect for direct send)', 'info');
    }
  } catch(e) {
    showToast('Failed to send to ' + m.name, 'error');
  }
}

async function sendBulkWA(type) {
  const all = await window.api.getMembers('');
  const today = new Date().toISOString().slice(0,10);
  const soon = new Date(); soon.setDate(soon.getDate()+30);
  const soonStr = soon.toISOString().slice(0,10);

  let list = type === 'expired'
    ? all.filter(m => m.expiry_date && m.expiry_date < today)
    : all.filter(m => m.expiry_date >= today && m.expiry_date <= soonStr);

  if (!list.length) { showToast('No members in this category', 'info'); return; }

  if (waCurrentStatus !== 'connected') {
    // Not connected — confirm fallback to browser
    const go = confirm(`WhatsApp is not connected.\n\nThis will open ${list.length} browser tabs one by one.\n\nConnect WhatsApp first for one-click bulk sending.\n\nContinue with browser method?`);
    if (!go) return;
    for (const m of list) {
      await sendWA(m, type);
      await new Promise(r => setTimeout(r, 2000));
    }
    return;
  }

  // Direct bulk send via whatsapp-web.js
  const messages = list.map(m => ({
    phone: (m.whatsapp||m.phone||'').replace(/\D/g,''),
    name: m.name,
    message: buildMessage(m, type)
  })).filter(m => m.phone);

  if (!messages.length) { showToast('No valid phone numbers found', 'error'); return; }

  // Show progress bar
  const progressEl = document.getElementById('waBulkProgress');
  const progressLog = document.getElementById('waBulkResultLog');
  if (progressEl) { progressEl.style.display = 'block'; progressLog.innerHTML = ''; }
  document.getElementById('waBulkProgressBar').style.width = '0%';
  document.getElementById('waBulkProgressText').textContent = `Sending to ${messages.length} members...`;
  document.getElementById('waBulkProgressCount').textContent = `0 / ${messages.length}`;

  showToast(`Sending to ${messages.length} members directly...`, 'info');
  const result = await window.api.waSendBulk(messages);

  if (result.success) {
    const sent = result.results.filter(r => r.success).length;
    const failed = result.results.filter(r => !r.success).length;
    showToast(`✅ Sent: ${sent} | ❌ Failed: ${failed}`, sent > 0 ? 'success' : 'error');
    document.getElementById('waBulkProgressText').textContent = `Done! ${sent} sent, ${failed} failed`;
  }
}

function updateBulkProgress(data) {
  const bar = document.getElementById('waBulkProgressBar');
  const count = document.getElementById('waBulkProgressCount');
  const log = document.getElementById('waBulkResultLog');
  if (!bar) return;
  const pct = Math.round((data.current / data.total) * 100);
  bar.style.width = pct + '%';
  count.textContent = `${data.current} / ${data.total}`;
  if (log) {
    const line = document.createElement('div');
    line.textContent = (data.success ? '✅ ' : '❌ ') + data.name;
    line.style.color = data.success ? '#1D9E75' : '#E24B4A';
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
  }
}

// ── Settings ──────────────────────────────────────────────────────────────
async function saveGymSettings() {
  try {
    const gymName = document.getElementById('sGymName').value.trim() || 'Jai Fitness';
    await window.api.saveSetting('gym_name', gymName);
    await window.api.saveSetting('owner_phone', document.getElementById('sPhone').value);
    await window.api.saveSetting('address', document.getElementById('sAddress').value);

    // Reflect gym name change live across the app
    document.querySelector('.logo strong').textContent = gymName;
    document.title = gymName;
    document.querySelector('.app-watermark').textContent =
      `CC Power Powered by Roshan Enterprises © 2026 All Rights Reserved. — ${gymName}`;

    showToast(`Settings saved! Gym name updated to "${gymName}"`, 'success');
  } catch(e) { showToast('Error saving settings', 'error'); }
}

// ── Motivational Slogans ─────────────────────────────────────────────────
let slogans = [];
async function loadSlogans() {
  try {
    const res = await fetch('data/slogans.json');
    slogans = await res.json();
  } catch(e) { slogans = ['Push harder than yesterday!', 'Sweat is progress!', 'You are stronger than you think!']; }
}
loadSlogans();

function showSlogan() {
  if (!slogans.length) return;
  const slogan = slogans[Math.floor(Math.random() * slogans.length)];
  document.getElementById('sloganText').textContent = slogan;
  document.getElementById('sloganOverlay').style.display = 'flex';
  // Auto-dismiss after 4 seconds
  clearTimeout(window._sloganTimer);
  window._sloganTimer = setTimeout(closeSlogan, 4000);
}

function closeSlogan() {
  document.getElementById('sloganOverlay').style.display = 'none';
  clearTimeout(window._sloganTimer);
}

async function changePin() {
  const cur = document.getElementById('sCurPin').value;
  const nw = document.getElementById('sNewPin').value;
  const conf = document.getElementById('sConfPin').value;
  const msg = document.getElementById('pinMsg');

  if (!cur || !nw || !conf) { msg.style.color='var(--red)'; msg.textContent='All fields required.'; return; }
  if (nw !== conf) { msg.style.color='var(--red)'; msg.textContent='New PINs do not match.'; return; }
  if (!/^\d{4}$/.test(nw)) { msg.style.color='var(--red)'; msg.textContent='PIN must be exactly 4 digits.'; return; }

  const ok = await window.api.verifyPin(cur);
  if (!ok) { msg.style.color='var(--red)'; msg.textContent='Current PIN is wrong.'; return; }

  await window.api.saveSetting('owner_pin', nw);
  msg.style.color='var(--green)';
  msg.textContent='PIN updated successfully!';
  ['sCurPin','sNewPin','sConfPin'].forEach(id => document.getElementById(id).value = '');
}

// ── Utilities ─────────────────────────────────────────────────────────────
function initials(name) {
  return (name||'JF').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
}

function closeModal(id) {
  document.getElementById(id).style.display = 'none';
  if (id === 'memberModal') stopWebcam();
}

function showToast(msg, type) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (type||'');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.className = 'toast', 3200);
}

// Keyboard shortcut: Escape to close modals
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay').forEach(m => m.style.display = 'none');
    if (document.getElementById('pinOverlay').style.display !== 'none') cancelPin();
  }
  if (e.key === 'Enter' && document.getElementById('pinOverlay').style.display !== 'none') {
    if (pinBuffer.length === 4) checkPin();
  }
});
