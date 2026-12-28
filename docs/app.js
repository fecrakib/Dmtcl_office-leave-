
var App = { token: null, user: null, current: '' };

function $(id) { return document.getElementById(id); }

/* Small DOM builder. Text is always inserted as text, never as HTML. */
function el(tag, attrs) {
  var e = document.createElement(tag), val;
  attrs = attrs || {};
  Object.keys(attrs).forEach(function (k) {
    var v = attrs[k];
    if (v == null || v === false) return;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'value') val = v;
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  });
  for (var i = 2; i < arguments.length; i++) addKid_(e, arguments[i]);
  if (val !== undefined) e.value = val;
  return e;
}
function addKid_(e, c) {
  if (c == null || c === false) return;
  if (Array.isArray(c)) c.forEach(function (x) { addKid_(e, x); });
  else e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function fmtDate(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || ''); }
function todayIso() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function initials(name) { return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(''); }
/* An administrator is also a staff member: the Admin role is added on top of the normal staff abilities. */
function roleLabel(r) { return r === 'Admin' ? 'Staff + Admin' : (r === 'Guest' ? 'Guest' : 'Staff'); }
function isAdmin() { return !!(App.user && App.user.role === 'Admin'); }
/* Guest = using the app without a login (view and everyday tools). A login is needed to apply for leave. */
var GUEST = { id: '', name: 'Guest', nameBn: '', designation: '', role: 'Guest', guest: true };
function isGuest() { return !App.user || !!App.user.guest; }

function toast(msg, isError) {
  var t = $('toast'); t.textContent = msg; t.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toast._h); toast._h = setTimeout(function () { t.className = ''; }, 3200);
}

/* Server call. Resolves with data, rejects with Error(message). The data lives in your Google Sheet; this page only talks to it over HTTPS. */
function transport_(token, action, payload) {
  if (window.DMTCL_TRANSPORT) return window.DMTCL_TRANSPORT(token, action, payload);
  var url = window.DMTCL_API_URL;
  if (!url || /PASTE_/.test(url)) return Promise.reject(new Error('The app is not connected to the server yet (config.js).'));
  /* No custom headers: this keeps the request "simple", so the browser does not need a CORS pre-check. */
  return fetch(url, { method: 'POST', body: JSON.stringify({ token: token || '', action: action, payload: payload || {} }), redirect: 'follow' })
    .then(function (r) { if (!r.ok) throw new Error('Server error (' + r.status + ')'); return r.json(); });
}
function api(action, payload) {
  return new Promise(function (resolve, reject) {
    transport_(App.token, action, payload || {}).then(function (r) {
      if (r && r.ok) return resolve(r.data);
      var e = new Error((r && r.error) || 'Request failed'); e.code = r && r.code;
      if (e.code === 'AUTH' && App.user && !App.user.guest) { App.user = null; App.token = null; saveToken_(''); showLogin('Your session has ended. Please log in again.'); }
      if (e.code === 'MUSTCHANGE' && App.user && !App.user.guest) showSetCode(App.user, App.token);
      reject(e);
    }, function (e) {
      var m = e && e.message ? e.message : 'Network error';
      reject(new Error(/Failed to fetch|NetworkError|Load failed/i.test(m) ? 'No connection to the server. Check the internet and try again.' : m));
    });
  });
}
window.hostApi = api; // used by the embedded Duty Roster page

function saveToken_(t) { try { if (t) localStorage.setItem('dmtcl_t', t); else localStorage.removeItem('dmtcl_t'); } catch (e) {} }
function loadToken_() { try { return localStorage.getItem('dmtcl_t') || ''; } catch (e) { return ''; } }

/* Disable a button while an async job runs (prevents double submits). */
function busy(btn, job, label) {
  var old = btn.textContent; btn.disabled = true; if (label) btn.textContent = label;
  return Promise.resolve().then(job).then(function (r) { btn.disabled = false; btn.textContent = old; return r; },
    function (e) { btn.disabled = false; btn.textContent = old; toast(e.message, true); throw e; });
}
function loading(root, text) { clear(root).appendChild(el('div', { class: 'empty' }, el('span', { class: 'spin' }), text || 'Loading…')); }
function fail(root, e) { clear(root).appendChild(el('div', { class: 'card empty', text: 'Could not load: ' + e.message })); }

/* Modal + confirm */
function modal(title, body, small) {
  var bg = el('div', { class: 'modalbg', role: 'dialog', 'aria-modal': 'true' });
  var box = el('div', { class: 'modalbox' + (small ? ' sm' : '') });
  var close = function () { if (bg.parentNode) bg.parentNode.removeChild(bg); };
  box.appendChild(el('div', { class: 'row between', style: 'margin-bottom:10px' },
    el('h3', { style: 'margin:0;color:#123B5D', text: title }),
    el('button', { class: 'btn ghost sm', type: 'button', onclick: close }, 'Close')));
  box.appendChild(body); bg.appendChild(box);
  bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
  document.body.appendChild(bg);
  return { close: close, box: box };
}
function confirmBox(message, yes) {
  return new Promise(function (resolve) {
    var m;
    var done = function (v) { m.close(); resolve(v); };
    m = modal('Please confirm', el('div', {},
      el('p', { text: message }),
      el('div', { class: 'row', style: 'justify-content:flex-end' },
        el('button', { class: 'btn ghost', type: 'button', onclick: function () { done(false); } }, 'Cancel'),
        el('button', { class: 'btn red', type: 'button', onclick: function () { done(true); } }, yes || 'Yes, continue'))), true);
  });
}

function avatarNode(user, big) {
  var a = el('span', { class: 'avatar' + (big ? ' lg' : '') }, initials(user && user.name));
  return a;
}
function loadPhoto(userId, avatar) {
  api('staff.photo', { userId: userId, kind: 'photo' }).then(function (d) {
    if (d && d.dataUrl) { clear(avatar); avatar.appendChild(el('img', { src: d.dataUrl, alt: '' })); }
  }, function () {});
}

/* Shift info shared by several modules */
var SHIFT_LABEL = { M: 'Morning', E: 'Evening', N: 'Night', R: 'Rest', O: 'Off', G: 'General' };
var SHIFT_TIME = { M: '06:00 – 14:00', E: '14:00 – 22:00', N: '22:00 – 06:00', R: 'Rest day', O: 'Off day', G: 'General duty' };

/* Icons: small constant SVG drawings (never built from user text). */
var ICONS = {
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.6"/><path d="M17.5 14.2c2.4.3 3.9 1.9 4.4 4.8"/>',
  group: '<circle cx="12" cy="8" r="3"/><circle cx="5.5" cy="10" r="2.3"/><circle cx="18.5" cy="10" r="2.3"/><path d="M6 20c.4-3.4 2.8-5.2 6-5.2s5.6 1.8 6 5.2"/>',
  umbrella: '<path d="M3 12a9 9 0 0118 0z"/><path d="M12 12v6.5a2 2 0 01-4 0"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
  check: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6.5l1.4 1.4 2.4-2.8M3.5 12.5l1.4 1.4 2.4-2.8M3.5 18.5l1.4 1.4 2.4-2.8"/>',
  chart: '<path d="M4 20V11M10 20V4M16 20v-6M22 20H2"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17v4M17 19h4"/>',
  more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  bell: '<path d="M6 16v-5a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.2 4-6.3 8-6.3s7.2 2.1 8 6.3"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>'
};
function icon(name, size) {
  var s = document.createElement('span'); s.className = 'ic';
  s.innerHTML = '<svg viewBox="0 0 24 24" width="' + (size || 24) + '" height="' + (size || 24) + '" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  return s;
}

/* Navigation: sidebar on wide screens, floating bar with a More menu on phones */
var NAV = [
  { id: 'dashboard', label: 'Home', icon: 'home' },
  { id: 'roster', label: 'Roster', title: 'Duty Roster', icon: 'calendar' },
  { id: 'today', label: 'Today', title: "Today's Duty", icon: 'users' },
  { id: 'leave', label: 'Leave', title: 'Leave Application', icon: 'umbrella' },
  { id: 'warmup', label: 'Warm Up', icon: 'chart' }
];
function navMeta(id) { for (var i = 0; i < NAV.length; i++) if (NAV[i].id === id) return NAV[i]; return null; }
function buildNav() {
  var nav = clear($('nav'));
  NAV.forEach(function (n) {
    if (n.admin && !isAdmin()) return;
    nav.appendChild(el('button', { type: 'button', class: n.sec ? 'sec' : '', 'data-id': n.id, onclick: function () { go(n.id); } },
      icon(n.icon, 22), el('span', { class: 'lbl', text: n.label })));
  });
  nav.hidden = false;
}
function go(id, arg) {
  App.current = id;
  var meta = navMeta(id);
  Array.prototype.forEach.call($('nav').children, function (b) {
    if (b.classList.contains('more-btn')) b.classList.toggle('on', !!(meta && meta.sec)); else b.classList.toggle('on', b.getAttribute('data-id') === id);
  });
  var root = clear($('view'));
  window.scrollTo(0, 0);
  var fn = window['view_' + id];
  if (fn) fn(root, arg);
  if (isAdmin() && (id === 'dashboard' || id === 'leave')) refreshBell();
}

function logout() {
  api('auth.logout').catch(function () {}).then(function () {
    App.user = null; App.token = ''; saveToken_(''); startGuest(); toast('You have been logged out.');
  });
}

/* Ask for a login, then continue with `after` (for example the leave application form). */
function requireLogin(after, message) {
  App.after = after || null;
  showLogin(message || 'Log in to apply for leave.');
}

function openMenu() {
  var scrim = el('div', { class: 'scrim' }), box = el('aside', { class: 'drawer', role: 'dialog', 'aria-label': 'Menu' });
  var close = function () { if (scrim.parentNode) scrim.parentNode.removeChild(scrim); if (box.parentNode) box.parentNode.removeChild(box); };
  var av = el('span', { class: 'avatar' }, initials(App.user.name)); if (!isGuest()) loadPhoto(App.user.id, av);
  box.appendChild(el('div', { class: 'me' }, av, el('div', {}, el('b', { text: App.user.name }),
    el('div', { class: 'muted', text: isGuest() ? 'Viewing without a login' : roleLabel(App.user.role) + (App.user.designation ? ' · ' + App.user.designation : '') }))));
  NAV.forEach(function (n) {
    if (n.admin && !isAdmin()) return;
    box.appendChild(el('button', { type: 'button', class: 'mi' + (App.current === n.id ? ' on' : ''), onclick: function () { close(); go(n.id); } }, icon(n.icon, 22), n.title || n.label));
  });
  if (isGuest()) {
    box.appendChild(el('button', { type: 'button', class: 'mi', onclick: function () { close(); requireLogin(null, 'Log in with your name and secret code.'); } }, icon('user', 22), 'Log in'));
  } else {
    box.appendChild(el('button', { type: 'button', class: 'mi', onclick: function () { close(); go('staff', { profile: App.user.id }); } }, icon('user', 22), 'My profile'));
    box.appendChild(el('button', { type: 'button', class: 'mi', onclick: function () { close(); logout(); } }, icon('logout', 22), 'Log out'));
  }
  box.appendChild(el('button', { type: 'button', class: 'mi', onclick: function () { close(); installApp(); } }, icon('more', 22), 'Install on phone'));
  scrim.addEventListener('click', close);
  document.body.appendChild(scrim); document.body.appendChild(box);
}

/* Bell: administrators see how many leave applications wait for them. */
function setBell(n) { var b = $('bellBadge'); b.textContent = n > 99 ? '99+' : String(n); b.hidden = !n; }
function refreshBell() {
  if (!isAdmin()) return setBell(0);
  api('leave.pending').then(function (rows) { setBell(rows.length); }, function () {});
}

function showShell_() {
  $('userbar').hidden = false; buildNav();
}
/* No login: everything can be viewed and used; applying for leave asks for a login. */
function startGuest() {
  App.user = GUEST; App.token = ''; saveToken_('');
  $('barTitle').textContent = 'Guest · log in only to apply for leave';
  $('loginBtn').hidden = false; $('bellBtn').hidden = true;
  showShell_(); setBell(0); go('dashboard');
}
function start(user, token) {
  if (user.mustChange) return showSetCode(user, token || App.token);
  App.user = user; if (token) { App.token = token; saveToken_(token); }
  $('barTitle').textContent = user.name + '  ·  ' + roleLabel(user.role);
  $('loginBtn').hidden = true; $('bellBtn').hidden = false;
  showShell_(); setBell(0); refreshBell();
  var after = App.after; App.after = null;
  if (after && user.missing && user.missing.length) {
    // Applying for leave needs a complete profile: finish it first, then continue to the leave form.
    App.afterProfile = after; toast('Please complete your profile first.', true); go('staff', { profile: user.id, needProfile: true });
  } else if (after) after(); else go('dashboard');
}
function boot() {
  var mb = clear($('menuBtn')); mb.appendChild(icon('menu', 30));
  var bb = $('bellBtn'); bb.insertBefore(icon('bell', 28), bb.firstChild);
  mb.addEventListener('click', function () { if (App.user) openMenu(); });
  bb.addEventListener('click', function () { if (isAdmin()) go('leave'); });
  $('loginBtn').addEventListener('click', function () { requireLogin(null, 'Log in with your name and secret code.'); });
  var t = loadToken_();
  if (!t) return startGuest();
  App.token = t;
  api('auth.me').then(function (u) { start(u); }, function () { startGuest(); });
}

