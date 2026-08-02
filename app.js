/**
 * SaathiRelay — main application controller
 */
import {
  getProfile,
  saveProfile,
  saveRequest,
  getAllRequests,
  saveResponse,
  getResponsesForRequest,
  getRelayLog,
  generateId,
} from './db.js';
import {
  initRelay,
  onRelayEvent,
  relayEmergencyRequest,
  relayHelperResponse,
  relayStatusUpdate,
  getRelayStats,
} from './relay.js';

const EMERGENCY_TYPES = [
  { id: 'medical', label: 'Medical emergency', icon: '🏥', priority: 1 },
  { id: 'fire', label: 'Fire', icon: '🔥', priority: 1 },
  { id: 'flood', label: 'Flood / water', icon: '🌊', priority: 2 },
  { id: 'safety', label: 'Personal safety', icon: '🛡️', priority: 1 },
  { id: 'supplies', label: 'Food / supplies', icon: '📦', priority: 3 },
  { id: 'other', label: 'Other emergency', icon: '⚠️', priority: 3 },
];

const ROLES = [
  { id: 'requester', label: 'Need help', desc: 'Send an emergency assistance request' },
  { id: 'helper', label: 'Offer help', desc: 'Respond to nearby community requests' },
  { id: 'relay', label: 'Relay node', desc: 'Forward messages for others offline' },
];

const STATUS_LABELS = {
  open: 'Open — waiting for help',
  acknowledged: 'Acknowledged — helper en route',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
};

let state = {
  profile: null,
  view: 'home',
  requests: [],
  selectedRequestId: null,
  respondToId: null,
  relayLog: [],
  online: navigator.onLine,
  settings: { largeText: false, highContrast: false, reducedMotion: false },
};

// DOM refs — populated on init
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function announce(message, priority = 'polite') {
  const region = $('#sr-announcer');
  if (!region) return;
  region.setAttribute('aria-live', priority);
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = message;
  });
}

function formatTime(ts) {
  return new Date(ts).toLocaleString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  });
}

function priorityLabel(p) {
  return p === 1 ? 'Critical' : p === 2 ? 'Urgent' : 'Standard';
}

async function loadState() {
  state.profile = await getProfile();
  state.requests = (await getAllRequests()).sort((a, b) => b.createdAt - a.createdAt);
  state.relayLog = await getRelayLog();
}

function applySettings() {
  const root = document.documentElement;
  root.classList.toggle('large-text', state.settings.largeText);
  root.classList.toggle('high-contrast', state.settings.highContrast);
  root.classList.toggle('reduced-motion', state.settings.reducedMotion);
  localStorage.setItem('saathi-settings', JSON.stringify(state.settings));
}

function loadSettings() {
  try {
    const saved = localStorage.getItem('saathi-settings');
    if (saved) state.settings = { ...state.settings, ...JSON.parse(saved) };
  } catch (_) {}
  applySettings();
}

function setView(view) {
  state.view = view;
  render();
  const main = $('#main-content');
  if (main) main.focus();
}

function updateOnlineStatus() {
  state.online = navigator.onLine;
  const badge = $('#connection-status');
  if (badge) {
    badge.textContent = state.online ? 'Online' : 'Offline — local relay active';
    badge.className = `status-badge ${state.online ? 'online' : 'offline'}`;
  }
}

// --- Profile setup ---

async function ensureProfile() {
  if (state.profile?.displayName && state.profile?.role) return;

  setView('setup');
}

async function handleSetupSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const displayName = form.displayName.value.trim();
  const role = form.role.value;
  const phone = form.phone.value.trim();

  if (!displayName || !role) {
    announce('Please enter your name and select a role', 'assertive');
    return;
  }

  const nodeId = state.profile?.nodeId || generateId();
  state.profile = { displayName, role, phone, nodeId, createdAt: Date.now() };
  await saveProfile(state.profile);
  initRelay(state.profile);
  announce(`Welcome ${displayName}. SaathiRelay is ready.`);
  setView('home');
}

// --- Emergency request ---