/* Install on the home screen: Android shows the real install prompt; iPhone has to use Safari's Share menu. */
var deferredInstall_ = null;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall_ = e; });
function installApp() {
  if (deferredInstall_) { deferredInstall_.prompt(); deferredInstall_ = null; return; }
  var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (standalone) return toast('The app is already installed.');
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  modal('Install on your phone', el('div', {}, ios
    ? [el('p', { text: 'iPhone / iPad (use Safari):' }), el('ol', {}, el('li', { text: 'Tap the Share button (square with an arrow).' }), el('li', { text: 'Choose "Add to Home Screen".' }), el('li', { text: 'Tap "Add". The DMTCL icon appears on your home screen.' }))]
    : [el('p', { text: 'Android (use Chrome):' }), el('ol', {}, el('li', { text: 'Tap the ⋮ menu at the top right of Chrome.' }), el('li', { text: 'Choose "Install app" (or "Add to Home screen").' }), el('li', { text: 'Tap "Install". The DMTCL icon appears on your home screen.' }))]), true);
}


function showLogin(message) {
  $('userbar').hidden = true; $('nav').hidden = true;
  var root = $('view'); loading(root);
  api('public.info').then(function (info) {
    var sel = el('select', { id: 'lgUser', 'aria-label': 'Your name' }, el('option', { value: '' }, 'Select your name'));
    info.users.forEach(function (u) { sel.appendChild(el('option', { value: u.id }, u.name)); });
    var code = el('input', { id: 'lgCode', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'current-password', placeholder: '6-digit secret code' });
    var btn = el('button', { class: 'btn', type: 'button', style: 'width:100%' }, 'Log in');
    var go1 = function () {
      if (!sel.value) return toast('Select your name.', true);
      if (!/^\d{6}$/.test(code.value)) return toast('Enter your 6-digit code.', true);
      busy(btn, function () { return api('auth.login', { userId: sel.value, code: code.value }); }, 'Logging in…')
        .then(function (r) { start(r.user, r.token); }, function () { code.value = ''; });
    };
    btn.addEventListener('click', go1);
    code.addEventListener('keydown', function (e) { if (e.key === 'Enter') go1(); });
    clear(root).appendChild(el('div', { class: 'login' },
      el('div', { class: 'card' },
        el('h2', { class: 'title', text: 'Log in' }),
        el('p', { class: 'sub', text: message || 'Select your name and enter your secret code.' }),
        el('div', { class: 'form' }, el('div', { class: 'full' }, el('label', { for: 'lgUser' }, 'Name'), sel),
          el('div', { class: 'full' }, el('label', { for: 'lgCode' }, 'Secret code'), code)),
        el('div', { style: 'margin-top:14px' }, btn),
        el('p', { class: 'muted', style: 'margin-top:14px' }, 'New staff member, or your profile is not complete yet? ',
          el('a', { href: '#', onclick: function (e) { e.preventDefault(); showRegister(info); } }, 'Create / complete your profile')),
        el('p', { class: 'muted', style: 'margin-top:6px' }, 'First time? Ask the administrator for your starting code. You will choose your own code after you log in.'),
        el('p', { style: 'margin-top:10px' }, el('a', { href: '#', onclick: function (e) { e.preventDefault(); App.after = null; startGuest(); } }, '← Continue without logging in')))));
  }, function (e) { fail(root, e); });
}

function showRegister(info) {
  var root = clear($('view'));
  var f = {};
  function field(id, label, attrs, full) {
    f[id] = el('input', Object.assign({ id: 'rg' + id }, attrs || {}));
    return el('div', { class: full ? 'full' : '' }, el('label', { for: 'rg' + id }, label), f[id]);
  }
  function fileField(id, label) {
    f[id] = el('input', { id: 'rg' + id, type: 'file', accept: 'image/png,image/jpeg,image/webp' });
    return el('div', {}, el('label', { for: 'rg' + id }, label), f[id]);
  }
  var grp = el('select', { id: 'rgGroup' }, el('option', { value: '' }, 'Select group'));
  info.groups.forEach(function (g) { grp.appendChild(el('option', { value: g.id }, g.name)); });
  var btn = el('button', { class: 'btn green', type: 'button' }, 'Create profile');
  root.appendChild(el('div', { class: 'login', style: 'max-width:640px' }, el('div', { class: 'card' },
    el('h2', { class: 'title', text: 'Create your profile' }),
    el('p', { class: 'sub', text: 'Choose a 6-digit secret code. You will use it to log in. Your office join key comes from the administrator.' }),
    el('div', { class: 'form' },
      field('Name', 'Full name (English)', { maxlength: '80' }), field('Designation', 'Designation', { maxlength: '60', placeholder: 'e.g. SSM (Lift)' }),
      field('EmployeeID', 'Employee ID (optional)', { maxlength: '30' }), field('Mobile', 'Mobile number', { inputmode: 'tel', maxlength: '14', placeholder: '01XXXXXXXXX' }),
      el('div', {}, el('label', { for: 'rgGroup' }, 'Group'), grp),
      el('div', { class: 'full' }, el('b', { text: 'ছুটির আবেদনে এই তথ্য নিজে নিজে বসবে' }), el('div', { class: 'muted', text: 'Used to fill your leave application automatically.' })),
      field('NameBn', 'নাম (বাংলায়)', { maxlength: '80' }), field('DesignationBn', 'পদবী (বাংলায়)', { maxlength: '80' }),
      field('Village', 'গ্রাম / বাসা', { maxlength: '80' }), field('Post', 'ডাকঘর', { maxlength: '60' }),
      field('Ward', 'ওয়ার্ড / ইউনিয়ন (ঐচ্ছিক)', { maxlength: '40' }), field('Upazila', 'থানা / উপজেলা', { maxlength: '60' }),
      field('District', 'জেলা', { maxlength: '60' }),
      fileField('Photo', 'Profile photo (optional)'), fileField('Signature', 'Signature image (optional)'),
      field('JoinKey', 'Office join key', { type: 'password', maxlength: '40' }),
      field('Code', '6-digit secret code', { type: 'password', inputmode: 'numeric', maxlength: '6' }),
      field('Code2', 'Repeat the code', { type: 'password', inputmode: 'numeric', maxlength: '6' })),
    el('div', { class: 'row', style: 'margin-top:14px' }, btn,
      el('button', { class: 'btn ghost', type: 'button', onclick: function () { showLogin(); } }, 'Back to login')))));
  btn.addEventListener('click', function () {
    var p = { name: f.Name.value, designation: f.Designation.value, employeeId: f.EmployeeID.value, mobile: f.Mobile.value,
      groupId: grp.value, joinKey: f.JoinKey.value, code: f.Code.value,
      nameBn: f.NameBn.value, designationBn: f.DesignationBn.value, village: f.Village.value, post: f.Post.value, ward: f.Ward.value, upazila: f.Upazila.value, district: f.District.value };
    var need = [['nameBn', 'Bangla name'], ['designationBn', 'Bangla designation'], ['village', 'village'], ['post', 'post office'], ['upazila', 'upazila'], ['district', 'district']];
    for (var q = 0; q < need.length; q++) if (!String(p[need[q][0]]).trim()) return toast('Please fill in: ' + need[q][1] + '.', true);
    if (!/^\d{6}$/.test(p.code)) return toast('The code must be exactly 6 digits.', true);
    if (p.code !== f.Code2.value) return toast('The two codes do not match.', true);
    busy(btn, function () {
      return api('auth.register', p).then(function (r) {
        App.token = r.token;
        var jobs = [];
        if (f.Photo.files[0]) jobs.push(shrinkImage(f.Photo.files[0], 256, 256, 'image/jpeg').then(function (url) { return api('staff.upload', { userId: r.user.id, kind: 'photo', dataUrl: url }); }));
        if (f.Signature.files[0]) jobs.push(shrinkImage(f.Signature.files[0], 360, 120, 'image/png').then(function (url) { return api('staff.upload', { userId: r.user.id, kind: 'signature', dataUrl: url }); }));
        return Promise.all(jobs).catch(function () { toast('Profile created, but an image could not be saved. Add it later in your profile.', true); }).then(function () { return r; });
      });
    }, 'Saving…').then(function (r) { toast('Profile created.'); start(r.user, r.token); }, function () {});
  });
}

/* First login with the starting code: the person must choose their own 6-digit code. */
function showSetCode(user, token) {
  App.token = token; saveToken_(token);
  $('userbar').hidden = true; $('nav').hidden = true;
  var a = el('input', { id: 'scNew', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'new-password', placeholder: 'New 6-digit code' });
  var b = el('input', { id: 'scRep', type: 'password', inputmode: 'numeric', maxlength: '6', autocomplete: 'new-password', placeholder: 'Repeat the new code' });
  var btn = el('button', { class: 'btn green', type: 'button', style: 'width:100%' }, 'Save my code');
  var go1 = function () {
    if (!/^\d{6}$/.test(a.value)) return toast('The code must be exactly 6 digits.', true);
    if (a.value !== b.value) return toast('The two codes do not match.', true);
    busy(btn, function () { return api('auth.setFirstCode', { newCode: a.value }); }, 'Saving…').then(function (u) {
      toast('Your code is saved. Use it from now on.');
      start(u, token);
      if (u.missing && u.missing.length) go('staff', { profile: u.id });
    }, function () {});
  };
  btn.addEventListener('click', go1);
  b.addEventListener('keydown', function (e) { if (e.key === 'Enter') go1(); });
  clear($('view')).appendChild(el('div', { class: 'login' }, el('div', { class: 'card' },
    el('h2', { class: 'title', text: 'Set your own secret code' }),
    el('p', { class: 'sub', text: 'Hello ' + user.name + '. You signed in with the starting code. Choose a new 6-digit code that only you know. You will use it every time from now on.' }),
    el('div', { class: 'form' }, el('div', { class: 'full' }, el('label', { for: 'scNew' }, 'New code'), a), el('div', { class: 'full' }, el('label', { for: 'scRep' }, 'Repeat the code'), b)),
    el('div', { style: 'margin-top:14px' }, btn))));
}


var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtLong(iso) { var p = String(iso).split('-'); return p.length === 3 ? (+p[2]) + ' ' + MON[+p[1] - 1] + ', ' + p[0] : iso; }

function view_dashboard(root) {
  loading(root);
  api('dashboard').then(function (d) {
    var u = App.user;
    var av = el('span', { class: 'avatar xl' }, initials(u.name)); if (!isGuest()) loadPhoto(u.id, av);
    function tile(cls, ic, label, sub, fn, badge) {
      return el('button', { type: 'button', class: 'tile ' + cls, onclick: fn }, el('span', { class: 'tic' }, icon(ic, 24)),
        el('span', { class: 'tt' }, el('b', { text: label }), badge ? el('span', { class: 'badge b-Pending', style: 'margin-left:6px', text: String(badge) }) : null, sub ? el('div', { class: 'muted', style: 'font-size:12px;font-weight:400', text: sub }) : null),
        el('span', { class: 'chev' }, icon('chev', 18)));
    }
    var duty = el('div', {});
    ['M', 'E', 'N', 'G', 'R', 'O'].forEach(function (k) {
      var names = d.todayDuty[k] || [];
      if (!names.length && k === 'G') return;
      duty.appendChild(el('div', { class: 'item' },
        el('div', {}, el('span', { class: 'badge sh-' + k, text: k }), ' ', el('b', { text: SHIFT_LABEL[k] }), ' ', el('span', { class: 'muted', text: SHIFT_TIME[k] })),
        el('div', { class: 'muted', style: 'text-align:right', text: names.length ? names.join(', ') : '—' })));
    });
    var my = d.myLeave;
    clear(root).appendChild(el('div', {},
      el('section', { class: 'welcome' },
        el('div', { class: 'wl' }, el('div', { class: 'avwrap' }, av, el('span', { class: 'online-dot' })),
          el('div', {}, el('div', { class: 'wsm', text: isGuest() ? 'Welcome,' : 'Welcome Back,' }), el('div', { class: 'wname', text: u.name }),
            isGuest() ? el('button', { class: 'btn sm', type: 'button', style: 'background:#fff;color:#0E3763;margin-top:6px', onclick: function () { requireLogin(function () { go('leave', { apply: true }); }, 'Log in to apply for leave.'); } }, 'Log in to apply for leave')
              : el('div', { class: 'wrole', text: roleLabel(u.role) + (u.designation ? ' • ' + u.designation : '') }))),
        el('div', { class: 'wdate' }, icon('calendar', 34), el('div', {}, el('div', { class: 'wsm', text: 'Today' }), el('div', { class: 'wd', text: fmtLong(d.today) })))),
      el('section', { class: 'dutycard' }, el('div', { class: 'dc-head' }, el('b', { text: "Today's Duty" }), el('span', { class: 'dc-date', text: fmtLong(d.today) })),
        el('div', { class: 'dc-row' }, ['M', 'E', 'N'].map(function (k) { return el('div', { class: 'dc-sh' }, el('div', { class: 'dc-ic dc-' + k, text: k === 'M' ? '☀' : (k === 'E' ? '🌇' : '🌙') }), el('b', { text: SHIFT_LABEL[k] }), el('div', { text: SHIFT_TIME[k] })); }))),
      el('div', { class: 'tiles tiles3' },
        tile('tl-blue', 'calendar', 'Duty Roster', '', function () { go('roster'); }),
        tile('tl-green', 'umbrella', 'Leave Application', '', function () { go('leave'); }, isAdmin() ? d.leavePending : 0),
        tile('tl-amber', 'chart', 'Warm Up Report', '', function () { go('warmup'); }),
        tile('tl-violet', 'users', 'Staff Directory', '', function () { go('staff'); }),
        tile('tl-cyan', 'chart', 'Reports', '', function () { go('leave', isAdmin() ? { tab: 'monthly' } : undefined); }),
        tile('tl-leaf', 'more', 'More', '', function () { openMenu(); })),
      el('div', { class: 'grid g2' },
        el('div', { class: 'card' }, el('div', { class: 'row between' }, el('h3', { style: 'margin:0', text: "Today's duty" }), el('button', { class: 'link', type: 'button', onclick: function () { go('today'); } }, 'Open ›')), duty),
        el('div', { class: 'card' }, el('h3', { text: 'My leave this year' }),
          my ? el('div', { class: 'row' }, el('span', { class: 'badge', text: 'Entitled: ' + my.entitled }), el('span', { class: 'badge b-Approved', text: 'Taken: ' + my.taken }),
              el('span', { class: 'badge', text: 'Remaining: ' + my.remaining }), my.pending ? el('span', { class: 'badge b-Pending', text: 'Waiting for approval: ' + my.pending }) : null)
            : el('p', { class: 'muted', text: 'Log in to see your own leave balance and history.' })))));
  }, function (e) { fail(root, e); });
}