async function handleRequestSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const typeId = form.emergencyType.value;
  const typeInfo = EMERGENCY_TYPES.find((t) => t.id === typeId);
  const description = form.description.value.trim();
  const locationNote = form.locationNote.value.trim();
  const shareLocation = form.shareLocation.checked;

  let coords = null;
  if (shareLocation && 'geolocation' in navigator) {
    try {
      coords = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
          reject,
          { timeout: 8000, maximumAge: 60000 }
        );
      });
    } catch (_) {
      announce('Location unavailable — request saved without GPS', 'polite');
    }
  }

  const request = {
    id: generateId(),
    type: typeId,
    typeLabel: typeInfo?.label || typeId,
    priority: typeInfo?.priority || 3,
    description,
    locationNote,
    coords,
    status: 'open',
    requesterName: state.profile.displayName,
    requesterNode: state.profile.nodeId,
    requesterPhone: state.profile.phone || null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    hops: 0,
  };

  await saveRequest(request);
  relayEmergencyRequest(request);
  state.requests.unshift(request);

  announce(`Emergency request sent: ${typeInfo?.label}. Relaying to community.`, 'assertive');
  setView('my-requests');
}

// --- Helper response ---

async function handleRespond(requestId, etaMinutes = null) {
  const request = state.requests.find((r) => r.id === requestId);
  if (!request || request.status !== 'open') return;

  const eta = etaMinutes;

  const response = {
    id: generateId(),
    requestId,
    helperName: state.profile.displayName,
    helperNode: state.profile.nodeId,
    helperPhone: state.profile.phone || null,
    eta: eta ? parseInt(eta, 10) : null,
    message: 'I can help — on my way.',
    createdAt: Date.now(),
  };

  await saveResponse(response);
  relayHelperResponse(response);

  const updates = { status: 'acknowledged', updatedAt: Date.now(), helperName: state.profile.displayName };
  await saveRequest({ ...request, ...updates });
  relayStatusUpdate(requestId, updates);

  const idx = state.requests.findIndex((r) => r.id === requestId);
  if (idx >= 0) state.requests[idx] = { ...request, ...updates };

  announce(`You responded to ${request.typeLabel} request`, 'assertive');
  render();
}

async function handleResolve(requestId) {
  const request = state.requests.find((r) => r.id === requestId);
  if (!request) return;

  const updates = { status: 'resolved', updatedAt: Date.now() };
  await saveRequest({ ...request, ...updates });
  relayStatusUpdate(requestId, updates);

  const idx = state.requests.findIndex((r) => r.id === requestId);
  if (idx >= 0) state.requests[idx] = { ...request, ...updates };

  announce('Request marked as resolved', 'polite');
  render();
}

// --- Render ---

function renderSetup() {
  return `
    <section class="panel" aria-labelledby="setup-heading">
      <h2 id="setup-heading">Set up SaathiRelay</h2>
      <p class="lead">Works offline. Your device relays emergency requests to nearby community members.</p>
      <form id="setup-form" class="form">
        <div class="field">
          <label for="displayName">Your name <span class="req">*</span></label>
          <input id="displayName" name="displayName" type="text" required autocomplete="name"
            placeholder="How helpers will see you" value="${state.profile?.displayName || ''}" />
        </div>
        <div class="field">
          <label for="phone">Phone (optional)</label>
          <input id="phone" name="phone" type="tel" autocomplete="tel"
            placeholder="For direct contact when reachable" value="${state.profile?.phone || ''}" />
        </div>
        <fieldset class="field">
          <legend>Your role <span class="req">*</span></legend>
          ${ROLES.map(
            (r) => `
            <label class="radio-card">
              <input type="radio" name="role" value="${r.id}" required
                ${state.profile?.role === r.id ? 'checked' : ''} />
              <span class="radio-card-body">
                <strong>${r.label}</strong>
                <small>${r.desc}</small>
              </span>
            </label>`
          ).join('')}
        </fieldset>
        <button type="submit" class="btn btn-primary btn-lg">Start SaathiRelay</button>
      </form>
    </section>`;
}