function view_staff(root, arg) {
  if (arg && arg.profile) return showProfile(root, arg.profile, arg);
  loading(root);
  api('staff.list').then(function (d) {
    var q = el('input', { type: 'search', placeholder: 'Search by name, designation or mobile', 'aria-label': 'Search staff' });
    var gsel = el('select', { 'aria-label': 'Group' }, el('option', { value: '' }, 'All groups'));
    d.groups.forEach(function (g) { gsel.appendChild(el('option', { value: g.id }, g.name + ' (' + g.count + ')')); });
    var body = el('tbody', {});
    var count = el('span', { class: 'badge' });
    function draw() {
      var t = q.value.trim().toLowerCase(), g = gsel.value, n = 0;
      clear(body);
      d.users.forEach(function (u) {
        if (g && u.groupId !== g) return;
        if (t && (u.name + ' ' + u.designation + ' ' + u.mobile + ' ' + u.employeeId).toLowerCase().indexOf(t) < 0) return;
        n++;
        body.appendChild(el('tr', { style: 'cursor:pointer', onclick: function () { go('staff', { profile: u.id }); } },
          el('td', {}, el('b', { text: u.name }), el('div', { class: 'muted', text: u.designation })),
          el('td', { text: u.employeeId }), el('td', { text: u.mobile }), el('td', { text: u.groupName }),
          isAdmin() ? el('td', {}, el('span', { class: 'badge', text: roleLabel(u.role) }), ' ', el('span', { class: 'badge b-' + (u.status === 'Active' ? 'Approved' : 'Cancelled'), text: u.status })) : null));
      });
      if (!n) body.appendChild(el('tr', {}, el('td', { colspan: '5', class: 'empty', text: 'No staff match.' })));
      count.textContent = n + ' shown';
    }
    q.addEventListener('input', draw); gsel.addEventListener('change', draw); draw();
    clear(root).appendChild(el('div', {},
      el('h2', { class: 'title', text: 'Staff' }),
      el('p', { class: 'sub', text: d.totals.active + ' active of ' + d.totals.total + ' registered. Tap a row to open the profile.' }),
      el('div', { class: 'card' },
        el('div', { class: 'form' }, el('div', {}, el('label', {}, 'Search'), q), el('div', {}, el('label', {}, 'Group'), gsel)),
        el('div', { style: 'margin-top:8px' }, count)),
      el('div', { class: 'card tablewrap' }, el('table', { class: 't' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Name' }), el('th', { text: 'Employee ID' }), el('th', { text: 'Mobile' }), el('th', { text: 'Group' }), isAdmin() ? el('th', { text: 'Role / Status' }) : null)), body)),
      isAdmin() ? el('div', { class: 'card', id: 'groupCard' }, el('h3', { text: 'Add a group' }), groupAdder()) : null,
      isAdmin() ? joinKeyCard() : null));
    if (arg && arg.groups) { (document.getElementById('groupCard') || gsel).scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }, function (e) { fail(root, e); });
}

/* The office join key that new staff need when they create their own profile. */
function joinKeyCard() {
  var out = el('div', { class: 'muted', text: 'New staff need this key to create their own profile. Staff already in the list do not need it.' });
  var show = el('button', { class: 'btn teal sm', type: 'button' }, 'Show join key');
  var nk = el('input', { placeholder: 'New key (6 to 40 letters or digits)', maxlength: '40', 'aria-label': 'New join key' });
  var chg = el('button', { class: 'btn ghost sm', type: 'button' }, 'Change key');
  function showKey(r) { clear(out).appendChild(el('div', {}, 'Join key: ', el('b', { style: 'font-size:20px;letter-spacing:1px', text: r.joinKey }))); }
  show.addEventListener('click', function () { api('admin.joinKey').then(showKey, function (e) { toast(e.message, true); }); });
  chg.addEventListener('click', function () { busy(chg, function () { return api('admin.setJoinKey', { key: nk.value }); }).then(function (r) { nk.value = ''; showKey(r); toast('Join key changed.'); }, function () {}); });
  return el('div', { class: 'card' }, el('h3', { text: 'Office join key' }), out, el('div', { style: 'margin-top:8px' }, show),
    el('div', { class: 'row', style: 'margin-top:10px' }, el('div', { class: 'sp' }, nk), chg));
}

function groupAdder() {
  var name = el('input', { placeholder: 'New group name', maxlength: '40', 'aria-label': 'New group name' });
  var btn = el('button', { class: 'btn teal', type: 'button' }, 'Add group');
  btn.addEventListener('click', function () {
    busy(btn, function () { return api('groups.create', { name: name.value }); }).then(function () { toast('Group added.'); go('staff'); }, function () {});
  });
  return el('div', { class: 'row' }, el('div', { class: 'sp' }, name), btn);
}

/* Read an image file and shrink it in the browser before upload. */
function shrinkImage(file, maxW, maxH, mime) {
  return new Promise(function (resolve, reject) {
    var r = new FileReader();
    r.onerror = function () { reject(new Error('Could not read the image.')); };
    r.onload = function () {
      var img = new Image();
      img.onerror = function () { reject(new Error('This file is not a supported image.')); };
      img.onload = function () {
        var k = Math.min(1, maxW / img.width, maxH / img.height), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var x = c.getContext('2d');
        if (mime === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(mime, 0.85));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  });
}

function uploadBox(user, kind, title, maxW, maxH, mime, canEdit) {
  var holder = el('div', { class: kind === 'photo' ? '' : 'sigprev', style: 'min-height:60px' });
  var file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': title });
  var btn = el('button', { class: 'btn teal sm', type: 'button' }, 'Upload ' + title.toLowerCase());
  function show(url) {
    clear(holder);
    if (kind === 'photo') { var a = el('span', { class: 'avatar lg' }, initials(user.name)); if (url) { clear(a); a.appendChild(el('img', { src: url, alt: '' })); } holder.appendChild(a); }
    else holder.appendChild(url ? el('img', { src: url, alt: 'Signature', style: 'max-width:180px;max-height:60px;border:1px dashed #999;padding:2px;background:#fafafa' }) : el('span', { class: 'muted', text: 'No signature saved.' }));
  }
  show('');
  api('staff.photo', { userId: user.id, kind: kind }).then(function (d) { if (d && d.dataUrl) show(d.dataUrl); }, function () {});
  btn.addEventListener('click', function () {
    if (!file.files[0]) return toast('Choose an image first.', true);
    busy(btn, function () {
      return shrinkImage(file.files[0], maxW, maxH, mime).then(function (url) { return api('staff.upload', { userId: user.id, kind: kind, dataUrl: url }).then(function () { show(url); toast(title + ' saved.'); }); });
    }, 'Saving…').catch(function () {});
  });
  return el('div', { class: 'card', style: 'margin:0' }, el('h3', { text: title }), holder,
    canEdit ? el('div', { style: 'margin-top:8px' }, file, el('div', { style: 'margin-top:8px' }, btn)) : null);
}

function showProfile(root, userId, arg) {
  loading(root);
  Promise.all([api('staff.get', { userId: userId }), api('staff.list')]).then(function (res) {
    var u = res[0], groups = res[1].groups, mine = u.id === App.user.id, canEdit = mine || isAdmin(), f = {};
    function inp(key, label, attrs) {
      f[key] = el('input', Object.assign({ id: 'pf' + key, value: u[key] || '', maxlength: '100' }, attrs || {}, canEdit ? {} : { readonly: true }));
      return el('div', {}, el('label', { for: 'pf' + key }, label), f[key]);
    }
    function sel(key, label, opts) {
      f[key] = el('select', { id: 'pf' + key, disabled: !isAdmin() });
      opts.forEach(function (o) { f[key].appendChild(el('option', { value: o[0] }, o[1])); });
      f[key].value = u[key] || '';
      return el('div', {}, el('label', { for: 'pf' + key }, label), f[key]);
    }
    var fields = [inp('name', 'Name (English)'), inp('nameBn', 'Name (Bangla, for leave form)'), inp('designation', 'Designation'),
      inp('designationBn', 'Designation (Bangla, for leave form)'), inp('employeeId', 'Employee ID'), inp('mobile', 'Mobile', { inputmode: 'tel' })];
    if (u.village !== undefined) fields.push(inp('village', 'Village / house'), inp('post', 'Post office'), inp('ward', 'Ward / union'), inp('upazila', 'Thana / upazila'), inp('district', 'District'));
    if (isAdmin()) {
      fields.push(sel('groupId', 'Group', groups.map(function (g) { return [g.id, g.name]; })),
        sel('role', 'Role', [['User', 'Staff'], ['Admin', 'Staff + Admin (approves leave, reports)']]),
        sel('status', 'Status', [['Active', 'Active'], ['Inactive', 'Inactive']]),
        sel('rosterGroup', 'Roster group', [['', 'Not in roster'], ['1', 'Group 1'], ['2', 'Group 2'], ['3', 'Group 3'], ['4', 'Group 4'], ['G', 'General duty']]),
        inp('rosterOrder', 'Roster order (number)', { inputmode: 'numeric' }));
    }
    if (u.lockedAdmin) { f.role.disabled = true; f.status.disabled = true; f.name.readOnly = true; }
    var save = el('button', { class: 'btn green', type: 'button' }, 'Save profile');
    save.addEventListener('click', function () {
      var p = { userId: u.id };
      Object.keys(f).forEach(function (k) { if (!f[k].disabled) p[k] = f[k].value; });
      busy(save, function () { return api('staff.update', p); }, 'Saving…').then(function (nu) {
        toast('Profile saved.'); if (mine) { App.user = nu; $('barTitle').textContent = nu.name + '  ·  ' + roleLabel(nu.role); }
        if (mine && App.afterProfile) {
          if (nu.missing && nu.missing.length) { toast('Still missing: ' + nu.missing.join(', ') + '.', true); return; }
          var next = App.afterProfile; App.afterProfile = null; next();
        }
      }, function () {});
    });
    var extra = [];
    if (mine) {
      var cur = el('input', { type: 'password', inputmode: 'numeric', maxlength: '6', placeholder: 'Current code', 'aria-label': 'Current code' });
      var nw = el('input', { type: 'password', inputmode: 'numeric', maxlength: '6', placeholder: 'New 6-digit code', 'aria-label': 'New code' });
      var cb = el('button', { class: 'btn', type: 'button' }, 'Change code');
      cb.addEventListener('click', function () {
        if (!/^\d{6}$/.test(nw.value)) return toast('The new code must be 6 digits.', true);
        busy(cb, function () { return api('staff.setCode', { currentCode: cur.value, newCode: nw.value }); }).then(function () { cur.value = ''; nw.value = ''; toast('Code changed.'); }, function () {});
      });
      extra.push(el('div', { class: 'card' }, el('h3', { text: 'Change my secret code' }), el('div', { class: 'form' }, cur, nw), el('div', { style: 'margin-top:10px' }, cb)));
    }
    if (isAdmin() && !mine) {
      var rb = el('button', { class: 'btn amber', type: 'button' }, 'Reset secret code');
      rb.addEventListener('click', function () {
        confirmBox('Create a new secret code for ' + u.name + '? The old code stops working.', 'Reset code').then(function (ok) {
          if (!ok) return;
          busy(rb, function () { return api('staff.resetCode', { userId: u.id }); }).then(function (r) {
            modal('New code', el('div', {}, el('p', { text: 'Give this code to ' + u.name + '. It is shown only once.' }), el('div', { class: 'val', style: 'font-size:34px;letter-spacing:6px;text-align:center', text: r.code })), true);
          }, function () {});
        });
      });
      var db = el('button', { class: 'btn ghost', type: 'button' }, 'Reset to starting code');
      db.addEventListener('click', function () {
        confirmBox('Set the starting code for ' + u.name + '? They must choose a new code at their next login.', 'Reset').then(function (ok) {
          if (!ok) return;
          busy(db, function () { return api('staff.resetCode', { userId: u.id, useDefault: true }); }).then(function (r) {
            modal('Starting code', el('div', {}, el('p', { text: u.name + ' can now log in with this code and will be asked to choose a new one.' }), el('div', { class: 'val', style: 'font-size:34px;letter-spacing:6px;text-align:center', text: r.code })), true);
          }, function () {});
        });
      });
      extra.push(el('div', { class: 'card' }, el('h3', { text: 'Administrator tools' }), el('div', { class: 'row' }, rb, db)));
    }
    clear(root).appendChild(el('div', {},
      (arg && arg.needProfile && u.missing && u.missing.length) ? el('div', { class: 'card', style: 'border-left:5px solid #D28B25' }, el('b', { text: 'Complete your profile to apply for leave.' }),
        el('div', { text: 'Still needed: ' + u.missing.join(', ') + '. After you press Save profile, the leave form opens.' })) : null,
      el('div', { class: 'row between' }, el('h2', { class: 'title', text: u.name }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('staff'); } }, 'Back to staff')),
      el('p', { class: 'sub', text: u.designation + (u.groupName ? ' · ' + u.groupName : '') + ' · ' + roleLabel(u.role) + (u.lockedAdmin ? ' (always administrator)' : '') }),
      el('div', { class: 'card' }, el('div', { class: 'form' }, fields), canEdit ? el('div', { style: 'margin-top:12px' }, save) : null),
      canEdit ? el('div', { class: 'grid g2' }, uploadBox(u, 'photo', 'Profile photo', 256, 256, 'image/jpeg', true), uploadBox(u, 'signature', 'Signature', 360, 120, 'image/png', true)) : null,
      extra));
  }, function (e) { fail(root, e); });
}


var ModCache = {};
function getModule(name) {
  if (ModCache[name]) return Promise.resolve(ModCache[name]);
  return api('module.html', { name: name }).then(function (r) {
    if (name === 'leave' && !/setViewMode/.test(r.html || '')) throw new Error('The server returned a wrong or old leave form. In Apps Script paste the correct ModuleLeave.html and deploy a New version of THIS app\'s deployment.');
    ModCache[name] = r.html; return r.html;
  });
}
/* Loads an original page (leave form / roster) into an iframe, then calls ready(window). */
function mountModule(name, ifr, ready) {
  return getModule(name).then(function (html) {
    ifr.addEventListener('load', function () { try { ready(ifr.contentWindow); } catch (e) { toast('Form error: ' + e.message, true); } }, { once: true });
    ifr.srcdoc = html;
  });
}

/* On phones each table row becomes a small card (label: value), so nothing is cut off or needs side-scrolling. */
function stackify(box) {
  [].forEach.call(box.querySelectorAll('table.t'), function (t) {
    var h = [].map.call(t.querySelectorAll('thead th'), function (th) { return th.textContent; });
    [].forEach.call(t.querySelectorAll('tbody tr'), function (tr) { [].forEach.call(tr.children, function (td, i) { if (h[i]) td.setAttribute('data-l', h[i]); }); });
    t.classList.add('stack');
  });
}

function view_leave(root, arg) {
  if (arg && arg.apply) return leaveApply(root);
  if (arg && arg.tab === 'monthly') return leaveMonthly(root);
  if (arg && arg.tab === 'annual') return leaveAnnual(root);
  loading(root);
  api('leave.summary', { year: (arg && arg.year) || '' }).then(function (d) {
    var hist = el('div', {}), pend = el('div', {});
    var yr = yearInput(d.year), yrBtn = el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('leave', { year: yr.value }); } }, 'Show');
    var body = el('tbody', {});
    d.rows.forEach(function (r) {
      var can = r.userId === App.user.id || isAdmin();
      body.appendChild(el('tr', { class: r.userId === App.user.id ? 'sel' : '' },
        el('td', {}, el('b', { text: r.name }), el('div', { class: 'muted', text: r.designation })),
        el('td', {}, el('span', { text: String(r.taken), style: 'font-weight:700;font-size:18px' }), r.other ? el('div', { class: 'muted', text: '+ ' + r.other + ' other' }) : null),
        el('td', { text: String(r.remaining), style: 'font-weight:700;font-size:18px;color:#0B6B4F' }),
        el('td', {}, can ? el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { showHistoryModal(r, function () { go('leave'); }, d.entitled); } }, 'History') : el('span', { class: 'muted', text: '—' }))));
    });
    clear(root).appendChild(el('div', {},
      el('div', { class: 'row between' }, el('div', {}, el('h2', { class: 'title', text: isAdmin() ? 'Leave dashboard' : 'My leave' }),
        el('p', { class: 'sub', text: (isAdmin() ? '' : 'Only you can see your own leave history. ') + 'Casual leave (CL): ' + d.entitled + ' days in ' + d.year + '. Only approved casual leave is deducted; sick, Eid and other leave are separate.' })),
        el('div', { class: 'row' },
          isAdmin() ? el('button', { class: 'btn teal', type: 'button', onclick: function () { go('leave', { tab: 'monthly' }); } }, 'Monthly report') : null,
          isAdmin() ? el('button', { class: 'btn teal', type: 'button', onclick: function () { go('leave', { tab: 'annual' }); } }, 'Annual report') : null,
          el('button', { class: 'btn violet', type: 'button', onclick: function () { leaveApply(clear($('view'))); } }, 'Apply for leave'))),
      el('div', { class: 'row', style: 'align-items:center;margin:6px 0' }, el('b', { text: 'Year' }), yr, yrBtn),
      isAdmin() ? pend : null,
      (!isAdmin() && !d.rows.length) ? el('div', { class: 'card empty' }, isGuest() ? 'Log in to see your own leave balance and history.' : 'No leave record found for you.') : null,
      d.rows.length ? el('div', { class: 'card tablewrap' }, el('table', { class: 't' },
        el('thead', {}, el('tr', {}, el('th', { text: 'Name' }), el('th', { text: 'Leave taken (' + d.year + ')' }), el('th', { text: 'Leave remaining' }), el('th', { text: 'History' }))), body)) : null,
      hist));
    stackify(root);
    if (isAdmin()) loadPending(pend);
  }, function (e) { fail(root, e); });
}

function loadPending(box) {
  api('leave.pending').then(function (rows) {
    if (!rows.length) return;
    clear(box).appendChild(el('div', { class: 'card' }, el('h3', { text: 'Waiting for your decision (' + rows.length + ')' }), rows.map(function (a) {
      return el('div', { class: 'item' },
        el('div', {}, el('b', { text: a.userName }), ' ', el('span', { class: 'muted', text: a.leaveType + ' · ' + fmtDate(a.startDate) + ' to ' + fmtDate(a.endDate) + ' · ' + a.days + ' day(s)' }),
          el('div', { class: 'muted', text: a.reason })),
        actionButtons(a, function () { go('leave'); }));
    })));
  }, function () {});
}

function actionButtons(a, after, skipView) {
  var wrap = el('div', { class: 'row' });
  if (!skipView) {
    wrap.appendChild(el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { openForm(a.appId, false); } }, 'View'));
    wrap.appendChild(el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { openForm(a.appId, true); } }, 'PDF'));
  }
  var mine = a.userId === App.user.id;
  if (isAdmin() && a.status === 'Pending') {
    var ok = el('button', { class: 'btn green sm', type: 'button' }, 'Approve'), no = el('button', { class: 'btn red sm', type: 'button' }, 'Reject');
    ok.addEventListener('click', function () { decide(a, 'Approved', ok, after); });
    no.addEventListener('click', function () { decide(a, 'Rejected', no, after); });
    wrap.appendChild(ok); wrap.appendChild(no);
  }
  if (a.status === 'Pending' && (mine || isAdmin())) {
    var cb = el('button', { class: 'btn ghost sm', type: 'button' }, 'Cancel');
    cb.addEventListener('click', function () {
      confirmBox('Cancel this leave application?', 'Cancel application').then(function (yes) {
        if (!yes) return;
        busy(cb, function () { return api('leave.cancel', { appId: a.appId }); }).then(function () { toast('Application cancelled.'); after(); }, function () {});
      });
    });
    wrap.appendChild(cb);
  }
  return wrap;
}

function decide(a, decision, btn, after) {
  confirmBox(decision + ' the leave of ' + a.userName + ' (' + fmtDate(a.startDate) + ' to ' + fmtDate(a.endDate) + ', ' + a.days + ' day(s))?', decision).then(function (yes) {
    if (!yes) return;
    busy(btn, function () { return api('leave.decide', { appId: a.appId, decision: decision, note: '' }); }).then(function () { toast('Application ' + decision.toLowerCase() + '.'); after(); }, function () {});
  });
}

/* Leave history in a pop-up: one block per year (each year has its own 20 casual-leave days) */
function showHistoryModal(row, after, entitled) {
  entitled = entitled || 20;
  var body = el('div', {}, el('p', { class: 'muted', text: 'Loading…' }));
  var m = modal(row.name + ' – leave history', body);
  var done = function () { m.close(); after(); };
  api('leave.history', { userId: row.userId }).then(function (list) {
    clear(body);
    if (!list.length) { body.appendChild(el('p', { class: 'muted', text: 'No leave applications yet.' })); return; }
    var years = {};
    list.forEach(function (a) { for (var y = +a.startDate.slice(0, 4); y <= +a.endDate.slice(0, 4); y++) (years[y] = years[y] || []).push(a); });
    Object.keys(years).sort().reverse().forEach(function (y) { body.appendChild(historyYear(+y, years[y], entitled, done)); });
    body.appendChild(el('p', { class: 'muted', style: 'font-size:12px', text: 'Tap a row to open the application (2 pages).' }));
  }, function (e) { m.close(); toast(e.message, true); });
}