function renderHome() {
  const stats = getRelayStats();
  const openCount = state.requests.filter((r) => r.status === 'open').length;

  return `
    <section class="hero" aria-labelledby="hero-heading">
      <h2 id="hero-heading">Community Emergency Relay</h2>
      <p class="lead">Request help, offer assistance, or relay messages — even without internet.</p>
    </section>

    <div class="stats-grid" role="group" aria-label="Relay statistics">
      <div class="stat-card">
        <span class="stat-value">${openCount}</span>
        <span class="stat-label">Open requests</span>
      </div>
      <div class="stat-card">
        <span class="stat-value">${stats.received}</span>
        <span class="stat-label">Packets received</span>
      </div>
      <div class="stat-card">
        <span class="stat-value">${stats.forwarded}</span>
        <span class="stat-label">Relayed forward</span>
      </div>
    </div>

    <nav class="action-grid" aria-label="Main actions">
      ${state.profile?.role === 'requester' || state.profile?.role === 'relay'
        ? `<button class="action-card emergency-action" data-view="new-request">
            <span class="action-icon" aria-hidden="true">🆘</span>
            <span class="action-label">Request emergency help</span>
          </button>`
        : ''}
      ${state.profile?.role === 'helper' || state.profile?.role === 'relay'
        ? `<button class="action-card" data-view="nearby">
            <span class="action-icon" aria-hidden="true">🤝</span>
            <span class="action-label">View requests nearby</span>
            ${openCount ? `<span class="badge">${openCount}</span>` : ''}
          </button>`
        : ''}
      <button class="action-card" data-view="my-requests">
        <span class="action-icon" aria-hidden="true">📋</span>
        <span class="action-label">My requests</span>
      </button>
      <button class="action-card" data-view="relay-log">
        <span class="action-icon" aria-hidden="true">📡</span>
        <span class="action-label">Relay activity</span>
      </button>
    </nav>`;
}

function renderNewRequest() {
  return `
    <section class="panel" aria-labelledby="new-request-heading">
      <h2 id="new-request-heading">Request emergency help</h2>
      <p class="lead">Your request is saved locally and relayed to nearby devices immediately.</p>
      <form id="request-form" class="form">
        <fieldset class="field">
          <legend>Emergency type <span class="req">*</span></legend>
          <div class="type-grid">
            ${EMERGENCY_TYPES.map(
              (t) => `
              <label class="type-card">
                <input type="radio" name="emergencyType" value="${t.id}" required />
                <span class="type-card-body">
                  <span aria-hidden="true">${t.icon}</span>
                  <span>${t.label}</span>
                  <small>${priorityLabel(t.priority)}</small>
                </span>
              </label>`
            ).join('')}
          </div>
        </fieldset>
        <div class="field">
          <label for="description">Describe the situation <span class="req">*</span></label>
          <textarea id="description" name="description" required rows="3"
            placeholder="What happened? Who needs help?"></textarea>
        </div>
        <div class="field">
          <label for="locationNote">Location details</label>
          <input id="locationNote" name="locationNote" type="text"
            placeholder="Landmark, building, area name" />
        </div>
        <div class="field checkbox-field">
          <label>
            <input type="checkbox" name="shareLocation" checked />
            Share GPS location if available
          </label>
        </div>
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" data-view="home">Cancel</button>
          <button type="submit" class="btn btn-emergency btn-lg">Send emergency request</button>
        </div>
      </form>
    </section>`;
}