function historyYear(y, apps, entitled, done) {
  var isCL = function (t) { return /নৈমিত্তিক|(^|[^a-z])(cl|casual)([^a-z]|$)/i.test(t || ''); };
  var dnum = function (iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000; };
  var inYear = function (a) { var s0 = a.startDate > y + '-01-01' ? a.startDate : y + '-01-01', e0 = a.endDate < y + '-12-31' ? a.endDate : y + '-12-31'; return s0 > e0 ? 0 : dnum(e0) - dnum(s0) + 1; };
  apps = apps.slice().sort(function (a, b) { return a.startDate < b.startDate ? -1 : 1; });
  var clTaken = 0, sum = {}, order = ['নৈমিত্তিক (CL)', 'অসুস্থতাজনিত', 'ঈদুল ফিতর', 'ঈদুল আজহা', 'পূজার ছুটি'], grand = 0, times = 0;
  order.forEach(function (k) { sum[k] = { n: 0, d: 0 }; });
  var tb = el('tbody', {});
  apps.forEach(function (a) {
    var d = inYear(a);
    if (a.status === 'Approved') {
      var k = isCL(a.leaveType) ? 'নৈমিত্তিক (CL)' : (String(a.leaveType || '').replace(/\s+/g, ' ').trim() || 'Other');
      if (!sum[k]) { sum[k] = { n: 0, d: 0 }; order.push(k); }
      sum[k].n++; sum[k].d += d; grand += d; times++;
      if (isCL(a.leaveType)) clTaken += d;
    }
    tb.appendChild(el('tr', { onclick: function () { openForm(a.appId, false, a, done); } },
      el('td', { text: fmtDate(a.startDate) }), el('td', { text: fmtDate(a.endDate) }),
      el('td', { class: 'hd', text: String(d) }),
      el('td', {}, el('span', { class: 'badge b-' + a.status, text: a.status }))));
  });
  return el('div', { class: 'hyear' },
    el('div', { class: 'yh' }, el('b', { text: String(y) }), el('span', { text: 'Casual leave: ' + clTaken + ' of ' + entitled + ' used  ·  ' + (entitled - clTaken) + ' remaining' })),
    el('div', { class: 'htable' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Start', 'End', 'Days', 'Status'].map(function (h) { return el('th', { text: h }); }))), tb)),
    el('h4', { style: 'margin:12px 0 6px;color:#0B5D3B', text: 'Approved leave by type – ' + y }),
    el('div', { class: 'htable' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Leave type', 'Times', 'Days'].map(function (h) { return el('th', { text: h }); }))),
      el('tbody', { class: 'sumb' }, order.map(function (k) { return el('tr', {}, el('td', { text: k }), el('td', { class: 'hd', text: String(sum[k].n) }), el('td', { class: 'hd', text: String(sum[k].d) })); })),
      el('tfoot', {}, el('tr', {}, el('td', { text: 'Total' }), el('td', { class: 'hd', text: String(times) }), el('td', { class: 'hd', text: String(grand) }))))));
}

/* Fill the "person taking over duties" list in the leave form from the staff list */
function coverSetup(w) {
  if (!w.setCoverStaff) return;
  api('staff.list').then(function (d) {
    var list = (d.users || []).filter(function (u) { return u.status === 'Active' && u.id !== App.user.id; })
      .map(function (u) { return { userId: u.id, name: u.name, designation: u.designation }; });
    w.setCoverStaff(list, function (id) { return api('leave.cover', { userId: id }); });
  }, function () {});
}

function zoomButtons(getWin) {
  var level = 1;
  var apply = function () {
    var w = getWin(); if (!w) return;
    var d = w.document, pg = d.getElementById('pages'); if (!pg) return;
    if (!d.getElementById('appFitFix')) {
      var st = d.createElement('style'); st.id = 'appFitFix';
      st.textContent = '@media(max-width:800px){.page{transform:none!important;margin-bottom:15px!important}}';
      d.head.appendChild(st);
    }
    var base = Math.min(1, (d.documentElement.clientWidth - 12) / 794), z = base * level;
    w.USERZ = level;
    pg.style.zoom = (z === 1) ? '' : String(z);
  };
  var z = function (dir) { return function () { level = dir === 0 ? 1 : Math.max(1, Math.min(3, level * (dir > 0 ? 1.25 : 0.8))); apply(); }; };
  return [el('button', { class: 'btn ghost sm', type: 'button', onclick: z(-1) }, 'Zoom −'),
    el('button', { class: 'btn ghost sm', type: 'button', onclick: z(1) }, 'Zoom +'),
    el('button', { class: 'btn ghost sm', type: 'button', onclick: z(0) }, 'Fit')];
}

function showHistory(box, row, year, after, quiet) {
  loading(box);
  api('leave.history', { userId: row.userId }).then(function (list) {
    var rows = list.length ? list.map(function (a) {
      return el('tr', {}, el('td', { text: fmtDate(a.appliedAt.slice(0, 10)) }), el('td', { text: a.leaveType }),
        el('td', { text: fmtDate(a.startDate) + ' – ' + fmtDate(a.endDate) }), el('td', { text: String(a.days) }),
        el('td', {}, el('span', { class: 'badge b-' + a.status, text: a.status })), el('td', {}, actionButtons(a, after)));
    }) : [el('tr', {}, el('td', { colspan: '6', class: 'empty', text: 'No applications yet.' }))];
    var cnt = {}; list.forEach(function (a) { cnt[a.status] = (cnt[a.status] || 0) + 1; });
    var stat = list.length ? ['Pending', 'Approved', 'Rejected', 'Cancelled'].filter(function (k) { return cnt[k]; }).map(function (k) { return k + ': ' + cnt[k]; }).join('  ·  ') : '';
    clear(box).appendChild(el('div', { class: 'card tablewrap' }, el('h3', { text: row.name + ' – leave history' }), stat ? el('p', { class: 'muted', text: 'Applications: ' + list.length + '  ·  ' + stat }) : null,
      el('table', { class: 't' }, el('thead', {}, el('tr', {}, ['Applied', 'Type', 'Period', 'Days', 'Status', ''].map(function (h) { return el('th', { text: h }); }))), el('tbody', {}, rows))));
    stackify(box);
    if (!quiet) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, function (e) { clear(box); toast(e.message, true); });
}

/* View / download a submitted application using the original two-page form */
function openForm(appId, download, rec, after) {
  api('leave.get', { appId: appId }).then(function (r) {
    var ifr = el('iframe', { class: 'mod', title: 'Leave application', style: 'height:68vh' }), win = null;
    var bar = el('div', { class: 'row', style: 'margin-bottom:8px' }, zoomButtons(function () { return win; }),
      el('button', { class: 'btn green sm', type: 'button', onclick: function () { win && win.downloadPDF(); } }, 'PDF (both pages)'),
      el('button', { class: 'btn green sm', type: 'button', onclick: function () { win && win.downloadPDF('page1'); } }, 'Page 1 PDF'),
      el('button', { class: 'btn green sm', type: 'button', onclick: function () { win && win.downloadPDF('page2'); } }, 'Page 2 PDF'),
      el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { win && win.downloadImage('page1', 'png'); } }, 'Page 1 PNG'),
      el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { win && win.downloadImage('page2', 'png'); } }, 'Page 2 PNG'),
      el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { win && win.print(); } }, 'Print'));
    var mm = modal('Leave application', el('div', {}, bar, ifr));
    if (rec) { var acts = actionButtons(rec, function () { mm.close(); if (after) after(); }, true); if (acts.childNodes.length) bar.appendChild(acts); }
    mountModule('leave', ifr, function (w) {
      win = w; w.setViewMode(true);
      w.setFormData(Object.assign({}, r.form, { signatureData: r.signatureData || '', coverSignatureData: r.coverSignatureData || '' }));
      if (download) setTimeout(function () { w.downloadPDF(); }, 400);
    }).catch(function (e) { toast(e.message, true); });
  }, function (e) { toast(e.message, true); });
}

function leaveApply(root) {
  if (isGuest()) return requireLogin(function () { go('leave', { apply: true }); }, 'Log in to apply for leave. If your profile is not complete yet, create or complete it first.');
  loading(root);
  api('leave.prefill').then(function (p) {
    if (p.missing.length) { // the form needs these details: finish the profile first
      clear(root).appendChild(el('div', {},
        el('div', { class: 'row between' }, el('h2', { class: 'title', text: 'Apply for leave' }),
          el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('leave'); } }, 'Back')),
        el('div', { class: 'card', style: 'border-left:5px solid #D28B25' }, el('h3', { text: 'Complete your profile first' }),
          el('p', { text: 'The leave application is filled in automatically from your profile. Still needed: ' + p.missing.join(', ') + '.' }),
          el('button', { class: 'btn amber', type: 'button', onclick: function () {
            App.afterProfile = function () { go('leave', { apply: true }); };
            go('staff', { profile: App.user.id, needProfile: true });
          } }, 'Complete my profile'))));
      return;
    }
    var ifr = el('iframe', { class: 'mod', title: 'Leave application form' }), win = null;
    var submit = el('button', { class: 'btn violet', type: 'button' }, 'Submit application');
    submit.addEventListener('click', function () {
      if (!win) return;
      win.updatePages();
      var data = win.getFormData();
      busy(submit, function () { return api('leave.apply', data); }, 'Submitting…').then(function (r) {
        toast('Application submitted (' + r.days + ' day' + (r.days > 1 ? 's' : '') + '). Status: Pending.'); go('leave');
      }, function () {});
    });
    clear(root).appendChild(el('div', {},
      el('div', { class: 'row between' }, el('h2', { class: 'title', text: 'Apply for leave' }),
        el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('leave'); } }, 'Back')),
      el('p', { class: 'sub', text: 'Your profile details are filled in automatically. Check the dates, then press Submit application. Balance: ' + p.balance.remaining + ' of ' + p.balance.entitled + ' days remaining' + (p.balance.pending ? ' (' + p.balance.pending + ' waiting for approval)' : '') + '.' }),
      p.missing.length ? el('div', { class: 'card', style: 'border-left:5px solid #D28B25' }, el('b', { text: 'Your profile is missing: ' + p.missing.join(', ') + '.' }), ' These are filled into the form automatically. ',
        el('button', { class: 'btn sm amber', type: 'button', onclick: function () { go('staff', { profile: App.user.id }); } }, 'Complete my profile')) : null,
      p.signatureData ? null : el('div', { class: 'card muted', text: 'Tip: save your signature in your profile and it will appear on the form automatically.' }),
      el('div', { class: 'row', style: 'margin-bottom:10px' }, submit, zoomButtons(function () { return win; })), ifr));
    mountModule('leave', ifr, function (w) { win = w; w.setFormData(Object.assign({}, p.form, { signatureData: p.signatureData || '' })); w.setBalance(p.balance.entitled, p.takenByYear); coverSetup(w); })
      .catch(function (e) { toast(e.message, true); });
  }, function (e) { fail(root, e); });
}


var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function reportToolbar(active, extra) {
  return el('div', { class: 'row noprint', style: 'margin-bottom:10px' },
    el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('leave'); } }, '← Leave dashboard'),
    el('button', { class: 'btn sm ' + (active === 'monthly' ? 'teal' : 'ghost'), type: 'button', onclick: function () { go('leave', { tab: 'monthly' }); } }, 'Monthly report'),
    el('button', { class: 'btn sm ' + (active === 'annual' ? 'teal' : 'ghost'), type: 'button', onclick: function () { go('leave', { tab: 'annual' }); } }, 'Annual report'), extra);
}
/* Save a file: browser download on the web, Save/Share sheet inside the Android app. */
function saveBlob(blob, filename) {
  var C = window.Capacitor, P = C && C.Plugins;
  if (C && C.isNativePlatform && C.isNativePlatform() && P && P.Filesystem && P.Share) {
    var fr = new FileReader();
    fr.onload = function () {
      var b64 = String(fr.result).split(',')[1];
      P.Filesystem.writeFile({ path: filename, data: b64, directory: 'CACHE' })
        .then(function (r) { return P.Share.share({ title: filename, url: r.uri, dialogTitle: 'Save or share report' }); })
        .catch(function (e) { if (!/cancel/i.test(String(e && e.message || e))) toast('Could not save: ' + (e && e.message || e)); });
    };
    fr.readAsDataURL(blob);
    return;
  }
  var a = el('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
}
function csvCell(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function downloadCsv(name, rows) {
  var text = '\ufeff' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  saveBlob(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);
}
/* Column title for a leave type. CL = casual leave (the yearly 20 days). */
function typeHead(t, d) { return t === 'CL' ? 'CL' + (d && d.entitled ? ' (of ' + d.entitled + ')' : '') : t; }
function typeCell(r, t) { var v = r.byType[t] || 0; return t === 'CL' ? String(v) : (v ? String(v) : ''); }
function yearInput(v) { return el('input', { type: 'number', min: '2000', max: '2100', value: String(v), 'aria-label': 'Year', style: 'width:100px' }); }

function leaveMonthly(root) {
  var now = new Date(), month = el('select', { 'aria-label': 'Month' }), year = yearInput(now.getFullYear());
  MONTH_NAMES.forEach(function (n, i) { month.appendChild(el('option', { value: String(i + 1) }, n)); });
  month.value = String(now.getMonth() + 1);
  var showP = el('input', { type: 'checkbox', id: 'rpPend', style: 'width:auto;min-height:0' });
  var out = el('div', {}), last = null;
  var go1 = el('button', { class: 'btn sm', type: 'button' }, 'Show');
  function draw() {
    if (!last) return;
    var d = last, sp = showP.checked, today = todayIso(), head1 = [el('th', { class: 'nm', rowspan: '2' }, 'Name'), el('th', { rowspan: '2' }, 'Designation')], head2 = [];
    var dayCells = [], i;
    for (i = 1; i <= d.days; i++) {
      var wk = d.dow[i - 1] === 5 || d.dow[i - 1] === 6, iso = d.year + '-' + pad2(d.month) + '-' + pad2(i);
      head1.push(el('th', { class: (wk ? 'wk ' : '') + (iso === today ? 'tdy' : ''), text: String(i) }));
      head2.push(el('th', { class: wk ? 'wk' : '', style: 'font-size:10px;font-weight:600', text: DOW_SHORT[d.dow[i - 1]] }));
    }
    d.types.forEach(function (t) { head1.push(el('th', { rowspan: '2', text: typeHead(t, { entitled: d.entitled }) })); });
    head1.push(el('th', { class: 'tot', rowspan: '2' }, 'Total'));
    if (sp) head1.push(el('th', { rowspan: '2' }, 'Pending'));
    var body = el('tbody', {});
    d.rows.forEach(function (r) {
      var tr = el('tr', {}, el('td', { class: 'nm', text: r.name }), el('td', { class: 'ds', text: r.designation }));
      for (var k = 1; k <= d.days; k++) {
        var c = r.cells[k], cls = (d.dow[k - 1] === 5 || d.dow[k - 1] === 6 ? 'wk' : '');
        if (c === 'A') tr.appendChild(el('td', { class: 'A', text: '1' }));
        else if (c === 'P' && sp) tr.appendChild(el('td', { class: 'P', text: '1' }));
        else tr.appendChild(el('td', { class: cls, text: '' }));
      }
      d.types.forEach(function (t) { tr.appendChild(el('td', { text: typeCell(r, t) })); });
      tr.appendChild(el('td', { class: 'tot', text: r.approved ? String(r.approved) : '0' }));
      if (sp) tr.appendChild(el('td', { text: r.pending ? String(r.pending) : '' }));
      body.appendChild(tr);
    });
    var foot = el('tr', {}, el('td', { class: 'nm', style: 'background:#DDEBF7', text: 'Total on leave' }), el('td', { text: '' }));
    for (i = 1; i <= d.days; i++) foot.appendChild(el('td', { text: d.dayApproved[i] ? String(d.dayApproved[i]) : '' }));
    d.types.forEach(function (t) { foot.appendChild(el('td', { text: d.typeTotals[t] ? String(d.typeTotals[t]) : (t === 'CL' ? '0' : '') })); });
    foot.appendChild(el('td', { text: String(d.totalApproved) })); if (sp) foot.appendChild(el('td', { text: d.totalPending ? String(d.totalPending) : '' }));
    clear(out).appendChild(el('div', {},
      el('h3', { style: 'text-align:center;margin:6px 0', text: 'Leave report – ' + MONTH_NAMES[d.month - 1] + ' ' + d.year }),
      el('div', { class: 'tablewrap' }, el('table', { class: 'rep' }, el('thead', {}, el('tr', {}, head1), el('tr', {}, head2)), body, el('tfoot', {}, foot))),
      el('div', { class: 'muted', style: 'margin-top:8px' }, '1 = approved leave day. CL = casual leave; other columns appear only for leave types taken this month.' + (sp ? ' Amber = waiting for approval (not counted in totals).' : ' Pending applications are hidden.') + ' Grey columns are Friday and Saturday.')));
  }
  function load() {
    loading(out);
    api('leave.report', { type: 'monthly', year: year.value, month: month.value }).then(function (d) { last = d; draw(); }, function (e) { fail(out, e); });
  }
  go1.addEventListener('click', load); showP.addEventListener('change', draw);
  var csv = el('button', { class: 'btn teal sm', type: 'button', onclick: function () {
    if (!last) return toast('Show the report first.', true);
    saveXlsx([monthlyModel(last, showP.checked)], 'leave-report-' + last.year + '-' + pad2(last.month) + '.xlsx');
  } }, 'Download Excel (.xlsx)');
  clear(root).appendChild(el('div', {},
    el('h2', { class: 'title noprint', text: 'Monthly leave report' }),
    reportToolbar('monthly'),
    el('div', { class: 'card noprint' }, el('div', { class: 'row' }, el('div', {}, el('label', {}, 'Month'), month), el('div', {}, el('label', {}, 'Year'), year),
      el('label', { for: 'rpPend', style: 'margin:0;display:flex;gap:6px;align-items:center;align-self:flex-end;min-height:44px' }, showP, 'Show pending'),
      el('div', { style: 'align-self:flex-end' }, go1), el('div', { style: 'align-self:flex-end' }, el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { window.print(); } }, 'Print')),
      el('div', { style: 'align-self:flex-end' }, el('button', { class: 'btn teal sm', type: 'button', onclick: function () {
        if (!last) return toast('Show the report first.', true);
        savePdf([pdfMonthlyPage(last, showP.checked)], 'leave-report-' + last.year + '-' + pad2(last.month) + '.pdf');
      } }, 'Download PDF (A4)')),
      el('div', { style: 'align-self:flex-end' }, csv))),
    el('div', { class: 'card' }, out)));
  load();
}