function renderRequestCard(r, { showActions = true, isOwner = false, showRespondForm = false } = {}) {
  const priorityClass = r.priority === 1 ? 'critical' : r.priority === 2 ? 'urgent' : '';
  return `
    <article class="request-card ${priorityClass} status-${r.status}" aria-labelledby="req-${r.id}">
      <header class="request-header">
        <span class="request-type">${EMERGENCY_TYPES.find((t) => t.id === r.type)?.icon || '⚠️'} ${r.typeLabel}</span>
        <span class="request-status">${STATUS_LABELS[r.status] || r.status}</span>
      </header>
      <h3 id="req-${r.id}" class="visually-hidden">${r.typeLabel} request</h3>
      <p class="request-desc">${escapeHtml(r.description)}</p>
      ${r.locationNote ? `<p class="request-meta"><strong>Location:</strong> ${escapeHtml(r.locationNote)}</p>` : ''}
      ${r.coords ? `<p class="request-meta"><strong>GPS:</strong> ${r.coords.lat.toFixed(4)}, ${r.coords.lng.toFixed(4)}</p>` : ''}
      <p class="request-meta">
        <strong>From:</strong> ${escapeHtml(r.requesterName)}
        ${r.requesterPhone ? ` · ${escapeHtml(r.requesterPhone)}` : ''}
        · ${formatTime(r.createdAt)}
      </p>
      ${r.helperName ? `<p class="request-meta helper-info"><strong>Helper:</strong> ${escapeHtml(r.helperName)}</p>` : ''}
      ${showActions ? `
        <div class="request-actions">
          ${!isOwner && r.status === 'open' && (state.profile?.role === 'helper' || state.profile?.role === 'relay') && !showRespondForm
            ? `<button class="btn btn-primary" data-show-respond="${r.id}">I can help</button>`
            : ''}
          ${showRespondForm ? `
            <form class="respond-form" data-respond-form="${r.id}" aria-label="Confirm help response">
              <label for="eta-${r.id}">ETA (minutes, optional)</label>
              <input id="eta-${r.id}" name="eta" type="number" min="1" max="999" placeholder="e.g. 15" />
              <div class="form-actions">
                <button type="button" class="btn btn-secondary" data-cancel-respond="${r.id}">Cancel</button>
                <button type="submit" class="btn btn-primary">Confirm — I'm on my way</button>
              </div>
            </form>` : ''}
          ${isOwner && r.status !== 'resolved'
            ? `<button class="btn btn-secondary" data-resolve="${r.id}">Mark resolved</button>`
            : ''}
        </div>` : ''}
    </article>`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function renderNearby() {
  const open = state.requests.filter((r) => r.status === 'open' || r.status === 'acknowledged');
  return `
    <section class="panel" aria-labelledby="nearby-heading">
      <h2 id="nearby-heading">Nearby requests</h2>
      <p class="lead">${open.length ? `${open.length} request(s) relayed to this device.` : 'No open requests on this device yet.'}</p>
      <div class="request-list" role="list">
        ${open.length
          ? open.map((r) => `<div role="listitem">${renderRequestCard(r, {
              isOwner: r.requesterNode === state.profile?.nodeId,
              showRespondForm: state.respondToId === r.id,
            })}</div>`).join('')
          : '<p class="empty-state">Open another tab as a requester to simulate relay, or wait for community requests.</p>'}
      </div>
      <button class="btn btn-secondary" data-view="home">Back</button>
    </section>`;
}

function renderMyRequests() {
  const mine = state.requests.filter((r) => r.requesterNode === state.profile?.nodeId);
  return `
    <section class="panel" aria-labelledby="my-requests-heading">
      <h2 id="my-requests-heading">My requests</h2>
      <div class="request-list" role="list">
        ${mine.length
          ? mine.map((r) => `<div role="listitem">${renderRequestCard(r, { isOwner: true })}</div>`).join('')
          : '<p class="empty-state">You have not sent any requests yet.</p>'}
      </div>
      <div class="form-actions">
        <button class="btn btn-emergency" data-view="new-request">New request</button>
        <button class="btn btn-secondary" data-view="home">Back</button>
      </div>
    </section>`;
}

function renderRelayLog() {
  return `
    <section class="panel" aria-labelledby="relay-heading">
      <h2 id="relay-heading">Relay activity</h2>
      <p class="lead">Messages received and forwarded by this device.</p>
      <ol class="relay-log" aria-label="Relay log entries">
        ${state.relayLog.length
          ? state.relayLog
              .map(
                (e) => `
            <li>
              <span class="log-action">${e.action}</span>
              <span class="log-type">${e.type || '—'}</span>
              <span class="log-time">${formatTime(e.timestamp)}</span>
              ${e.hop != null ? `<span class="log-hop">TTL ${e.hop}</span>` : ''}
            </li>`
              )
              .join('')
          : '<li class="empty-state">No relay activity yet.</li>'}
      </ol>
      <button class="btn btn-secondary" data-view="home">Back</button>
    </section>`;
}

function renderSettings() {
  return `
    <section class="panel" aria-labelledby="settings-heading">
      <h2 id="settings-heading">Accessibility &amp; settings</h2>
      <form id="settings-form" class="form">
        <div class="field checkbox-field">
          <label>
            <input type="checkbox" name="largeText" ${state.settings.largeText ? 'checked' : ''} />
            Large text
          </label>
        </div>
        <div class="field checkbox-field">
          <label>
            <input type="checkbox" name="highContrast" ${state.settings.highContrast ? 'checked' : ''} />
            High contrast mode
          </label>
        </div>
        <div class="field checkbox-field">
          <label>
            <input type="checkbox" name="reducedMotion" ${state.settings.reducedMotion ? 'checked' : ''} />
            Reduce motion
          </label>
        </div>
        <div class="field">
          <label>Current role: <strong>${state.profile?.role || '—'}</strong></label>
          <button type="button" class="btn btn-secondary" id="change-role">Change profile</button>
        </div>
      </form>
      <button class="btn btn-secondary" data-view="home">Back</button>
    </section>`;
}

function render() {
  const app = $('#app');
  if (!app) return;

  const views = {
    setup: renderSetup,
    home: renderHome,
    'new-request': renderNewRequest,
    nearby: renderNearby,
    'my-requests': renderMyRequests,
    'relay-log': renderRelayLog,
    settings: renderSettings,
  };

  app.innerHTML = views[state.view]?.() || renderHome();
  bindViewEvents();
}

function bindViewEvents() {
  $$('[data-view]').forEach((el) => {
    el.addEventListener('click', () => setView(el.dataset.view));
  });

  const setupForm = $('#setup-form');
  if (setupForm) setupForm.addEventListener('submit', handleSetupSubmit);

  const requestForm = $('#request-form');
  if (requestForm) requestForm.addEventListener('submit', handleRequestSubmit);

  $$('[data-show-respond]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.respondToId = btn.dataset.showRespond;
      render();
      announce('Confirm your help response', 'polite');
    });
  });

  $$('[data-cancel-respond]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.respondToId = null;
      render();
    });
  });

  $$('[data-respond-form]').forEach((form) => {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = form.dataset.respondForm;
      const etaVal = form.eta?.value ? parseInt(form.eta.value, 10) : null;
      state.respondToId = null;
      handleRespond(id, etaVal);
    });
  });

  $$('[data-resolve]').forEach((btn) => {
    btn.addEventListener('click', () => handleResolve(btn.dataset.resolve));
  });

  const settingsForm = $('#settings-form');
  if (settingsForm) {
    settingsForm.addEventListener('change', (e) => {
      const { name, checked } = e.target;
      if (name in state.settings) {
        state.settings[name] = checked;
        applySettings();
        announce(`${name.replace(/([A-Z])/g, ' $1')} ${checked ? 'enabled' : 'disabled'}`);
      }
    });
  }

  const changeRole = $('#change-role');
  if (changeRole) {
    changeRole.addEventListener('click', () => setView('setup'));
  }
}

async function refreshRequests() {
  state.requests = (await getAllRequests()).sort((a, b) => b.createdAt - a.createdAt);
  state.relayLog = await getRelayLog();
  if (['home', 'nearby', 'my-requests', 'relay-log'].includes(state.view)) {
    render();
  }
}

async function init() {
  loadSettings();
  await loadState();

  if (state.profile) {
    initRelay(state.profile);
  }

  onRelayEvent(async (event) => {
    if (['new_request', 'new_response', 'request_updated', 'received'].includes(event.type)) {
      await refreshRequests();
      if (event.type === 'new_request') {
        announce(`New emergency request: ${event.request?.typeLabel}`, 'assertive');
      }
    }
  });

  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);
  updateOnlineStatus();

  $('#nav-settings')?.addEventListener('click', () => setView('settings'));
  $('#nav-home')?.addEventListener('click', () => setView('home'));

  if (!state.profile?.displayName) {
    setView('setup');
  } else {
    setView('home');
  }

  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js');
    } catch (err) {
      console.warn('SW registration failed:', err);
    }
  }
}

init();