function leaveAnnual(root) {
  var year = yearInput(new Date().getFullYear()), out = el('div', {}), last = null, go1 = el('button', { class: 'btn sm', type: 'button' }, 'Show');
  function load() {
    loading(out);
    api('leave.report', { type: 'annual', year: year.value }).then(function (d) {
      last = d;
      var head = [el('th', { class: 'nm' }, 'Name'), el('th', {}, 'Designation')];
      MONTH_NAMES.forEach(function (m) { head.push(el('th', { text: m.slice(0, 3) })); });
      d.types.forEach(function (t) { head.push(el('th', { text: typeHead(t, d) })); });
      head.push(el('th', { class: 'tot', text: 'Total' }));
      var body = el('tbody', {});
      d.rows.forEach(function (r) {
        var tr = el('tr', {}, el('td', { class: 'nm', text: r.name }), el('td', { class: 'ds', text: r.designation }));
        r.months.forEach(function (v) { tr.appendChild(el('td', { class: v ? 'A' : '', text: v ? String(v) : '' })); });
        d.types.forEach(function (t) { tr.appendChild(el('td', { text: typeCell(r, t) })); });
        tr.appendChild(el('td', { class: 'tot', text: String(r.total) }));
        body.appendChild(tr);
      });
      var foot = el('tr', {}, el('td', { class: 'nm', style: 'background:#DDEBF7', text: 'Total' }), el('td', { text: '' }));
      d.monthTotals.forEach(function (v) { foot.appendChild(el('td', { text: v ? String(v) : '' })); });
      d.types.forEach(function (t) { foot.appendChild(el('td', { text: d.typeTotals[t] ? String(d.typeTotals[t]) : (t === 'CL' ? '0' : '') })); });
      foot.appendChild(el('td', { text: String(d.grandTotal) }));
      clear(out).appendChild(el('div', {}, el('h3', { style: 'text-align:center;margin:6px 0', text: 'Annual leave report – ' + d.year }),
        el('div', { class: 'tablewrap' }, el('table', { class: 'rep' }, el('thead', {}, el('tr', {}, head)), body, el('tfoot', {}, foot))),
        el('div', { class: 'muted', style: 'margin-top:8px', text: 'Approved leave days in each month. CL = casual leave, counted against the yearly ' + d.entitled + ' days. A column for another leave type (Eid-ul-Azha, Eid-ul-Fitr, Puja, sick, ...) appears only if someone took it this year.' })));
    }, function (e) { fail(out, e); });
  }
  go1.addEventListener('click', load);
  var twelve = el('button', { class: 'btn teal sm', type: 'button' }, 'PDF – 12 months (12 pages)');
  twelve.addEventListener('click', function () { var y = parseInt(year.value, 10); if (!(y >= 2000 && y <= 2100)) return toast('Enter a valid year.', true); pdfTwelveMonths(y, twelve); });
  var csv = el('button', { class: 'btn teal sm', type: 'button', onclick: function () {
    if (!last) return toast('Show the report first.', true);
    saveXlsx([annualModel(last)], 'leave-report-' + last.year + '-summary.xlsx');
  } }, 'Excel – summary (.xlsx)');
  var twelveX = el('button', { class: 'btn teal sm', type: 'button' }, 'Excel – 12 months (12 sheets)');
  twelveX.addEventListener('click', function () { var y = parseInt(year.value, 10); if (!(y >= 2000 && y <= 2100)) return toast('Enter a valid year.', true); xlsxTwelveMonths(y, twelveX); });
  clear(root).appendChild(el('div', {},
    el('h2', { class: 'title noprint', text: 'Annual leave report' }), reportToolbar('annual'),
    el('div', { class: 'card noprint' }, el('div', { class: 'row' }, el('div', {}, el('label', {}, 'Year'), year), el('div', { style: 'align-self:flex-end' }, go1),
      el('div', { style: 'align-self:flex-end' }, el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { window.print(); } }, 'Print')),
      el('div', { style: 'align-self:flex-end' }, el('button', { class: 'btn teal sm', type: 'button', onclick: function () {
        if (!last) return toast('Show the report first.', true);
        savePdf([pdfAnnualPage(last)], 'leave-report-' + last.year + '-summary.pdf');
      } }, 'PDF – summary (1 page)')),
      el('div', { style: 'align-self:flex-end' }, twelve), el('div', { style: 'align-self:flex-end' }, csv), el('div', { style: 'align-self:flex-end' }, twelveX))),
    el('div', { class: 'card' }, out)));
  load();
}


/* ---------- A4 PDF reports, made in the browser (no outside library) ----------
   Each page is drawn on a canvas (A4 landscape) and packed into a PDF as an image.
   The text in the PDF is therefore not selectable, but it prints sharply. */
var PDF_W = 1754, PDF_H = 1240;
var PDF_FONT = '"Noto Sans Bengali","Segoe UI",Arial,sans-serif';

function pdfCanvas() {
  var c = document.createElement('canvas'); c.width = PDF_W; c.height = PDF_H;
  var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, PDF_W, PDF_H);
  return c;
}
function pdfFit(ctx, text, maxW) {
  text = String(text);
  if (ctx.measureText(text).width <= maxW) return text;
  while (text.length > 1 && ctx.measureText(text + '…').width > maxW) text = text.slice(0, -1);
  return text + '…';
}

/* Top of every page: the report title only (no office banner). */
function pdfHeader(ctx, title, subtitle) {
  ctx.fillStyle = '#10294a'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '700 40px ' + PDF_FONT; ctx.fillText(title, PDF_W / 2, 72);
  if (subtitle) { ctx.font = '400 22px ' + PDF_FONT; ctx.fillStyle = '#4A6378'; ctx.fillText(subtitle, PDF_W / 2, 106); }
}

/*
  cols : [{w: weight, align: 'left'|'center'}]
  head : [{t, s, bg}]          s = small second line (weekday)
  rows : [[{t, bg, bold}]]     foot : [{t, bg, bold}] or null
*/
function pdfTable(ctx, box, cols, head, rows, foot, fsMax) {
  var sum = cols.reduce(function (a, c) { return a + c.w; }, 0), xs = [], x = box.x, i, j;
  cols.forEach(function (c) { xs.push(x); x += box.w * c.w / sum; }); xs.push(box.x + box.w);
  var headH = 66, n = rows.length + (foot ? 1 : 0), rh = Math.min(54, (box.h - headH) / Math.max(n, 1));
  var fs = Math.max(11, Math.min(fsMax || 24, Math.floor(rh * 0.56)));
  ctx.strokeStyle = '#5a6f84'; ctx.lineWidth = 1.2; ctx.textBaseline = 'middle';

  function cell(ci, y, h, c, isHead) {
    var cx = xs[ci], cw = xs[ci + 1] - xs[ci], cfs = cw < 46 ? Math.min(fs, 17) : fs;
    ctx.fillStyle = c.bg || (isHead ? '#EAF1F7' : '#fff'); ctx.fillRect(cx, y, cw, h);
    ctx.strokeRect(cx, y, cw, h);
    var left = cols[ci].align === 'left' && !isHead || (isHead && cols[ci].align === 'left');
    ctx.fillStyle = '#16212b'; ctx.textAlign = left ? 'left' : 'center';
    var tx = left ? cx + 8 : cx + cw / 2, maxW = cw - (left ? 14 : 6);
    if (isHead && c.s) {
      ctx.font = '700 ' + cfs + 'px ' + PDF_FONT; ctx.fillText(pdfFit(ctx, c.t, maxW), tx, y + h * 0.36);
      ctx.font = '400 ' + Math.max(9, Math.min(cfs - 4, 13)) + 'px ' + PDF_FONT; ctx.fillStyle = '#4A6378'; ctx.fillText(c.s, tx, y + h * 0.74);
    } else {
      ctx.font = (isHead || c.bold ? '700 ' : '400 ') + cfs + 'px ' + PDF_FONT; ctx.fillText(pdfFit(ctx, c.t == null ? '' : c.t, maxW), tx, y + h / 2 + 1);
    }
  }
  for (j = 0; j < head.length; j++) cell(j, box.y, headH, head[j], true);
  var y = box.y + headH;
  rows.forEach(function (r) { for (j = 0; j < r.length; j++) cell(j, y, rh, r[j], false); y += rh; });
  if (foot) for (j = 0; j < foot.length; j++) cell(j, y, rh, Object.assign({ bg: '#E2EFDA', bold: true }, foot[j]), false);
}

function pdfLegend(ctx, text) {
  ctx.fillStyle = '#4A6378'; ctx.font = '400 18px ' + PDF_FONT; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 60, PDF_H - 18);
  ctx.textAlign = 'right'; ctx.fillText('Printed ' + fmtDate(todayIso()), PDF_W - 60, PDF_H - 18);
}

/* The layout of each report is built once as a "model" (title, columns, header, rows, footer, legend).
   The same model is drawn as a PDF page and written as an Excel sheet, so both look alike. */
function monthlyModel(d, showPending) {
  var i, cols = [{ w: 1.8, align: 'center' }, { w: 17, align: 'left' }, { w: 7.6, align: 'left' }];
  var head = [{ t: 'SL' }, { t: 'Name' }, { t: 'Designation' }];
  for (i = 1; i <= d.days; i++) { var wk = d.dow[i - 1] === 5 || d.dow[i - 1] === 6; cols.push({ w: 1.3, align: 'center' }); head.push({ t: String(i), s: DOW_SHORT[d.dow[i - 1]], bg: wk ? '#D5D9DD' : '' }); }
  d.types.forEach(function (t) { cols.push({ w: Math.max(3.4, Math.min(5.8, 1.6 + String(t).length * 0.5)), align: 'center' }); head.push(t === 'CL' ? { t: 'CL', s: 'of ' + d.entitled } : { t: t }); });
  cols.push({ w: 4.2, align: 'center' }); head.push({ t: 'Total' });
  var rows = d.rows.map(function (r, n) {
    var row = [{ t: String(n + 1) }, { t: r.name }, { t: r.designation }];
    for (var k = 1; k <= d.days; k++) {
      var v = r.cells[k], wkc = d.dow[k - 1] === 5 || d.dow[k - 1] === 6;
      if (v === 'A') row.push({ t: '1', bg: '#C6E0B4', bold: true });
      else if (v === 'P' && showPending) row.push({ t: '1', bg: '#FFE699', bold: true });
      else row.push({ t: '', bg: wkc ? '#EDEEF0' : '' });
    }
    d.types.forEach(function (t) { row.push({ t: typeCell(r, t) }); });
    row.push({ t: String(r.approved || 0), bold: true, bg: '#F4F7FA' });
    return row;
  });
  var foot = [{ t: '' }, { t: 'Total on leave' }, { t: '' }];
  for (i = 1; i <= d.days; i++) foot.push({ t: d.dayApproved[i] ? String(d.dayApproved[i]) : '' });
  d.types.forEach(function (t) { foot.push({ t: d.typeTotals[t] ? String(d.typeTotals[t]) : (t === 'CL' ? '0' : '') }); });
  foot.push({ t: String(d.totalApproved) });
  return { title: 'Leave Report – ' + MONTH_NAMES[d.month - 1] + ' ' + d.year, sub: 'Lift and Escalator, (Electrical Department)', sheet: MONTH_NAMES[d.month - 1].slice(0, 3) + ' ' + d.year,
    cols: cols, head: head, rows: rows, foot: foot,
    legend: '1 = approved leave day.  CL = casual leave (yearly ' + d.entitled + ' days).  Shaded columns: Friday and Saturday.' + (showPending ? '  Yellow = waiting for approval.' : '') };
}
function annualModel(d) {
  var cols = [{ w: 1.8, align: 'center' }, { w: 15, align: 'left' }, { w: 8.8, align: 'left' }], head = [{ t: 'SL' }, { t: 'Name' }, { t: 'Designation' }];
  MONTH_NAMES.forEach(function (m) { cols.push({ w: 3, align: 'center' }); head.push({ t: m.slice(0, 3) }); });
  d.types.forEach(function (t) { cols.push({ w: Math.max(4.2, Math.min(8, 2 + String(t).length * 0.55)), align: 'center' }); head.push(t === 'CL' ? { t: 'CL', s: 'of ' + d.entitled } : { t: t }); });
  cols.push({ w: 4.2, align: 'center' }); head.push({ t: 'Total' });
  var rows = d.rows.map(function (r, n) {
    var row = [{ t: String(n + 1) }, { t: r.name }, { t: r.designation }];
    r.months.forEach(function (v) { row.push({ t: v ? String(v) : '', bg: v ? '#C6E0B4' : '', bold: !!v }); });
    d.types.forEach(function (t) { row.push({ t: typeCell(r, t) }); });
    row.push({ t: String(r.total), bold: true, bg: '#F4F7FA' });
    return row;
  });
  var foot = [{ t: '' }, { t: 'Total' }, { t: '' }];
  d.monthTotals.forEach(function (v) { foot.push({ t: v ? String(v) : '' }); });
  d.types.forEach(function (t) { foot.push({ t: d.typeTotals[t] ? String(d.typeTotals[t]) : (t === 'CL' ? '0' : '') }); });
  foot.push({ t: String(d.grandTotal) });
  return { title: 'Annual Leave Report – ' + d.year, sub: 'Lift and Escalator, (Electrical Department)', sheet: 'Annual ' + d.year,
    cols: cols, head: head, rows: rows, foot: foot,
    legend: 'Approved leave days in each month.  CL = casual leave (yearly ' + d.entitled + ' days).  Other columns appear only for leave types taken this year.' };
}
function pdfModelPage(m) {
  var c = pdfCanvas(), ctx = c.getContext('2d');
  pdfHeader(ctx, m.title, m.sub);
  pdfTable(ctx, { x: 40, y: 134, w: PDF_W - 80, h: PDF_H - 134 - 44 }, m.cols, m.head, m.rows, m.foot, 24);
  pdfLegend(ctx, m.legend);
  return c;
}
/* Monthly report: one A4 landscape page */
function pdfMonthlyPage(d, showPending) { return pdfModelPage(monthlyModel(d, showPending)); }
/* Annual summary: one A4 landscape page (months across) */
function pdfAnnualPage(d) { return pdfModelPage(annualModel(d)); }

/* ---- PDF file writer ---- */
function pdfBytes(canvases) {
  var enc = new TextEncoder(), parts = [], offs = [], pos = 0, n = canvases.length, i;
  function push(x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; }
  function obj(k) { offs[k] = pos; push(k + ' 0 obj\n'); }
  push('%PDF-1.4\n');
  obj(1); push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  var kids = []; for (i = 0; i < n; i++) kids.push((3 + 3 * i) + ' 0 R');
  obj(2); push('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>\nendobj\n');
  canvases.forEach(function (cv, k) {
    var bin = atob(cv.toDataURL('image/jpeg', 0.92).split(',')[1]), jb = new Uint8Array(bin.length), q;
    for (q = 0; q < bin.length; q++) jb[q] = bin.charCodeAt(q);
    var pw = cv.width > cv.height ? 842 : 595, ph = cv.width > cv.height ? 595 : 842;
    var pg = 3 + 3 * k, ct = pg + 1, im = pg + 2, cs = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q';
    obj(pg); push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>\nendobj\n');
    obj(ct); push('<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream\nendobj\n');
    obj(im); push('<< /Type /XObject /Subtype /Image /Width ' + cv.width + ' /Height ' + cv.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jb.length + ' >>\nstream\n');
    push(jb); push('\nendstream\nendobj\n');
  });
  var xref = pos, total = 3 * n + 3;
  push('xref\n0 ' + total + '\n0000000000 65535 f \n');
  for (i = 1; i < total; i++) push(('0000000000' + offs[i]).slice(-10) + ' 00000 n \n');
  push('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  var out = new Uint8Array(pos), at = 0;
  parts.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}
function savePdf(canvases, filename) {
  var blob = new Blob([pdfBytes(canvases)], { type: 'application/pdf' });
  saveBlob(blob, filename);
  toast('PDF ready: ' + filename);
}

/* ---------- Excel (.xlsx) reports, made in the browser (no outside library) ----------
   Same layout and colours as the PDF: coloured cells, borders, Friday/Saturday shading, A4 landscape print setup. */
function xlsxCol(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
function xlsxEsc(v) { return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function zipStore(files) {
  var enc = new TextEncoder(), parts = [], cd = [], off = 0, n = 0, tbl = [], c, i, k;
  for (i = 0; i < 256; i++) { c = i; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); tbl[i] = c >>> 0; }
  function crc(b) { var x = 0xFFFFFFFF, j; for (j = 0; j < b.length; j++) x = tbl[(x ^ b[j]) & 255] ^ (x >>> 8); return (x ^ 0xFFFFFFFF) >>> 0; }
  function u16(v) { return [v & 255, (v >>> 8) & 255]; }
  function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
  files.forEach(function (f) {
    var nb = enc.encode(f.name), db = enc.encode(f.data), cr = crc(db);
    var lh = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(db.length), u32(db.length), u16(nb.length), u16(0));
    parts.push(new Uint8Array(lh), nb, db);
    cd.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(db.length), u32(db.length), u16(nb.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nb);
    off += lh.length + nb.length + db.length; n++;
  });
  var cdSize = 0; cd.forEach(function (x) { cdSize += x.length; });
  var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(n), u16(n), u32(cdSize), u32(off), u16(0)));
  return new Blob(parts.concat(cd, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xlsxBuild(models) {
  var fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], xfs = [], fk = {}, flk = {}, xk = {};
  function fontId(o) { var key = [o.b ? 1 : 0, o.i ? 1 : 0, o.sz || 11, o.color || '16212B'].join('|'); if (fk[key] == null) { fk[key] = fonts.length; fonts.push('<font>' + (o.b ? '<b/>' : '') + (o.i ? '<i/>' : '') + '<sz val="' + (o.sz || 11) + '"/><color rgb="FF' + (o.color || '16212B') + '"/><name val="Calibri"/><family val="2"/></font>'); } return fk[key]; }
  function fillId(bg) { if (!bg) return 0; bg = bg.replace('#', '').toUpperCase(); if (flk[bg] == null) { flk[bg] = fills.length; fills.push('<fill><patternFill patternType="solid"><fgColor rgb="FF' + bg + '"/><bgColor indexed="64"/></patternFill></fill>'); } return flk[bg]; }
  function xf(o) {
    var key = JSON.stringify([o.b, o.i, o.sz, o.color, o.bg, o.h, o.wrap, o.bd]);
    if (xk[key] == null) { xk[key] = xfs.length; xfs.push('<xf numFmtId="0" fontId="' + fontId(o) + '" fillId="' + fillId(o.bg) + '" borderId="' + (o.bd ? 1 : 0) + '" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="' + (o.h || 'center') + '" vertical="center"' + (o.wrap ? ' wrapText="1"' : '') + '/></xf>'); }
    return xk[key];
  }
  fontId({}); xf({});
  var sheets = models.map(function (m) {
    var nc = m.cols.length, rowsXml = [], merges = [], r = 1;
    function row(ht, cells) { rowsXml.push('<row r="' + r + '" ht="' + ht + '" customHeight="1">' + cells.join('') + '</row>'); r++; }
    function textCell(ci, text, st) { return '<c r="' + xlsxCol(ci) + r + '" s="' + st + '" t="inlineStr"><is><t xml:space="preserve">' + xlsxEsc(text) + '</t></is></c>'; }
    function mergedRow(ht, text, o) { var cs = [textCell(0, text, xf(o))], j; for (j = 1; j < nc; j++) cs.push('<c r="' + xlsxCol(j) + r + '" s="' + xf(o) + '"/>'); merges.push('A' + r + ':' + xlsxCol(nc - 1) + r); row(ht, cs); }
    mergedRow(34, m.title, { b: 1, sz: 20, color: '10294A' });
    mergedRow(20, m.sub, { sz: 12, color: '4A6378' });
    row(8, []);
    row(40, m.head.map(function (h, ci) {
      var st = xf({ b: 1, bg: h.bg || '#EAF1F7', h: m.cols[ci].align === 'left' ? 'left' : 'center', wrap: 1, bd: 1 }), ref = xlsxCol(ci) + r;
      if (h.s) return '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><r><rPr><b/><sz val="11"/><color rgb="FF16212B"/><rFont val="Calibri"/></rPr><t>' + xlsxEsc(h.t) + '</t></r><r><rPr><sz val="8"/><color rgb="FF4A6378"/><rFont val="Calibri"/></rPr><t xml:space="preserve">' + '\n' + xlsxEsc(h.s) + '</t></r></is></c>';
      return textCell(ci, h.t, st);
    }));
    function dataRow(cells, extra) {
      row(22, cells.map(function (c, ci) {
        var left = m.cols[ci].align === 'left', o = { b: c.bold || (extra && extra.b), bg: c.bg || (extra && extra.bg), h: left ? 'left' : 'center', bd: 1 }, st = xf(o), ref = xlsxCol(ci) + r, t = c.t == null ? '' : String(c.t);
        if (t === '') return '<c r="' + ref + '" s="' + st + '"/>';
        if (!left && /^\d+$/.test(t)) return '<c r="' + ref + '" s="' + st + '"><v>' + t + '</v></c>';
        return textCell(ci, t, st);
      }));
    }
    m.rows.forEach(function (rw) { dataRow(rw); });
    if (m.foot) dataRow(m.foot, { b: 1, bg: '#E2EFDA' });
    row(8, []);
    mergedRow(20, m.legend, { i: 1, sz: 10, color: '4A6378', h: 'left' });
    mergedRow(20, 'Printed ' + fmtDate(todayIso()), { i: 1, sz: 10, color: '4A6378', h: 'left' });
    var cols = m.cols.map(function (c, ci) { return '<col min="' + (ci + 1) + '" max="' + (ci + 1) + '" width="' + Math.max(4.4, Math.round(c.w * 2.1 * 10) / 10) + '" customWidth="1"/>'; }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:' + xlsxCol(nc - 1) + (r - 1) + '"/>'
      + '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane xSplit="3" ySplit="4" topLeftCell="D5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>'
      + '<cols>' + cols + '</cols><sheetData>' + rowsXml.join('') + '</sheetData><mergeCells count="' + merges.length + '">' + merges.map(function (x) { return '<mergeCell ref="' + x + '"/>'; }).join('') + '</mergeCells>'
      + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/></worksheet>';
  });
  var thin = '<border><left style="thin"><color rgb="FF5A6F84"/></left><right style="thin"><color rgb="FF5A6F84"/></right><top style="thin"><color rgb="FF5A6F84"/></top><bottom style="thin"><color rgb="FF5A6F84"/></bottom><diagonal/></border>';
  var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + thin + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var names = [], used = {};
  models.forEach(function (m, i) { var nm = String(m.sheet || ('Sheet' + (i + 1))).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31), base = nm, q = 2; while (used[nm.toLowerCase()]) nm = base.slice(0, 28) + ' ' + (q++); used[nm.toLowerCase()] = 1; names.push(nm); });
  var files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + names.map(function (x, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map(function (x, i) { return '<sheet name="' + xlsxEsc(x).replace(/"/g, '&quot;') + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map(function (x, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: styles }
  ];
  sheets.forEach(function (x, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: x }); });
  return zipStore(files);
}
function saveXlsx(models, filename) {
  try { saveBlob(xlsxBuild(models), filename); toast('Excel ready: ' + filename); } catch (e) { toast('Could not make the Excel file: ' + e.message, true); }
}
function xlsxTwelveMonths(year, btn) {
  var models = [], m = 1, label = btn.textContent;
  btn.disabled = true;
  function next() {
    if (m > 12) { btn.disabled = false; btn.textContent = label; saveXlsx(models, 'leave-report-' + year + '-12-months.xlsx'); return; }
    btn.textContent = 'Preparing ' + m + '/12…';
    api('leave.report', { type: 'monthly', year: year, month: m }).then(function (d) { models.push(monthlyModel(d, false)); m++; next(); },
      function (e) { btn.disabled = false; btn.textContent = label; toast('Could not prepare the Excel file: ' + e.message, true); });
  }
  next();
}

/* 12 separate monthly pages (January ... December) in one PDF. */
function pdfTwelveMonths(year, btn) {
  var pages = [], m = 1, label = btn.textContent;
  btn.disabled = true;
  function next() {
    if (m > 12) { btn.disabled = false; btn.textContent = label; savePdf(pages, 'leave-report-' + year + '-12-months.pdf'); return; }
    btn.textContent = 'Preparing ' + m + '/12…';
    api('leave.report', { type: 'monthly', year: year, month: m }).then(function (d) { pages.push(pdfMonthlyPage(d, false)); m++; next(); },
      function (e) { btn.disabled = false; btn.textContent = label; toast('Could not prepare the PDF: ' + e.message, true); });
  }
  next();
}


/* The original Duty Roster Generator page runs unchanged inside this frame.
   Staff and groups are supplied by the server (Users sheet). */
function view_roster(root) {
  var ifr = el('iframe', { class: 'mod auto', title: 'Duty roster generator', scrolling: 'no' });
  clear(root).appendChild(el('div', {},
    el('h2', { class: 'title', text: 'Duty roster' }),
    el('p', { class: 'sub', text: isAdmin() ? 'Choose month and year, then generate. Use "Save starting sequence" to keep a month\'s starting duties.' : 'Choose month and year, then press Generate roster. Tap a name for the personal calendar.' }),
    isAdmin() ? el('div', { style: 'margin-bottom:10px' }, el('button', { class: 'btn ghost sm', type: 'button', onclick: function () { go('groups'); } }, 'Change who is in which group')) : null,
    ifr));
  mountModule('roster', ifr, function () {}).catch(function (e) { toast(e.message, true); });
}


function copyText(text, source) {
  var done = function () { toast('Copied.'); };
  var manual = function () {
    if (source) { source.focus(); source.select(); }
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    if (ok) done(); else toast('Select the text and copy it manually.', true);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, manual); else manual();
}

/* ---------------- Warm Up (duty start report) ---------------- */
var WARMUP_TASKS = {
  Morning: ['Breakdown Maintenance', 'BMS Photo Update', 'Routine Check', 'Call Back Attend', 'Cleaning Check'],
  Evening: ['BMS Photo Update', 'Daily Routine Check', 'Breakdown Maintenance', 'Dry Run Check', 'Cleaning Check', 'Call Back Attend'],
  Night: ['Preventive Maintenance']
};

function view_warmup(root) {
  /* Name & designation: a dropdown of staff (quick pick in Guest mode); a logged-in user is pre-selected automatically. */
  function nameLabel(u) { return u.name + (u.designation ? ' (' + u.designation + ')' : ''); }
  var myLabel = isGuest() ? '' : nameLabel(App.user);
  var nameEl = el('select', { id: 'wuName' });
  function fillNames(users) {
    var keep = nameEl.value || myLabel, seen = {}, labels = [];
    (users || []).forEach(function (u) { if (u.status && u.status !== 'Active') return; var l = nameLabel(u); if (!seen[l]) { seen[l] = 1; labels.push(l); } });
    if (myLabel && !seen[myLabel]) labels.unshift(myLabel);
    clear(nameEl).appendChild(el('option', { value: '' }, '— Select name —'));
    labels.forEach(function (l) { nameEl.appendChild(el('option', { value: l }, l)); });
    nameEl.value = keep && seen[keep] || keep === myLabel ? keep : '';
  }
  fillNames([]);
  api('staff.list').then(function (d) { fillNames(d.users); update(); }, function () {});
  var shiftEl = el('select', { id: 'wuShift' }, ['Morning', 'Evening', 'Night'].map(function (s) { return el('option', { value: s }, s); }));
  var startEl = el('select', { id: 'wuStart' }), endEl = el('select', { id: 'wuEnd' });
  for (var i = 1; i <= 16; i++) { var l = 'S-' + pad2(i); startEl.appendChild(el('option', { value: l }, l)); endEl.appendChild(el('option', { value: l }, l)); }
  startEl.value = 'S-01'; endEl.value = 'S-07';
  var endField = el('div', {}, el('label', { for: 'wuEnd' }, 'End station'), endEl);
  var dateEl = el('input', { id: 'wuDate', readonly: true });
  var reportEl = el('textarea', { class: 'report', id: 'wuReport', 'aria-label': 'Report text', style: 'min-height:300px;width:100%' });
  var prev = el('div', {});

  function dateStr() { var n = new Date(); return pad2(n.getDate()) + '/' + pad2(n.getMonth() + 1) + '/' + n.getFullYear(); }
  function update() {
    var date = dateStr(), shift = shiftEl.value, start = startEl.value, end = endEl.value;
    var area = shift === 'Night' ? start : start + ' To ' + end;
    dateEl.value = date; endField.hidden = shift === 'Night';
    var items = WARMUP_TASKS[shift].map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n');
    reportEl.value = 'Assalamu Alaikum Sir,\n\nDate: ' + date + '\n\n' + shift + ' shift Duty has started.\n\nDuty Area: ' + area +
      "\n\nToday's Work Schedule:\n\n" + items + '\n\nName & Designation\n' + (nameEl.value.trim() || 'Name not entered') + '\nThank You Sir.';
  }
  [nameEl, shiftEl, startEl, endEl].forEach(function (e) { e.addEventListener('input', update); e.addEventListener('change', update); });
  var copyBtn = el('button', { class: 'btn', type: 'button', onclick: function () { copyText(reportEl.value, reportEl); } }, 'Copy report');
  var saveBtn = el('button', { class: 'btn green', type: 'button' }, 'Save to sheet');
  saveBtn.addEventListener('click', function () {
    busy(saveBtn, function () { return api('warmup.save', { shift: shiftEl.value, start: startEl.value, end: endEl.value, text: reportEl.value }); }, 'Saving…')
      .then(function () { toast('Report saved.'); loadPrev(); }, function () {});
  });
  var allBox = el('input', { type: 'checkbox', id: 'wuAll', style: 'width:auto;min-height:0' });
  function loadPrev() {
    api('warmup.list', { all: isAdmin() && allBox.checked }).then(function (rows) {
      clear(prev);
      if (!rows.length) return prev.appendChild(el('div', { class: 'empty', text: 'No saved reports yet.' }));
      rows.forEach(function (r) {
        prev.appendChild(el('div', { class: 'item', style: 'cursor:pointer', onclick: function () {
          var ta = el('textarea', { class: 'report', readonly: true, style: 'width:100%;min-height:280px' }); ta.value = r.text;
          modal('Report ' + r.date, el('div', {}, ta, el('div', { style: 'margin-top:8px' }, el('button', { class: 'btn', type: 'button', onclick: function () { copyText(r.text, ta); } }, 'Copy report'))));
        } }, el('div', {}, el('b', { text: r.date + ' · ' + r.shift }), el('div', { class: 'muted', text: r.area })), el('div', { class: 'muted', text: r.userName })));
      });
    }, function (e) { clear(prev); toast(e.message, true); });
  }
  allBox.addEventListener('change', loadPrev);
  clear(root).appendChild(el('div', {},
    el('h2', { class: 'title', text: 'Warm Up' }), el('p', { class: 'sub', text: 'Duty start message: choose the shift and stations, copy it, and save a record.' }),
    el('div', { class: 'grid g2' },
      el('div', { class: 'card' }, el('div', { class: 'form' },
        el('div', { class: 'full' }, el('label', { for: 'wuName' }, 'Name and designation'), nameEl),
        el('div', {}, el('label', { for: 'wuShift' }, 'Shift'), shiftEl), el('div', {}, el('label', { for: 'wuStart' }, 'Start station'), startEl), endField,
        el('div', {}, el('label', { for: 'wuDate' }, "Today's date"), dateEl))),
      el('div', { class: 'card' }, el('h3', { text: 'Report' }), reportEl,
        el('div', { class: 'row', style: 'margin-top:10px' }, copyBtn, saveBtn))),
    el('div', { class: 'card' }, el('div', { class: 'row between' }, el('h3', { text: 'Saved reports' }),
      isAdmin() ? el('label', { for: 'wuAll', style: 'margin:0;display:flex;gap:6px;align-items:center' }, allBox, 'Show everyone') : null), prev)));
  update(); loadPrev();
}



/* ---------- Today's Duty: who is on each shift, for today or any other day ---------- */
function view_today(root, arg) {
  var date = (arg && arg.date) || '', box = el('div', {});
  var inp = el('input', { type: 'date', 'aria-label': 'Date' });
  function shiftDay(n) { var d = new Date((inp.value || todayIso()) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); inp.value = d.toISOString().slice(0, 10); load(); }
  var prev = el('button', { class: 'btn ghost', type: 'button', 'aria-label': 'Previous day' }, '\u2039 Previous');
  var next = el('button', { class: 'btn ghost', type: 'button', 'aria-label': 'Next day' }, 'Next \u203A');
  var todayBtn = el('button', { class: 'btn teal', type: 'button' }, 'Today');
  prev.addEventListener('click', function () { shiftDay(-1); }); next.addEventListener('click', function () { shiftDay(1); });
  todayBtn.addEventListener('click', function () { inp.value = todayIso(); load(); }); inp.addEventListener('change', load);
  inp.value = date || todayIso();

  var WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function load() {
    if (!inp.value) return;
    loading(box);
    api('roster.duty', { date: inp.value }).then(function (d) {
      clear(box);
      var p = d.date.split('-');
      box.appendChild(el('div', { class: 'card' }, el('div', { class: 'row between' },
        el('div', {}, el('h3', { style: 'margin:0', text: WD[d.weekday] + ', ' + (+p[2]) + ' ' + MONTH_NAMES[+p[1] - 1] + ' ' + p[0] }),
          el('div', { class: 'muted', text: d.date === d.today ? 'Today' : (d.date < d.today ? 'An earlier day' : 'A coming day') })),
        el('div', { class: 'chips' }, ['M', 'E', 'N', 'R', 'O', 'G'].filter(function (k) { return d.shifts[k].length || k !== 'G'; }).map(function (k) {
          return el('span', { class: 'badge sh-' + k, text: k + ' ' + d.shifts[k].length });
        })))));
      ['M', 'E', 'N', 'R', 'O', 'G'].forEach(function (k) {
        var list = d.shifts[k]; if (!list.length && k === 'G') return;
        var card = el('div', { class: 'card' }, el('div', { class: 'row between' },
          el('div', {}, el('span', { class: 'badge sh-' + k, text: k }), ' ', el('b', { text: SHIFT_LABEL[k] }), ' ', el('span', { class: 'muted', text: SHIFT_TIME[k] })),
          el('span', { class: 'badge', text: list.length + (list.length === 1 ? ' person' : ' people') })));
        if (!list.length) card.appendChild(el('div', { class: 'muted', style: 'padding:8px 0', text: 'Nobody.' }));
        list.forEach(function (u) {
          card.appendChild(el('div', { class: 'item', style: 'align-items:center' },
            el('div', { style: 'min-width:0' }, el('b', { text: u.name }), el('div', { class: 'muted', text: u.designation })),
            u.mobile ? el('a', { class: 'btn ghost sm', href: 'tel:' + u.mobile, text: u.mobile }) : null));
        });
        box.appendChild(card);
      });
    }, function (e) { fail(box, e); });
  }
  clear(root).appendChild(el('div', {},
    el('h2', { class: 'title', text: "Today's Duty" }),
    el('p', { class: 'sub', text: 'Who is on Morning, Evening, Night, Rest and Off duty. Use the arrows or pick a date to see any other day.' }),
    el('div', { class: 'card' }, el('div', { class: 'row' }, prev, inp, next, todayBtn)), box));
  load();
}

/* Make the side menu sit right under the sticky banner (desktop). */
(function () { var b = document.getElementById('sitebar'); function f() { document.documentElement.style.setProperty('--bar-h', b.offsetHeight + 'px'); }
  if (window.ResizeObserver) new ResizeObserver(f).observe(b); window.addEventListener('resize', f); f(); })();
if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () {});
if (!window.DMTCL_TRANSPORT && (!window.DMTCL_API_URL || /PASTE_/.test(window.DMTCL_API_URL))) {
  document.getElementById('view').innerHTML = '<div class="setupmsg"><b>One last step.</b><br>Open <code>config.js</code> and paste your Apps Script web app URL (it ends with <code>/exec</code>), then reload this page. See README.md, step 3.</div>';
  document.getElementById('nav').hidden = true;
} else boot();
