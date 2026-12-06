const VERSION = 9;
const CURRENCIES = ['AED', 'MVR', 'INR', 'USD'];
const EXPENSE_CATEGORIES = [
  ['Housing', '🏠'], ['Food', '🍲'], ['Transport', '🚕'], ['Bills', '💡'],
  ['Health', '❤️'], ['Debt', '🧾'], ['Savings', '🌱'], ['Shopping', '🛍️'],
  ['Entertainment', '🎬'], ['Travel', '✈️'], ['Other', '•••']
];
const INCOME_CATEGORIES = ['Salary', 'Bonus', 'Side income', 'Gift', 'Refund', 'Other income'];
const INCOME_CATEGORY_ICONS = { Salary: '💼', Bonus: '✨', 'Side income': '🛠️', Gift: '🎁', Refund: '↩️', 'Other income': '＋' };
const QUICK_NOTE_SUGGESTIONS = {
  Housing: 'Rent or home cost', Food: 'Groceries or meal', Transport: 'Taxi, bus or fuel', Bills: 'Monthly bill',
  Health: 'Medicine or care', Debt: 'Debt payment', Savings: 'Money set aside', Shopping: 'Household shopping',
  Entertainment: 'Movie or outing', Travel: 'Trip expense', Other: 'Other expense',
  Salary: 'Monthly salary', Bonus: 'Work bonus', 'Side income': 'Extra income', Gift: 'Gift received',
  Refund: 'Refund received', 'Other income': 'Other income'
};
const ESSENTIAL_CATEGORIES = ['Housing', 'Food', 'Transport', 'Bills', 'Health'];
const WANT_CATEGORIES = ['Shopping', 'Entertainment', 'Travel', 'Other'];
const METALS = [['XAU', 'Gold'], ['XAG', 'Silver'], ['XPT', 'Platinum'], ['XPD', 'Palladium']];
const CRYPTO = [['BTC', 'Bitcoin'], ['ETH', 'Ethereum'], ['LTC', 'Litecoin'], ['XRP', 'XRP'], ['DOT', 'Polkadot'], ['ADA', 'Cardano']];
const DEFAULT = {
  version: VERSION,
  settings: {
    base: 'MVR', lastCurrency: 'MVR', rates: { USD: 1, AED: 3.6725, MVR: 15.42, INR: 88 },
    paydayDay: null, funMode: true, debtStrategy: 'avalanche', lastExpenseCategory: 'Food', lastExpenseAccountId: '', lastIncomeAccountId: '',
    emailStatements: false, statementRecipientUserId: '', lastBackupAt: '', lastBackupHash: '',
    dataGeneration: 1, startDate: '', resetAt: ''
  },
  member: { displayName: '', role: '' }, people: [],
  transactions: [],
  budgets: {
    Housing: { amount: 11500, currency: 'MVR' }, Food: { amount: 3000, currency: 'MVR' },
    Bills: { amount: 1500, currency: 'MVR' }, Transport: { amount: 1000, currency: 'MVR' },
    Shopping: { amount: 2000, currency: 'MVR' }, Other: { amount: 2000, currency: 'MVR' }
  },
  goals: [], debts: [], assets: [], accounts: [], recurring: [], contributions: [], snapshots: [], checkups: [],
  sinkingFunds: [], weeklyReviews: [], prices: {}
};

let state = structuredClone(DEFAULT);
let db = null;
let currentUser = null;
let householdId = null;
let dataGeneration = 1;
let stateKey = '';
let pendingKey = '';
let statementEmailKey = '';
let realtimeChannel = null;
let realtimeTimer = null;
let priceRefresh = null;
let durableCacheTimer = null;
let pendingEncryptedBackup = null;
let pendingOperationsMemory = [];
let statementEmailQueueMemory = [];
let statementEmailProviderReady = null;
let statementEmailRecipientReady = false;
let statementEmailRecipient = '';
let statementEmailLastStatus = '';
let currentPage = 'today';
let wealthChartMode = 'actual';
let moneyCheckMode = 'accounts';
let timelineFilter = 'all';
let cashflowDays = 30;
let statementPeriod = 'month';
let statementKind = 'all';
let statementFrom = '';
let statementTo = '';
let reportPeriod = 'month';
let reportFrom = '';
let reportTo = '';
let activeStatementGraphModel = null;
let calendarMonth = '';
let toastTimer = null;
let pendingQuickAction = new URLSearchParams(location.search).get('quick') || '';
let pendingRestoreData = null;
let sakhiTourStep = 0;
let sakhiTourReturnFocus = null;
let sakhiTourCelebrated = false;
let sakhiPractice = null;
let pushReminderState = { supported: null, enabled: false, busy: false, message: '' };

const $ = id => document.getElementById(id);
const clone = value => structuredClone(value);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char]);
const safeParse = value => { try { return JSON.parse(value); } catch (_error) { return null; } };
const storageGet = key => { try { return localStorage.getItem(key); } catch (_error) { return null; } };
const localDate = date => {
  const d = date || new Date();
  const offset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offset).toISOString().slice(0, 10);
};
const today = () => localDate();
const monthKey = (date = today()) => date.slice(0, 7);
const monthStart = (date = today()) => `${monthKey(date)}-01`;
const trackingStartDate = () => state.settings.startDate || '';
const entryDefaultDate = () => trackingStartDate() && today() < trackingStartDate() ? trackingStartDate() : today();
const cleanCurrency = value => String(value || '').trim();
const currencyOptions = selected => CURRENCIES.map(c => `<option${c === selected ? ' selected' : ''}>${c}</option>`).join('');
const TEXT_SIZE_KEY = 'our_dhan_text_size_v1';
const TEXT_SIZE_CHOICES = ['small', 'standard', 'large'];

function renderTextSizeSettings() {
  const selected = document.documentElement.dataset.textSize || 'small';
  document.querySelectorAll('[data-text-size-choice]').forEach(button => {
    const active = button.dataset.textSizeChoice === selected;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function applyTextSize(size, announce = false) {
  const selected = TEXT_SIZE_CHOICES.includes(size) ? size : 'small';
  document.documentElement.dataset.textSize = selected;
  try { localStorage.setItem(TEXT_SIZE_KEY, selected); } catch (_error) { /* Per-device preference only. */ }
  renderTextSizeSettings();
  if (announce) toast(`${selected === 'small' ? 'Small' : selected === 'large' ? 'Large' : 'Default'} text selected`);
}

function setAppTextSize(size) { applyTextSize(size, true); }

applyTextSize(storageGet(TEXT_SIZE_KEY) || 'small');

function normalizeState(raw) {
  const input = raw || {};
  const next = Object.assign(clone(DEFAULT), input);
  next.version = VERSION;
  next.settings = Object.assign({}, DEFAULT.settings, input.settings || {});
  next.settings.rates = Object.assign({}, DEFAULT.settings.rates, input.settings?.rates || {});
  next.settings.base = CURRENCIES.includes(next.settings.base) ? next.settings.base : 'MVR';
  next.settings.lastCurrency = CURRENCIES.includes(next.settings.lastCurrency) ? next.settings.lastCurrency : next.settings.base;
  next.member = Object.assign({}, DEFAULT.member, input.member || {});
  next.settings.debtStrategy = ['avalanche', 'snowball'].includes(next.settings.debtStrategy) ? next.settings.debtStrategy : 'avalanche';
  for (const key of ['people', 'transactions', 'goals', 'debts', 'assets', 'accounts', 'recurring', 'contributions', 'snapshots', 'checkups', 'sinkingFunds', 'weeklyReviews']) {
    next[key] = Array.isArray(next[key]) ? next[key] : [];
  }
  next.assets = next.assets.map(asset => {
    const parsedCost = asset.costBasis == null || asset.costBasis === '' ? null : Number(asset.costBasis);
    const costCurrency = CURRENCIES.includes(cleanCurrency(asset.costCurrency))
      ? cleanCurrency(asset.costCurrency)
      : CURRENCIES.includes(cleanCurrency(asset.currency)) ? cleanCurrency(asset.currency) : next.settings.base;
    return {
      ...asset,
      costBasis: Number.isFinite(parsedCost) ? parsedCost : null,
      costCurrency,
      acquiredDate: String(asset.acquiredDate || '').slice(0, 10)
    };
  });
  next.prices = next.prices && typeof next.prices === 'object' ? next.prices : {};
  const sourceBudgets = input.budgets && typeof input.budgets === 'object' ? input.budgets : DEFAULT.budgets;
  next.budgets = Object.fromEntries(Object.entries(sourceBudgets).map(([category, value]) => [
    category,
    typeof value === 'object'
      ? { amount: Number(value.amount) || 0, currency: cleanCurrency(value.currency) || next.settings.base }
      : { amount: Number(value) || 0, currency: next.settings.base }
  ]));
  return next;
}

const DURABLE_CACHE_DB = 'our_dhan_durable_cache_v1';
const DURABLE_CACHE_STORE = 'household_states';
const LOCAL_CACHE_LIMIT = 1_500_000;

function openDurableCache() {
  if (!('indexedDB' in window)) return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const request = indexedDB.open(DURABLE_CACHE_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(DURABLE_CACHE_STORE)) request.result.createObjectStore(DURABLE_CACHE_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch (_error) { resolve(null); }
  });
}

async function durableCacheGet(key) {
  const database = await openDurableCache();
  if (!database) return '';
  const stored = await new Promise(resolve => {
    try {
      const request = database.transaction(DURABLE_CACHE_STORE, 'readonly').objectStore(DURABLE_CACHE_STORE).get(key);
      request.onsuccess = () => { database.close(); resolve(request.result || ''); };
      request.onerror = () => { database.close(); resolve(''); };
    } catch (_error) { database.close(); resolve(''); }
  });
  if (typeof stored === 'string') return stored;
  if (stored?.format !== 'gzip-json' || !(stored.bytes instanceof ArrayBuffer) || !('DecompressionStream' in window)) return '';
  try {
    const stream = new Blob([stored.bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
  } catch (_error) { return ''; }
}

async function durableCacheSet(key, value) {
  const database = await openDurableCache();
  if (!database) return;
  let stored = value;
  if (typeof value === 'string' && value.length > 4096 && 'CompressionStream' in window) {
    try {
      const stream = new Blob([value]).stream().pipeThrough(new CompressionStream('gzip'));
      stored = { format: 'gzip-json', bytes: await new Response(stream).arrayBuffer() };
    } catch (_error) { stored = value; }
  }
  await new Promise(resolve => {
    try {
      const transaction = database.transaction(DURABLE_CACHE_STORE, 'readwrite');
      transaction.objectStore(DURABLE_CACHE_STORE).put(stored, key);
      transaction.oncomplete = resolve;
      transaction.onerror = resolve;
      transaction.onabort = resolve;
    } catch (_error) { resolve(); }
  });
  database.close();
}

function cache() {
  if (!stateKey) return;
  const key = stateKey;
  const serialized = JSON.stringify(state);
  try {
    if (serialized.length <= LOCAL_CACHE_LIMIT) localStorage.setItem(key, serialized);
    else localStorage.removeItem(key);
  } catch (_error) {
    try { localStorage.removeItem(key); } catch (_ignored) { /* Supabase remains the source of truth. */ }
  }
  clearTimeout(durableCacheTimer);
  durableCacheTimer = setTimeout(() => durableCacheSet(key, serialized), 180);
}

async function loadScopedState(generation = 1) {
  const generationSuffix = `:g${generation}`;
  stateKey = `our_dhan_v9:${householdId}:${currentUser.id}${generationSuffix}`;
  pendingKey = `our_dhan_pending_v9:${householdId}:${currentUser.id}${generationSuffix}`;
  statementEmailKey = `our_dhan_statement_email_v1:${householdId}:${currentUser.id}${generationSuffix}`;
  const legacyStateKeys = [
    `our_dhan_v9:${householdId}:${currentUser.id}`,
    `our_budget_v8:${householdId}:${currentUser.id}`,
    `our_budget_v7:${householdId}:${currentUser.id}`,
    `our_budget_v6:${householdId}:${currentUser.id}`,
    `our_budget_v5:${householdId}:${currentUser.id}`,
    'our_budget_v4', 'our_budget_v3', 'our_budget_v2'
  ];
  const legacyPendingKeys = [
    `our_dhan_pending_v9:${householdId}:${currentUser.id}`,
    `our_budget_pending_v8:${householdId}:${currentUser.id}`,
    `our_budget_pending_v7:${householdId}:${currentUser.id}`,
    `our_budget_pending_v6:${householdId}:${currentUser.id}`,
    `our_budget_pending_v5:${householdId}:${currentUser.id}`
  ];
  let raw = safeParse(storageGet(stateKey));
  if (!raw) raw = safeParse(await durableCacheGet(stateKey));
  if (!raw && generation === 1) {
    for (const key of legacyStateKeys) {
      raw = safeParse(storageGet(key));
      if (raw) break;
    }
  }
  let queued = safeParse(storageGet(pendingKey));
  if (!Array.isArray(queued)) queued = safeParse(await durableCacheGet(`${pendingKey}:queue`));
  if (!Array.isArray(queued) && generation === 1) {
    for (const key of legacyPendingKeys) {
      const legacyQueued = safeParse(storageGet(key));
      if (Array.isArray(legacyQueued) && legacyQueued.length) { queued = legacyQueued; break; }
    }
  }
  pendingOperationsMemory = Array.isArray(queued) ? queued : [];
  savePending(pendingOperationsMemory);
  const legacyEmailKey = `our_dhan_statement_email_v1:${householdId}:${currentUser.id}`;
  const emailQueue = safeParse(storageGet(statementEmailKey)) || safeParse(await durableCacheGet(`${statementEmailKey}:queue`)) ||
    (generation === 1 ? safeParse(storageGet(legacyEmailKey)) || safeParse(await durableCacheGet(`${legacyEmailKey}:queue`)) : null);
  statementEmailQueueMemory = Array.isArray(emailQueue) ? emailQueue.slice(-24) : [];
  savePendingStatementEmails(statementEmailQueueMemory);
  state = normalizeState(raw);
  cache();
}

function pending() {
  if (!pendingKey) return [];
  try {
    const stored = safeParse(localStorage.getItem(pendingKey));
    if (Array.isArray(stored)) pendingOperationsMemory = stored;
  } catch (_error) { /* Keep the durable in-memory copy. */ }
  return pendingOperationsMemory;
}
function savePending(items) {
  if (!pendingKey) return;
  pendingOperationsMemory = [...items];
  const serialized = JSON.stringify(pendingOperationsMemory);
  durableCacheSet(`${pendingKey}:queue`, serialized);
  try {
    if (items.length) localStorage.setItem(pendingKey, serialized);
    else localStorage.removeItem(pendingKey);
  } catch (_error) {
    try {
      localStorage.removeItem(stateKey);
      if (items.length) localStorage.setItem(pendingKey, serialized);
      else localStorage.removeItem(pendingKey);
    } catch (_ignored) { /* IndexedDB still holds the offline queue. */ }
  }
  updateSyncStatus();
}

function pendingStatementEmails() {
  if (!statementEmailKey) return [];
  try {
    const stored = safeParse(localStorage.getItem(statementEmailKey));
    if (Array.isArray(stored)) statementEmailQueueMemory = stored;
  } catch (_error) { /* Keep the durable in-memory copy. */ }
  return statementEmailQueueMemory;
}

function savePendingStatementEmails(items) {
  if (!statementEmailKey) return;
  statementEmailQueueMemory = items.slice(-24);
  const serialized = JSON.stringify(statementEmailQueueMemory);
  durableCacheSet(`${statementEmailKey}:queue`, serialized);
  try {
    if (statementEmailQueueMemory.length) localStorage.setItem(statementEmailKey, serialized);
    else localStorage.removeItem(statementEmailKey);
  } catch (_error) { /* Finance sync remains independent of email delivery. */ }
}

async function refreshStatementEmailStatus() {
  if (!db || !currentUser || !householdId || !navigator.onLine) return;
  const { data, error } = await db.functions.invoke('email-monthly-statement', { body: { action: 'status' } });
  if (error || data?.error) {
    statementEmailProviderReady = false;
    statementEmailRecipientReady = false;
    statementEmailLastStatus = 'Email service is not ready yet.';
  } else {
    statementEmailProviderReady = data.providerReady === true;
    statementEmailRecipientReady = data.recipientReady === true;
    statementEmailRecipient = data.recipient || '';
    statementEmailLastStatus = statementEmailProviderReady && statementEmailRecipientReady ? 'Secure delivery is ready.'
      : data.reason === 'external_email_not_authorized' ? 'External email relay is not authorised.' : 'One-time email connection still needed.';
  }
  renderStatementEmailSettings();
}

async function flushStatementEmailQueue(silent = false) {
  if (!db || !householdId || !navigator.onLine || !state.settings.emailStatements) return false;
  const items = pendingStatementEmails();
  while (items.length) {
    const item = items[0];
    const { data, error } = await db.functions.invoke('email-monthly-statement', {
      body: { action: 'deliver', transactionId: item.transactionId }
    });
    if (error || data?.error) {
      statementEmailLastStatus = 'Statement is waiting; your money records are safe.';
      if (!silent) toast('Statement email is waiting. Your records are already saved.');
      renderStatementEmailSettings();
      return false;
    }
    if (data?.status === 'setup_required') {
      statementEmailProviderReady = false;
      statementEmailLastStatus = 'One-time email connection still needed.';
      if (!silent) toast('Statement saved. Finish email setup once to send it automatically.');
      renderStatementEmailSettings();
      return false;
    }
    if (['disabled', 'ignored'].includes(data?.status)) {
      items.shift();
      savePendingStatementEmails(items);
      continue;
    }
    if (['sent', 'already_sent'].includes(data?.status)) {
      statementEmailProviderReady = true;
      statementEmailRecipientReady = true;
      statementEmailRecipient = data.recipient || statementEmailRecipient;
      statementEmailLastStatus = data.status === 'sent' ? 'Last monthly statement sent ✓' : 'This month’s statement was already sent ✓';
      items.shift();
      savePendingStatementEmails(items);
      if (!silent && data.status === 'sent') toast('Previous month’s statement emailed ✓');
      continue;
    }
    statementEmailLastStatus = 'Statement delivery is processing.';
    renderStatementEmailSettings();
    return false;
  }
  renderStatementEmailSettings();
  return true;
}

function previousMonthRangeForDate(value = today()) {
  const currentStart = `${String(value || today()).slice(0, 7)}-01`;
  return { from: addMonths(currentStart, -1), to: addDays(currentStart, -1) };
}

function statementItemRange(item) {
  if (item?.periodStart && item?.periodEnd) return { from: item.periodStart, to: item.periodEnd };
  const salary = state.transactions.find(transaction => transaction.id === item?.transactionId);
  return previousMonthRangeForDate(salary?.date || item?.salaryDate || today());
}

function latestPreparedStatement(includeHandled = true) {
  return pendingStatementEmails()
    .map(item => Object.assign({}, item, statementItemRange(item)))
    .filter(item => includeHandled || !item.handledAt)
    .sort((left, right) => `${right.periodStart || right.from}${right.queuedAt || ''}`.localeCompare(`${left.periodStart || left.from}${left.queuedAt || ''}`))[0] || null;
}

function queueSalaryStatement(transaction) {
  if (transaction.type !== 'income' || transaction.category !== 'Salary') return;
  const range = previousMonthRangeForDate(transaction.date);
  const items = pendingStatementEmails();
  let item = items.find(entry => entry.periodStart === range.from || entry.transactionId === transaction.id);
  const shouldPrompt = !item;
  if (!item) {
    item = {
      transactionId: transaction.id,
      salaryDate: transaction.date,
      periodStart: range.from,
      periodEnd: range.to,
      queuedAt: new Date().toISOString(),
      promptedAt: '',
      handledAt: ''
    };
    items.push(item);
  } else {
    Object.assign(item, { transactionId: item.transactionId || transaction.id, salaryDate: transaction.date, periodStart: range.from, periodEnd: range.to });
  }
  if (shouldPrompt) item.promptedAt = new Date().toISOString();
  savePendingStatementEmails(items);
  renderStatementEmailSettings();
  if (state.settings.emailStatements) flushStatementEmailQueue(false);
  if (shouldPrompt) setTimeout(() => openPreparedMonthlyStatement(range.from), 180);
}
function enqueue(operation) {
  const items = pending();
  items.push(Object.assign({ queueId: crypto.randomUUID(), createdAt: new Date().toISOString() }, operation));
  savePending(items);
}

function updateSyncStatus(message = '') {
  if (!$('syncStatus')) return;
  const count = pendingKey ? pending().length : 0;
  $('syncStatus').textContent = message || (count
    ? `${count} change${count === 1 ? '' : 's'} waiting to sync`
    : currentUser ? 'Synced between both phones' : 'Offline');
}

function usd(value, currency) {
  const rate = Number(state.settings.rates[cleanCurrency(currency)]) || 1;
  return Number(value || 0) / rate;
}
function fromUSD(value, currency) {
  const rate = Number(state.settings.rates[cleanCurrency(currency)]) || 1;
  return Number(value || 0) * rate;
}
function money(value, currency = state.settings.base) {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(Number(value) || 0);
  } catch (_error) {
    return `${currency} ${(Number(value) || 0).toFixed(2)}`;
  }
}
function baseMoney(usdValue) { return money(fromUSD(usdValue, state.settings.base), state.settings.base); }
function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en', options).format(new Date(`${value.slice(0, 10)}T12:00:00`));
}
function rememberCurrency(currency) {
  if (!CURRENCIES.includes(currency)) return;
  state.settings.lastCurrency = currency;
  cache();
}
function accountName(id) { return state.accounts.find(a => a.id === id)?.name || ''; }
function activeAccounts() { return state.accounts.filter(a => a.active !== false); }
function activeGoals() { return state.goals.filter(g => g.active !== false); }
function activeDebts() { return state.debts.filter(d => d.active !== false || d.remaining > 0); }
function activeSinkingFunds() { return state.sinkingFunds.filter(fund => fund.active !== false && fund.saved + .005 < fund.target); }
function predatesAccountTracking(account, date) { return !!(account?.openingDate && date && date < account.openingDate); }
function updateHistoricalAccountHint(dateId, accountId, hintId) {
  const hint = $(hintId);
  if (!hint) return;
  const account = state.accounts.find(item => item.id === $(accountId)?.value);
  const date = $(dateId)?.value || '';
  const isOlder = predatesAccountTracking(account, date);
  hint.classList.toggle('hidden', !isOlder);
  hint.textContent = isOlder
    ? `Older record: it will stay in history and reports. ${account.name}'s current balance still starts on ${formatDate(account.openingDate)}.`
    : '';
}
function householdPeople() { return [...new Set([...state.people, state.member.displayName].map(name => String(name || '').trim()).filter(Boolean))]; }
function defaultPerson() { return state.member.displayName || 'Shared'; }
function peopleOptions(selected = defaultPerson()) {
  return [...new Set([...householdPeople(), 'Shared', selected].filter(Boolean))]
    .map(name => `<option${name === selected ? ' selected' : ''}>${esc(name)}</option>`).join('');
}

function toast(message) {
  const element = $('toast');
  if (!element) return;
  clearTimeout(toastTimer);
  element.textContent = message;
  element.classList.remove('hidden');
  toastTimer = setTimeout(() => element.classList.add('hidden'), 2600);
}
function celebrate() {
  if (!state.settings.funMode || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = $('confetti');
  const colors = ['#31846c', '#f1b94b', '#e96d5b', '#557fa3'];
  root.innerHTML = Array.from({ length: 24 }, (_, i) => `<i style="left:${5 + Math.random() * 90}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * .25}s;--drift:${-80 + Math.random() * 160}px"></i>`).join('');
  setTimeout(() => { root.innerHTML = ''; }, 1700);
}
function haptic() { if (navigator.vibrate) navigator.vibrate(18); }

function openModal(title, html) {
  $('modalTitle').textContent = title;
  $('modalContent').innerHTML = html;
  $('modal').classList.remove('hidden');
  const form = $('modalContent').querySelector('form');
  $('modal').classList.toggle('flowModal', !!form);
  prepareInlineControls($('modalContent'));
  if (form) setupFormFlow(form);
  document.body.style.overflow = 'hidden';
  setTimeout(() => $('modalContent').querySelector('.flowStep.active input:not([type="hidden"]), .flowStep.active textarea, input:not([type="hidden"]), textarea, button')?.focus(), 80);
}
function closeModal() {
  $('modal').classList.add('hidden');
  $('modal').classList.remove('flowModal');
  $('modalContent').innerHTML = '';
  document.body.style.overflow = '';
}

function sakhiTourStorageKey() {
  return `our_dhan_sakhi_practice_v1:${currentUser?.id || 'this-phone'}`;
}

function sakhiTourCompleted() {
  try { return !!safeParse(localStorage.getItem(sakhiTourStorageKey()))?.completedAt; }
  catch (_error) { return false; }
}

function updateSakhiTourLauncher() {
  const launcher = $('sakhiTourLauncher');
  if (!launcher) return;
  const completed = sakhiTourCompleted();
  launcher.classList.toggle('completed', completed);
  $('sakhiTourLauncherTitle').textContent = completed ? 'Replay Sakhi practice' : 'Sakhi practice';
  $('sakhiTourLauncherText').textContent = completed
    ? 'Practise again anytime · sample data only'
    : 'Learn Our DHAN in 5 playful minutes · sample data only';
  $('sakhiTourLauncherAction').textContent = completed ? 'Replay' : 'Start';
  launcher.querySelector('.sakhiTourPlay').textContent = completed ? '↻' : '▶';
}

function freshSakhiPractice() {
  return { action: '', actionCorrect: false, recordStage: 0, netWorthAnswer: 0, netWorthCorrect: false, buckets: [], routine: [] };
}

function openSakhiTour() {
  sakhiTourReturnFocus = document.activeElement;
  sakhiTourStep = 0;
  sakhiTourCelebrated = false;
  sakhiPractice = freshSakhiPractice();
  $('sakhiTourModal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  renderSakhiTour();
}

function closeSakhiTour() {
  $('sakhiTourModal').classList.add('hidden');
  $('sakhiTourContent').innerHTML = '';
  document.body.style.overflow = $('modal').classList.contains('hidden') ? '' : 'hidden';
  const returnFocus = sakhiTourReturnFocus;
  sakhiTourReturnFocus = null;
  if (returnFocus?.isConnected) setTimeout(() => returnFocus.focus(), 0);
}

function sakhiTourFooter(enabled = true, label = 'Continue') {
  return `<footer class="sakhiTourFooter">
    ${sakhiTourStep > 0 ? '<button class="sakhiTourBack" type="button" onclick="sakhiTourBack()">Back</button>' : ''}
    <button class="sakhiTourContinue" type="button" onclick="sakhiTourNext()"${enabled ? '' : ' disabled'}>${label}</button>
  </footer>`;
}

function sakhiTourWelcomeHtml() {
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LEARN BY TAPPING</span>
    <h2>Money practice, without the worry.</h2>
    <p class="sakhiTourLead">A short guided game for Sakhi. It uses pretend money and teaches the few actions that matter most.</p>
    <p class="sakhiTourMarathi" lang="mr">हा फक्त सराव आहे. तुमचे खरे पैसे किंवा नोंदी बदलणार नाहीत.</p>
    <div class="sakhiTourHeroArt" aria-hidden="true"><i class="sakhiTourSpark one"></i><div class="sakhiTourCoin">₹</div><i class="sakhiTourSpark two"></i></div>
    <span class="sakhiTourSafety">Practice only · nothing is saved</span>
    ${sakhiTourFooter(true, 'Start practice')}
  </section>`;
}

function sakhiTourActionHtml() {
  const options = [
    ['spend', '−', 'Add spend', 'Money left an account'],
    ['income', '＋', 'Add income', 'Money arrived'],
    ['transfer', '⇄', 'Transfer', 'Money moved between our accounts']
  ];
  const feedback = !sakhiPractice.action ? '' : sakhiPractice.actionCorrect
    ? '<div class="sakhiTourFeedback correct"><b>Exactly.</b> Groceries reduce the balance of the account that paid.</div>'
    : '<div class="sakhiTourFeedback"><b>Almost.</b> The money left an account, so try Add spend.</div>';
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LESSON 1 · PICK THE ACTION</span>
    <h2>We paid MVR 250 for groceries.</h2>
    <p class="sakhiTourLead">Which button should Sakhi use?</p>
    <p class="sakhiTourMarathi" lang="mr">किराणा खरेदीसाठी योग्य पर्याय निवडा.</p>
    <div class="sakhiTourOptions">${options.map(([value, icon, title, note]) => {
      const selected = sakhiPractice.action === value;
      const className = selected ? (value === 'spend' ? ' correct' : ' selected') : '';
      return `<button class="sakhiTourOption${className}" type="button" aria-pressed="${selected}" onclick="chooseSakhiTourAction('${value}')"><span>${icon}</span><span><b>${title}</b><small>${note}</small></span><i>${value === 'spend' && selected ? '✓' : ''}</i></button>`;
    }).join('')}</div>
    ${feedback}
    ${sakhiTourFooter(sakhiPractice.actionCorrect)}
  </section>`;
}

function sakhiTourRecordHtml() {
  const rows = [
    ['Date, amount and currency', 'Today · MVR 250', 'Looks right'],
    ['Paid from', 'Main account', 'Choose'],
    ['What was it for?', 'Food', 'Choose'],
    ['Who paid?', 'Sakhi', 'Choose'],
    ['Note', 'Groceries', 'Use note']
  ];
  const rowHtml = rows.map(([label, value, action], index) => {
    if (index < sakhiPractice.recordStage) return `<div class="sakhiPracticeRow done"><span>${label}</span><b>✓ ${value}</b></div>`;
    if (index === sakhiPractice.recordStage) return `<div class="sakhiPracticeRow active"><span>${label}</span><button type="button" onclick="advanceSakhiPractice()">${action}: ${value}</button></div>`;
    return `<div class="sakhiPracticeRow"><span>${label}</span><b>—</b></div>`;
  }).join('');
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LESSON 2 · REHEARSE A SPEND</span>
    <h2>One small step at a time.</h2>
    <p class="sakhiTourLead">Tap the highlighted row. This follows the same order as the real Add spend screen.</p>
    <p class="sakhiTourMarathi" lang="mr">एकावेळी एक पायरी पूर्ण करा. हा सराव खऱ्या खात्यात जतन होणार नाही.</p>
    <div class="sakhiPracticeCard">
      <div class="sakhiPracticeAmount"><div><span>Practice amount</span><b>MVR 250</b></div><i>Sample</i></div>
      <div class="sakhiPracticeRows">${rowHtml}</div>
    </div>
    ${sakhiPractice.recordStage >= rows.length ? '<div class="sakhiPracticeResult"><span>Main account changes by</span><b>− MVR 250</b></div>' : ''}
    ${sakhiTourFooter(sakhiPractice.recordStage >= rows.length)}
  </section>`;
}

function sakhiTourWorthHtml() {
  const answers = [6500, 11500, 18500];
  const feedback = !sakhiPractice.netWorthAnswer ? '' : sakhiPractice.netWorthCorrect
    ? '<div class="sakhiTourFeedback correct"><b>That is it.</b> MVR 10,000 + MVR 5,000 − MVR 3,500 = MVR 11,500.</div>'
    : '<div class="sakhiTourFeedback"><b>Try once more.</b> Debt is subtracted, not added.</div>';
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LESSON 3 · READ THE MONEY PAGE</span>
    <h2>What is our net worth?</h2>
    <p class="sakhiTourLead">Accounts and assets help it grow. Debt pulls it down.</p>
    <p class="sakhiTourMarathi" lang="mr">खाती + मालमत्ता − कर्ज = निव्वळ संपत्ती.</p>
    <div class="sakhiWorthEquation">
      <div class="sakhiWorthTerm"><span>Accounts</span><b>MVR 10,000</b></div><i class="sakhiWorthSymbol">+</i>
      <div class="sakhiWorthTerm asset"><span>Assets</span><b>MVR 5,000</b></div><i class="sakhiWorthSymbol">−</i>
      <div class="sakhiWorthTerm debt"><span>Debt</span><b>MVR 3,500</b></div>
    </div>
    <div class="sakhiWorthAnswerGrid">${answers.map(value => {
      const selected = sakhiPractice.netWorthAnswer === value;
      const className = selected ? (value === 11500 ? ' correct' : ' selected') : '';
      return `<button class="sakhiWorthAnswer${className}" type="button" onclick="chooseSakhiNetWorth(${value})">MVR ${value.toLocaleString('en-US')}</button>`;
    }).join('')}</div>
    ${feedback}
    ${sakhiTourFooter(sakhiPractice.netWorthCorrect)}
  </section>`;
}

function sakhiTourBucketsHtml() {
  const buckets = [
    ['needs', '40%', 'Needs', 'Home, food, bills and transport'],
    ['debt', '30%', 'Debt', 'Clear expensive debt faster'],
    ['future', '20%', 'Future', 'Emergency fund, goals and investing'],
    ['wants', '10%', 'Wants', 'Enjoyment after the important jobs']
  ];
  const allSeen = sakhiPractice.buckets.length === buckets.length;
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LESSON 4 · GIVE MONEY A JOB</span>
    <h2>Tap all four colours.</h2>
    <p class="sakhiTourLead">The percentages are guides. Unused money can always go to debt or the future.</p>
    <p class="sakhiTourMarathi" lang="mr">४०% गरजा, ३०% कर्ज, २०% भविष्य, १०% इच्छा.</p>
    <div class="sakhiBucketGrid">${buckets.map(([key, pct, title, note]) => `<button class="sakhiBucket${sakhiPractice.buckets.includes(key) ? ' revealed' : ''}" type="button" aria-pressed="${sakhiPractice.buckets.includes(key)}" onclick="revealSakhiBucket('${key}')"><strong>${pct}</strong><b>${title}</b><small>${note}</small></button>`).join('')}</div>
    ${allSeen ? '<div class="sakhiTourFeedback correct"><b>Four jobs, one plan.</b> The app turns salary into these targets automatically.</div>' : ''}
    ${sakhiTourFooter(allSeen)}
  </section>`;
}

function sakhiTourRoutineHtml() {
  const items = [
    ['daily', '✍️', 'Daily', 'Record money when it moves'],
    ['weekly', '◉', 'Weekly', 'Check balances, rates and one next move'],
    ['monthly', '✓', 'Monthly', 'Use the plan and close the month together']
  ];
  const complete = sakhiPractice.routine.length === items.length;
  return `<section class="sakhiTourStep">
    <span class="sakhiTourEyebrow">LESSON 5 · KEEP IT EASY</span>
    <h2>Three tiny money habits.</h2>
    <p class="sakhiTourLead">Tap each one to make a routine that both of you can remember.</p>
    <p class="sakhiTourMarathi" lang="mr">रोज नोंद, आठवड्यातून तपासणी, महिन्यातून योजना.</p>
    <div class="sakhiRoutine">${items.map(([key, icon, title, note]) => {
      const done = sakhiPractice.routine.includes(key);
      return `<button class="sakhiRoutineItem${done ? ' done' : ''}" type="button" aria-pressed="${done}" onclick="completeSakhiRoutine('${key}')"><span>${icon}</span><span><b>${title}</b><small>${note}</small></span><i class="sakhiRoutineCheck">✓</i></button>`;
    }).join('')}</div>
    ${complete ? '<div class="sakhiTourFeedback correct"><b>Perfect.</b> Honest small updates beat complicated finance systems.</div>' : ''}
    ${sakhiTourFooter(complete, 'Finish practice')}
  </section>`;
}

function sakhiTourDoneHtml() {
  return `<section class="sakhiTourStep sakhiTourDone">
    <div class="sakhiTourDoneMark">✓</div>
    <span class="sakhiTourEyebrow">PRACTICE COMPLETE</span>
    <h2>Sakhi is ready.</h2>
    <p class="sakhiTourLead">You practised the full rhythm: record what moved, understand the big picture, and follow the plan together.</p>
    <p class="sakhiTourMarathi" lang="mr">छान! आता Our DHAN वापरणे सोपे होईल. सरावातील कोणतीही माहिती जतन झालेली नाही.</p>
    <div class="sakhiTourDoneActions"><button class="primary" type="button" onclick="openRealSpendFromTour()">Try a real spend</button><button class="secondary" type="button" onclick="closeSakhiTour()">Done for now</button></div>
  </section>`;
}

function renderSakhiTour() {
  if (!sakhiPractice) sakhiPractice = freshSakhiPractice();
  const screens = [sakhiTourWelcomeHtml, sakhiTourActionHtml, sakhiTourRecordHtml, sakhiTourWorthHtml, sakhiTourBucketsHtml, sakhiTourRoutineHtml, sakhiTourDoneHtml];
  const progress = Math.min(100, Math.max(0, sakhiTourStep * 20));
  $('sakhiTourCounter').textContent = sakhiTourStep === 0 ? 'Sakhi practice' : sakhiTourStep === 6 ? 'Practice complete' : `Lesson ${sakhiTourStep} of 5`;
  $('sakhiTourProgressBar').style.width = `${progress}%`;
  $('sakhiTourProgressBar').parentElement.setAttribute('aria-valuenow', String(progress));
  $('sakhiTourContent').innerHTML = screens[sakhiTourStep]();
  $('sakhiTourContent').scrollTop = 0;
  requestAnimationFrame(() => $('sakhiTourContent').querySelector('button')?.focus({ preventScroll: true }));
}

function sakhiTourNext() {
  if (sakhiTourStep === 1 && !sakhiPractice.actionCorrect) return;
  if (sakhiTourStep === 2 && sakhiPractice.recordStage < 5) return;
  if (sakhiTourStep === 3 && !sakhiPractice.netWorthCorrect) return;
  if (sakhiTourStep === 4 && sakhiPractice.buckets.length < 4) return;
  if (sakhiTourStep === 5 && sakhiPractice.routine.length < 3) return;
  if (sakhiTourStep === 5) { finishSakhiTour(); return; }
  sakhiTourStep = Math.min(6, sakhiTourStep + 1);
  haptic();
  renderSakhiTour();
}

function sakhiTourBack() {
  sakhiTourStep = Math.max(0, sakhiTourStep - 1);
  haptic();
  renderSakhiTour();
}

function chooseSakhiTourAction(value) {
  sakhiPractice.action = value;
  sakhiPractice.actionCorrect = value === 'spend';
  if (sakhiPractice.actionCorrect) haptic();
  renderSakhiTour();
}

function advanceSakhiPractice() {
  sakhiPractice.recordStage = Math.min(5, sakhiPractice.recordStage + 1);
  haptic();
  renderSakhiTour();
}

function chooseSakhiNetWorth(value) {
  sakhiPractice.netWorthAnswer = value;
  sakhiPractice.netWorthCorrect = value === 11500;
  if (sakhiPractice.netWorthCorrect) haptic();
  renderSakhiTour();
}

function revealSakhiBucket(key) {
  if (!sakhiPractice.buckets.includes(key)) sakhiPractice.buckets.push(key);
  haptic();
  renderSakhiTour();
}

function completeSakhiRoutine(key) {
  if (!sakhiPractice.routine.includes(key)) sakhiPractice.routine.push(key);
  haptic();
  renderSakhiTour();
}

function finishSakhiTour() {
  try { localStorage.setItem(sakhiTourStorageKey(), JSON.stringify({ completedAt: new Date().toISOString() })); }
  catch (_error) { /* The tour still works if private storage is unavailable. */ }
  sakhiTourStep = 6;
  updateSakhiTourLauncher();
  renderSakhiTour();
  if (!sakhiTourCelebrated) { sakhiTourCelebrated = true; celebrate(); haptic(); }
}

function openRealSpendFromTour() {
  closeSakhiTour();
  openQuickExpense();
}

function numberPrecision(input) {
  const step = input.getAttribute('step');
  if (!step || step === 'any') return 0;
  const match = String(step).match(/\.(\d+)/);
  return Math.min(8, match ? match[1].length : 0);
}

function formatWheelNumber(input, value) {
  if (!Number.isFinite(value)) return '—';
  const precision = numberPrecision(input);
  return new Intl.NumberFormat('en-US', { minimumFractionDigits: precision, maximumFractionDigits: precision }).format(value);
}

function nudgeInlineNumber(input, direction, units = 1) {
  if (input.disabled) return;
  const step = input.step && input.step !== 'any' ? Number(input.step) : 1;
  const min = input.hasAttribute('min') ? Number(input.min) : -Infinity;
  const max = input.hasAttribute('max') ? Number(input.max) : Infinity;
  let value = input.value === '' ? (Number.isFinite(min) ? min : 0) : Number(input.value);
  value += direction * step * units;
  value = Math.max(min, Math.min(max, value));
  input.value = numberPrecision(input) ? value.toFixed(numberPrecision(input)) : String(Math.round(value));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  updateInlineNumber(input);
  haptic();
}

function bindSingleStepWheel(element, onStep) {
  let gestureLocked = false;
  let gestureTimer;
  element.addEventListener('wheel', event => {
    const delta = event.deltaY;
    if (!delta || Math.abs(delta) < Math.abs(event.deltaX)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!gestureLocked) {
      gestureLocked = true;
      onStep(delta > 0 ? 1 : -1, event);
    }
    clearTimeout(gestureTimer);
    gestureTimer = setTimeout(() => { gestureLocked = false; }, 160);
  }, { passive: false });
}

function pulseInlineNumberWheel(shell) {
  shell.classList.remove('wheelStepping');
  void shell.offsetWidth;
  shell.classList.add('wheelStepping');
  clearTimeout(shell._wheelPulseTimer);
  shell._wheelPulseTimer = setTimeout(() => shell.classList.remove('wheelStepping'), 190);
}

function updateInlineNumber(input) {
  const shell = input.closest('.inlineNumberWheel');
  if (!shell) return;
  const step = input.step && input.step !== 'any' ? Number(input.step) : 1;
  const min = input.hasAttribute('min') ? Number(input.min) : -Infinity;
  const max = input.hasAttribute('max') ? Number(input.max) : Infinity;
  const value = input.value === '' ? (Number.isFinite(min) ? min : 0) : Number(input.value);
  const before = value - step;
  const after = value + step;
  shell.querySelector('.numberBefore').textContent = before < min ? '—' : formatWheelNumber(input, before);
  shell.querySelector('.numberAfter').textContent = after > max ? '—' : formatWheelNumber(input, after);
}

function enhanceNumberInput(input) {
  if (input.dataset.inlineWheelReady) return;
  input.dataset.inlineWheelReady = 'true';
  input.classList.add('inlineNumberInput');
  input.inputMode = numberPrecision(input) ? 'decimal' : 'numeric';
  const shell = document.createElement('div');
  shell.className = 'inlineNumberWheel';
  input.parentNode.insertBefore(shell, input);
  shell.innerHTML = '<div class="numberNudge numberAfter" role="button" tabindex="0" aria-label="Increase"></div>';
  shell.appendChild(input);
  shell.insertAdjacentHTML('beforeend', '<div class="numberNudge numberBefore" role="button" tabindex="0" aria-label="Decrease"></div><small>Swipe or scroll once for one step. Tap the centre number to type.</small>');
  const stepNumber = direction => {
    nudgeInlineNumber(input, direction);
    pulseInlineNumberWheel(shell);
  };
  let suppressNumberClick = false;
  shell.querySelector('.numberAfter').onclick = () => { if (!suppressNumberClick) stepNumber(1); };
  shell.querySelector('.numberBefore').onclick = () => { if (!suppressNumberClick) stepNumber(-1); };
  shell.querySelectorAll('.numberNudge').forEach(control => control.onkeydown = event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    control.click();
  });
  let startY = null;
  shell.addEventListener('pointerdown', event => { if (event.target === input) return; startY = event.clientY; });
  shell.addEventListener('pointerup', event => {
    if (startY == null || event.target === input) { startY = null; return; }
    const distance = startY - event.clientY;
    if (Math.abs(distance) > 18) {
      suppressNumberClick = true;
      stepNumber(distance > 0 ? 1 : -1);
      setTimeout(() => { suppressNumberClick = false; }, 220);
    }
    startY = null;
  });
  shell.addEventListener('pointercancel', () => { startY = null; });
  bindSingleStepWheel(shell, direction => stepNumber(direction > 0 ? -1 : 1));
  input.addEventListener('input', () => updateInlineNumber(input));
  updateInlineNumber(input);
}

function updateInlineOptionMagnification(rail, pointerY = null) {
  const items = rail.querySelectorAll('.inlineOptionItem');
  if (!items.length) return;
  const step = inlineOptionStep(rail);
  const railRect = rail.getBoundingClientRect();
  const focusY = rail.scrollTop + (pointerY == null ? rail.clientHeight / 2 : Math.max(0, Math.min(rail.clientHeight, pointerY - railRect.top)));
  items.forEach(item => {
    const centre = item.offsetTop + item.offsetHeight / 2;
    const distance = Math.abs(centre - focusY) / step;
    const influence = Math.max(0, 1 - distance / 1.75) ** 2;
    item.style.setProperty('--wheel-scale', (1 + influence * .18).toFixed(3));
    item.style.zIndex = String(1 + Math.round(influence * 10));
    item.classList.toggle('magnified', influence > .08);
  });
}

function scheduleInlineOptionMagnification(rail, pointerY = null) {
  rail._wheelPointerY = pointerY;
  if (rail._wheelMagnifyFrame) return;
  rail._wheelMagnifyFrame = requestAnimationFrame(() => {
    rail._wheelMagnifyFrame = null;
    updateInlineOptionMagnification(rail, rail._wheelPointerY);
  });
}

function syncInlineOptionWheel(select, scroll = true) {
  const rail = select.parentElement?.querySelector(':scope > .inlineOptionRail');
  if (!rail) return;
  rail.classList.toggle('disabled', select.disabled);
  const index = Math.max(0, select.selectedIndex);
  rail.querySelectorAll('.inlineOptionItem').forEach((item, itemIndex) => {
    item.classList.toggle('active', itemIndex === index);
    item.classList.toggle('nearActive', Math.abs(itemIndex - index) === 1);
    item.setAttribute('aria-selected', itemIndex === index ? 'true' : 'false');
  });
  if (scroll) requestAnimationFrame(() => rail.scrollTo({ top: index * inlineOptionStep(rail), behavior: 'smooth' }));
  scheduleInlineOptionMagnification(rail);
}

function inlineOptionStep(rail) {
  return rail?.querySelector('.inlineOptionItem')?.offsetHeight || 48;
}

function buildInlineOptionWheel(select) {
  select.parentElement?.querySelector(':scope > .inlineOptionRail')?.remove();
  const rail = document.createElement('div');
  rail.className = 'inlineOptionRail';
  rail.tabIndex = 0;
  rail.setAttribute('role', 'listbox');
  rail.setAttribute('aria-label', select.getAttribute('aria-label') || 'Choose an option');
  rail.innerHTML = [...select.options].map((option, index) => `<button type="button" class="inlineOptionItem${index === select.selectedIndex ? ' active' : ''}" data-option-index="${index}" role="option" aria-selected="${index === select.selectedIndex}">${esc(option.textContent)}</button>`).join('');
  select.insertAdjacentElement('afterend', rail);
  const choose = (index, userInitiated = true) => {
    if (select.disabled) return;
    const bounded = Math.max(0, Math.min(select.options.length - 1, index));
    if (select.selectedIndex !== bounded) {
      select.selectedIndex = bounded;
      if (userInitiated) {
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
        haptic();
      }
    }
    syncInlineOptionWheel(select, false);
    queueMicrotask(() => syncAllInlineControls());
  };
  const centreSelected = (behavior = 'smooth') => rail.scrollTo({ top: Math.max(0, select.selectedIndex) * inlineOptionStep(rail), behavior });
  rail.onclick = event => {
    if (rail._suppressOptionClick) return;
    const item = event.target.closest('.inlineOptionItem');
    if (!item) return;
    const index = Number(item.dataset.optionIndex);
    choose(index);
    centreSelected();
  };
  let settleTimer;
  rail.addEventListener('scroll', () => {
    scheduleInlineOptionMagnification(rail, rail._wheelPointerY);
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => choose(Math.round(rail.scrollTop / inlineOptionStep(rail))), 90);
  }, { passive: true });
  bindSingleStepWheel(rail, (direction, event) => {
    if (select.disabled) return;
    rail._wheelPointerY = event.clientY || null;
    choose(select.selectedIndex + direction);
    centreSelected();
    scheduleInlineOptionMagnification(rail, rail._wheelPointerY);
  });
  let dragStartY = null;
  let dragPointerId = null;
  let dragMoved = false;
  let dragTapIndex = null;
  rail.addEventListener('pointerdown', event => {
    if (select.disabled || (event.pointerType === 'mouse' && event.button !== 0)) return;
    dragStartY = event.clientY;
    dragPointerId = event.pointerId;
    dragMoved = false;
    dragTapIndex = Number(event.target.closest('.inlineOptionItem')?.dataset.optionIndex);
    if (!Number.isInteger(dragTapIndex)) dragTapIndex = null;
    rail._wheelPointerY = event.clientY;
    rail.setPointerCapture?.(event.pointerId);
    scheduleInlineOptionMagnification(rail, event.clientY);
  });
  rail.addEventListener('pointermove', event => {
    rail._wheelPointerY = event.clientY;
    scheduleInlineOptionMagnification(rail, event.clientY);
    if (dragStartY == null || event.pointerId !== dragPointerId) return;
    const dragY = Math.max(-42, Math.min(42, event.clientY - dragStartY));
    if (Math.abs(dragY) > 4) {
      dragMoved = true;
      rail.classList.add('dragging');
      rail.style.setProperty('--wheel-drag-y', `${dragY}px`);
    }
  });
  const finishDrag = (event, cancelled = false) => {
    if (dragStartY == null || event.pointerId !== dragPointerId) return;
    const distance = dragStartY - event.clientY;
    if (!cancelled && dragMoved && Math.abs(distance) > 18) {
      rail._suppressOptionClick = true;
      choose(select.selectedIndex + (distance > 0 ? 1 : -1));
      centreSelected();
      setTimeout(() => { rail._suppressOptionClick = false; }, 220);
    } else if (!cancelled && !dragMoved && dragTapIndex != null) {
      rail._suppressOptionClick = true;
      choose(dragTapIndex);
      centreSelected();
      setTimeout(() => { rail._suppressOptionClick = false; }, 220);
    }
    rail.releasePointerCapture?.(event.pointerId);
    dragStartY = null;
    dragPointerId = null;
    dragMoved = false;
    dragTapIndex = null;
    rail.classList.remove('dragging');
    rail.style.setProperty('--wheel-drag-y', '0px');
    setTimeout(() => rail.style.removeProperty('--wheel-drag-y'), 180);
    scheduleInlineOptionMagnification(rail, event.pointerType === 'mouse' ? event.clientY : null);
  };
  rail.addEventListener('pointerup', event => finishDrag(event));
  rail.addEventListener('pointercancel', event => finishDrag(event, true));
  rail.addEventListener('pointerleave', () => {
    if (dragStartY != null) return;
    rail._wheelPointerY = null;
    scheduleInlineOptionMagnification(rail);
  });
  rail.onkeydown = event => {
    if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    choose(select.selectedIndex + (event.key === 'ArrowDown' ? 1 : -1));
    centreSelected();
  };
  requestAnimationFrame(() => {
    rail.scrollTop = Math.max(0, select.selectedIndex) * inlineOptionStep(rail);
    syncInlineOptionWheel(select, false);
    updateInlineOptionMagnification(rail);
  });
}

function enhanceSelect(select) {
  if (select.dataset.inlineWheelReady) return;
  select.dataset.inlineWheelReady = 'true';
  select.classList.add('inlineSelectSource');
  buildInlineOptionWheel(select);
  select.addEventListener('change', () => syncInlineOptionWheel(select));
  new MutationObserver(() => buildInlineOptionWheel(select)).observe(select, { childList: true, subtree: true });
  setTimeout(() => syncInlineOptionWheel(select), 0);
}

function prepareInlineControls(root = document) {
  const numbers = [...(root.matches?.('input[type="number"]') ? [root] : []), ...(root.querySelectorAll?.('input[type="number"]') || [])];
  const selects = [...(root.matches?.('select') ? [root] : []), ...(root.querySelectorAll?.('select') || [])];
  numbers.forEach(enhanceNumberInput);
  selects.forEach(enhanceSelect);
}

function syncAllInlineControls(root = document) {
  root.querySelectorAll?.('input[type="number"]').forEach(updateInlineNumber);
  root.querySelectorAll?.('select').forEach(select => syncInlineOptionWheel(select, !!select.closest('.flowStep.active')));
}

function flowStepIsAvailable(step) {
  return [...step.children].some(child => !child.matches('.flowStepHead, .flowActions') && !child.classList.contains('hidden'));
}

function showFormStep(form, requestedIndex) {
  const available = [...form.querySelectorAll(':scope > .flowStep')].filter(flowStepIsAvailable);
  if (!available.length) return;
  const index = Math.max(0, Math.min(available.length - 1, requestedIndex));
  form.dataset.flowIndex = String(index);
  form.querySelectorAll(':scope > .flowStep').forEach(step => step.classList.toggle('active', step === available[index]));
  available.forEach((step, stepIndex) => {
    const head = step.querySelector(':scope > .flowStepHead');
    const title = step.dataset.flowTitle || step.querySelector('label')?.childNodes[0]?.textContent?.trim() || 'Next detail';
    if (head) head.innerHTML = `<span>Step ${stepIndex + 1} of ${available.length}</span><b>${esc(title)}</b><i style="--flow-progress:${(stepIndex + 1) / available.length * 100}%"></i>`;
  });
  requestAnimationFrame(() => {
    syncAllInlineControls(available[index]);
    available[index].querySelector('input:not([type="hidden"]), textarea, .inlineOptionRail')?.focus({ preventScroll: true });
  });
}

function validateFlowStep(step) {
  const controls = [...step.querySelectorAll('input, select, textarea')].filter(control => !control.disabled && !control.closest('.hidden'));
  for (const control of controls) {
    if (control.checkValidity()) continue;
    control.reportValidity();
    return false;
  }
  return true;
}

function setupFormFlow(form) {
  if (form.dataset.flowReady) return;
  form.dataset.flowReady = 'true';
  let steps = [...form.querySelectorAll(':scope > .flowStep')];
  const submit = [...form.children].find(child => child.matches?.('button[type="submit"]'));
  if (!steps.length) {
    const children = [...form.children].filter(child => child !== submit);
    let pendingNotes = [];
    children.forEach(child => {
      if (child.matches('.friendlyNote, .warningNote') && !child.querySelector('input,select,textarea')) { pendingNotes.push(child); return; }
      const step = document.createElement('section');
      step.className = 'flowStep';
      pendingNotes.forEach(note => step.appendChild(note));
      pendingNotes = [];
      step.appendChild(child);
      form.appendChild(step);
      steps.push(step);
    });
    if (pendingNotes.length && steps.length) pendingNotes.forEach(note => steps[0].prepend(note));
    if (submit && steps.length) steps.at(-1).appendChild(submit);
  }
  if (steps.length < 2) { steps[0]?.classList.add('active'); return; }
  steps.forEach((step, index) => {
    step.insertAdjacentHTML('afterbegin', '<div class="flowStepHead"></div>');
    const actions = document.createElement('div');
    actions.className = 'flowActions';
    if (index > 0) actions.innerHTML += '<button type="button" class="flowBack">Back</button>';
    if (index < steps.length - 1) actions.innerHTML += '<button type="button" class="primary flowNext">Continue</button>';
    step.appendChild(actions);
    actions.querySelector('.flowBack')?.addEventListener('click', () => showFormStep(form, Number(form.dataset.flowIndex || 0) - 1));
    actions.querySelector('.flowNext')?.addEventListener('click', () => {
      if (validateFlowStep(step)) showFormStep(form, Number(form.dataset.flowIndex || 0) + 1);
    });
  });
  form.addEventListener('submit', event => {
    const available = [...form.querySelectorAll(':scope > .flowStep')].filter(flowStepIsAvailable);
    const index = Number(form.dataset.flowIndex || 0);
    if (index >= available.length - 1) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (validateFlowStep(available[index])) showFormStep(form, index + 1);
  }, true);
  showFormStep(form, 0);
}

async function runOperation(operation) {
  if (operation.action === 'delete') {
    return db.from(operation.table).delete().eq('id', operation.id).eq('household_id', householdId);
  }
  if (operation.action === 'budget') {
    return db.from('budgets').upsert(operation.rows, { onConflict: 'household_id,category' });
  }
  if (operation.action === 'snapshot') {
    return db.from('net_worth_snapshots').upsert(operation.row, { onConflict: 'household_id,snapshot_date' });
  }
  if (operation.action === 'settings') {
    return db.from('household_settings').upsert(operation.row, { onConflict: 'household_id' });
  }
  if (operation.action === 'checkup') {
    return db.from('monthly_checkups').upsert(operation.row, { onConflict: 'household_id,month' });
  }
  if (operation.action === 'moneyDate') {
    return db.from('weekly_money_dates').upsert(operation.row, { onConflict: 'household_id,week_start' });
  }
  if (operation.action === 'bulkUpsert') {
    return db.from(operation.table).upsert(operation.rows, operation.onConflict ? { onConflict: operation.onConflict } : undefined);
  }
  return db.from(operation.table).upsert(operation.row);
}

async function flushPending() {
  if (!db || !householdId || !navigator.onLine) return false;
  let items = pending();
  if (!items.length) { updateSyncStatus(); return true; }
  updateSyncStatus('Syncing saved changes…');
  while (items.length) {
    const operation = items[0];
    try {
      const { error } = await runOperation(operation);
      if (error) throw error;
      items.shift();
      savePending(items);
    } catch (error) {
      if (error?.code === '23505' && operation.row?.recurring_item_id) {
        items.shift();
        savePending(items);
        toast('This recurring item was already confirmed this month.');
        continue;
      }
      updateSyncStatus(`${items.length} change${items.length === 1 ? '' : 's'} waiting · ${error?.message || 'offline'}`);
      return false;
    }
  }
  updateSyncStatus();
  return true;
}

async function saveOperation(operation, options = {}) {
  enqueue(operation);
  cache();
  render();
  if (options.close !== false) closeModal();
  if (options.message) toast(options.message);
  if (options.celebrate) celebrate();
  haptic();
  if (await flushPending()) await loadRemote();
}

async function saveOperations(operations, options = {}) {
  operations.forEach(enqueue);
  cache();
  render();
  if (options.close !== false) closeModal();
  if (options.message) toast(options.message);
  if (options.celebrate) celebrate();
  haptic();
  if (await flushPending()) await loadRemote();
}

window.addEventListener('online', async () => {
  if (await flushPending()) await loadRemote();
  if (state.settings.emailStatements) await flushStatementEmailQueue(true);
  await refreshPushReminderStatus();
});

function showPage(name) {
  currentPage = name;
  document.querySelectorAll('.page').forEach(page => page.classList.add('hidden'));
  $(`page-${name}`)?.classList.remove('hidden');
  document.querySelectorAll('.bottomNav button').forEach(button => button.classList.toggle('active', button.dataset.page === name));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
  if (name === 'money') refreshPrices(false);
}

async function boot() {
  const config = window.SUPABASE_CONFIG || {};
  if (!config.url || !config.anonKey) {
    $('authMessage').textContent = 'Supabase configuration is missing.';
    return;
  }
  db = window.supabase.createClient(config.url, config.anonKey, {
    global: {
      fetch: (input, init = {}) => {
        const headers = new Headers(init.headers || {});
        headers.set('x-our-dhan-generation', String(dataGeneration));
        return fetch(input, Object.assign({}, init, { headers }));
      }
    }
  });
  const { data: { session } } = await db.auth.getSession();
  if (session) await signedIn(session.user);
  else showAuth();
  db.auth.onAuthStateChange((_event, nextSession) => {
    setTimeout(() => {
      if (nextSession) signedIn(nextSession.user);
      else showAuth();
    }, 0);
  });
}

function showAuth() {
  if (realtimeChannel && db) db.removeChannel(realtimeChannel);
  currentUser = null;
  householdId = null;
  dataGeneration = 1;
  stateKey = '';
  pendingKey = '';
  statementEmailKey = '';
  pendingOperationsMemory = [];
  statementEmailQueueMemory = [];
  statementEmailProviderReady = null;
  statementEmailRecipientReady = false;
  statementEmailRecipient = '';
  statementEmailLastStatus = '';
  pushReminderState = { supported: null, enabled: false, busy: false, message: '' };
  state = clone(DEFAULT);
  $('authScreen').classList.remove('hidden');
  $('app').classList.add('hidden');
}

$('authForm').onsubmit = async event => {
  event.preventDefault();
  $('authMessage').textContent = 'Signing in…';
  const { error } = await db.auth.signInWithPassword({ email: $('authEmail').value, password: $('authPassword').value });
  $('authMessage').textContent = error ? error.message : '';
};

async function signedIn(user) {
  if (currentUser?.id === user.id && householdId) return;
  currentUser = user;
  $('authScreen').classList.add('hidden');
  $('app').classList.remove('hidden');
  updateSyncStatus('Finding your household…');
  const { data: member, error } = await db.from('household_members')
    .select('household_id,display_name,role').eq('user_id', user.id).limit(1).maybeSingle();
  if (error || !member) {
    updateSyncStatus('Household not found');
    toast('This login is not attached to a household.');
    return;
  }
  householdId = member.household_id;
  const { data: resetSettings, error: resetSettingsError } = await db.from('household_settings')
    .select('data_generation,data_start_date,data_reset_at').eq('household_id', householdId).maybeSingle();
  if (resetSettingsError) {
    updateSyncStatus('Could not verify the household reset');
    toast('Please reconnect before adding a record.');
    return;
  }
  dataGeneration = Math.max(1, Number(resetSettings?.data_generation || 1));
  await loadScopedState(dataGeneration);
  state.settings.dataGeneration = dataGeneration;
  state.settings.startDate = resetSettings?.data_start_date || '';
  state.settings.resetAt = resetSettings?.data_reset_at || '';
  state.member = { displayName: member.display_name || 'Friend', role: member.role || 'member' };
  cache();
  await flushPending();
  await loadRemote();
  if (state.settings.emailStatements) {
    await refreshStatementEmailStatus();
    await flushStatementEmailQueue(true);
  }
  subscribeRealtime();
  showPage(currentPage);
  refreshPushReminderStatus();
  await refreshPrices(false);
  await ensureTodaySnapshot();
  handleQuickAction();
}

async function fetchAllHouseholdRows(table, columns = '*') {
  const rows = [];
  const pageSize = 500;
  let cursor = '';
  while (true) {
    let query = db.from(table).select(columns).eq('household_id', householdId)
      .order('id', { ascending: true }).limit(pageSize);
    if (cursor) query = query.gt('id', cursor);
    const { data, error } = await query;
    if (error) return { data: null, error };
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) return { data: rows, error: null };
    cursor = batch.at(-1)?.id || '';
    if (!cursor) return { data: rows, error: null };
  }
}

async function loadRemote() {
  if (!db || !householdId) return;
  const results = await Promise.all([
    fetchAllHouseholdRows('transactions'),
    db.from('budgets').select('*').eq('household_id', householdId),
    db.from('goals').select('*').eq('household_id', householdId),
    db.from('debts').select('*').eq('household_id', householdId),
    db.from('assets').select('*').eq('household_id', householdId),
    db.from('accounts').select('*').eq('household_id', householdId),
    db.from('recurring_items').select('*').eq('household_id', householdId),
    fetchAllHouseholdRows('goal_contributions'),
    fetchAllHouseholdRows('net_worth_snapshots'),
    fetchAllHouseholdRows('monthly_checkups'),
    db.from('sinking_funds').select('*').eq('household_id', householdId).order('due_date'),
    fetchAllHouseholdRows('weekly_money_dates'),
    db.from('household_settings').select('*').eq('household_id', householdId).maybeSingle(),
    db.from('household_members').select('display_name').eq('household_id', householdId)
  ]);
  if (results.some(result => result.error)) {
    updateSyncStatus('Could not refresh · saved data kept');
    return;
  }
  if (pending().length) { updateSyncStatus(); return; }
  const [transactions, budgets, goals, debts, assets, accounts, recurring, contributions, snapshots, checkups, sinkingFunds, weeklyReviews, settings, members] = results.map(r => r.data);
  state.people = members.map(member => member.display_name).filter(Boolean);
  state.transactions = transactions.map(row => ({
    id: row.id, type: row.type, amount: +row.amount, currency: cleanCurrency(row.currency), category: row.category,
    paidBy: row.paid_by, accountId: row.account_id || '', account: row.account || '', toAccountId: row.to_account_id || '',
    toAmount: row.to_amount == null ? null : +row.to_amount, debtId: row.debt_id || '',
    debtPrincipal: row.debt_principal == null ? null : +row.debt_principal,
    debtInterest: row.debt_interest == null ? 0 : +row.debt_interest,
    recurringItemId: row.recurring_item_id || '', recurringMonth: row.recurring_month || '',
    date: row.date, note: row.note || '', createdAt: row.created_at || '', updatedAt: row.updated_at || ''
  }));
  state.budgets = Object.fromEntries(budgets.map(row => [row.category, { amount: +row.amount, currency: cleanCurrency(row.currency) }]));
  state.goals = goals.map(row => ({ id: row.id, name: row.name, target: +row.target, saved: +row.saved, currency: cleanCurrency(row.currency), due: row.due_date || '', active: row.active !== false, createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.debts = debts.map(row => ({ id: row.id, name: row.name, original: +row.original_amount, remaining: +row.remaining_amount, currency: cleanCurrency(row.currency), due: row.due_date || '', apr: +(row.annual_interest_rate || 0), minimum: +(row.minimum_payment || 0), paymentDay: row.payment_day || null, active: row.active !== false, createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.assets = assets.map(row => ({
    id: row.id, name: row.name, type: row.asset_type, symbol: row.symbol || '', quantity: +row.quantity,
    currency: cleanCurrency(row.currency), manualValue: row.manual_value == null ? null : +row.manual_value,
    costBasis: row.cost_basis == null ? null : +row.cost_basis,
    costCurrency: cleanCurrency(row.cost_currency) || cleanCurrency(row.currency) || state.settings.base,
    acquiredDate: row.acquired_date || '', notes: row.notes || '', createdAt: row.created_at || '', updatedAt: row.updated_at || ''
  }));
  state.accounts = accounts.map(row => ({ id: row.id, name: row.name, type: row.account_type, currency: cleanCurrency(row.currency), openingBalance: +row.opening_balance, openingDate: row.opening_date, notes: row.notes || '', active: row.active !== false, createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.recurring = recurring.map(row => ({ id: row.id, name: row.name, kind: row.kind, amount: +row.amount, currency: cleanCurrency(row.currency), category: row.category, paidBy: row.paid_by, accountId: row.account_id || '', day: row.day_of_month, note: row.note || '', active: row.active !== false, createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.contributions = contributions.map(row => ({ id: row.id, goalId: row.goal_id, accountId: row.account_id || '', amount: +row.amount, currency: cleanCurrency(row.currency), date: row.date, note: row.note || '', createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.snapshots = snapshots.map(row => ({ id: row.id, date: row.snapshot_date, cashUSD: +row.cash_usd, assetsUSD: +row.assets_usd, debtUSD: +row.debt_usd, netWorthUSD: +row.net_worth_usd })).sort((a, b) => a.date.localeCompare(b.date));
  state.checkups = checkups.map(row => ({ id: row.id, month: row.month, accountCount: +row.account_count, adjustmentUSD: +row.adjustment_total_usd, note: row.note || '', focus: row.focus || '', closedAt: row.closed_at || '', balancesCheckedAt: row.balances_checked_at || '', completedBy: row.completed_by || '', completedAt: row.completed_at || '', updatedAt: row.updated_at || '' })).sort((a, b) => a.month.localeCompare(b.month));
  state.sinkingFunds = sinkingFunds.map(row => ({ id: row.id, name: row.name, target: +row.target_amount, saved: +row.saved_amount, currency: cleanCurrency(row.currency), due: row.due_date || '', lastReservedMonth: row.last_reserved_month || '', note: row.note || '', active: row.active !== false, createdAt: row.created_at || '', updatedAt: row.updated_at || '' }));
  state.weeklyReviews = weeklyReviews.map(row => ({ id: row.id, weekStart: row.week_start, reviewedBy: row.reviewed_by || '', win: row.win || '', nextAction: row.next_action || '', completedAt: row.completed_at || '', updatedAt: row.updated_at || '' })).sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  if (settings) {
    state.settings.dataGeneration = Math.max(1, Number(settings.data_generation || dataGeneration || 1));
    state.settings.startDate = settings.data_start_date || '';
    state.settings.resetAt = settings.data_reset_at || '';
    state.settings.base = cleanCurrency(settings.base_currency) || state.settings.base;
    state.settings.paydayDay = settings.payday_day || null;
    state.settings.funMode = settings.fun_mode !== false;
    state.settings.debtStrategy = ['avalanche', 'snowball'].includes(settings.debt_strategy) ? settings.debt_strategy : 'avalanche';
    state.settings.emailStatements = settings.email_statements_enabled === true;
    state.settings.statementRecipientUserId = settings.statement_recipient_user_id || '';
    state.settings.lastBackupAt = settings.last_portable_backup_at || '';
    state.settings.lastBackupHash = settings.last_portable_backup_sha256 || '';
    state.settings.rates = {
      USD: 1,
      AED: +(settings.usd_to_aed || state.settings.rates.AED),
      MVR: +(settings.usd_to_mvr || state.settings.rates.MVR),
      INR: +(settings.usd_to_inr || state.settings.rates.INR)
    };
  }
  cache();
  render();
  updateSyncStatus();
}

function scheduleRemoteReload() {
  if (pending().length) return;
  clearTimeout(realtimeTimer);
  realtimeTimer = setTimeout(() => loadRemote(), 350);
}

function subscribeRealtime() {
  if (realtimeChannel) db.removeChannel(realtimeChannel);
  realtimeChannel = db.channel(`household-v9-${householdId}`);
  for (const table of ['transactions', 'budgets', 'goals', 'debts', 'assets', 'accounts', 'recurring_items', 'goal_contributions', 'net_worth_snapshots', 'monthly_checkups', 'sinking_funds', 'weekly_money_dates']) {
    realtimeChannel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` }, scheduleRemoteReload);
  }
  realtimeChannel.on('postgres_changes', { event: '*', schema: 'public', table: 'household_settings', filter: `household_id=eq.${householdId}` }, payload => {
    const nextGeneration = Number(payload.new?.data_generation || dataGeneration);
    if (nextGeneration > dataGeneration) {
      location.reload();
      return;
    }
    scheduleRemoteReload();
  });
  realtimeChannel.subscribe(status => {
    if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') updateSyncStatus('Realtime reconnecting…');
  });
}

function handleQuickAction() {
  if (!pendingQuickAction) return;
  const action = pendingQuickAction;
  pendingQuickAction = '';
  history.replaceState({}, '', `${location.pathname}${location.hash || ''}`);
  if (action === 'expense') openQuickExpense();
  else if (action === 'income') openQuickIncome({ category: 'Salary' });
  else if (action === 'transfer') openTransfer();
}

function accountDeltaNative(account, transaction) {
  if (transaction.type === 'transfer') {
    if (transaction.accountId === account.id) return -Number(transaction.amount || 0);
    if (transaction.toAccountId === account.id) return Number(transaction.toAmount || 0);
    return 0;
  }
  if (transaction.accountId !== account.id) return 0;
  return (transaction.type === 'income' ? 1 : -1) * Number(transaction.amount || 0);
}

function accountBalanceNative(account) {
  return Number(account.openingBalance || 0) + state.transactions
    .filter(transaction => transaction.date >= (account.openingDate || '0000-00-00'))
    .reduce((sum, transaction) => sum + accountDeltaNative(account, transaction), 0);
}

function accountActivityNative(account) {
  const activity = {
    opening: Number(account.openingBalance || 0), income: 0, spending: 0,
    transferIn: 0, transferOut: 0, adjustments: 0, count: 0
  };
  state.transactions
    .filter(transaction => transaction.date >= (account.openingDate || '0000-00-00') &&
      (transaction.accountId === account.id || transaction.toAccountId === account.id))
    .forEach(transaction => {
      activity.count += 1;
      if (transaction.type === 'transfer') {
        if (transaction.accountId === account.id) activity.transferOut += Number(transaction.amount || 0);
        else if (transaction.toAccountId === account.id) activity.transferIn += Number(transaction.toAmount || 0);
        return;
      }
      if (transaction.accountId !== account.id) return;
      const amount = Number(transaction.amount || 0);
      if (transaction.category === 'Balance adjustment') {
        activity.adjustments += transaction.type === 'income' ? amount : -amount;
      } else if (transaction.type === 'income') activity.income += amount;
      else if (transaction.type === 'expense') activity.spending += amount;
    });
  activity.transferNet = activity.transferIn - activity.transferOut;
  activity.balance = activity.opening + activity.income - activity.spending + activity.transferNet + activity.adjustments;
  return activity;
}

function accountBalanceUSD(account) { return usd(accountBalanceNative(account), account.currency); }
function accountTypeLabel(type) { return type === 'bank' ? 'Bank account' : type === 'cash' ? 'Cash' : 'Mobile wallet'; }

function assetUSD(asset) {
  if (asset.type === 'cash') return usd(asset.quantity, asset.currency);
  if (asset.type === 'manual') return usd(asset.manualValue || 0, asset.currency);
  const price = state.prices[asset.symbol]?.usd;
  if (!price) return 0;
  if (asset.type === 'metal') return (Number(asset.quantity) / 31.1034768) * price;
  if (asset.type === 'crypto') return Number(asset.quantity) * price;
  return 0;
}

function assetPerformance(asset) {
  const marketAsset = ['metal', 'crypto'].includes(asset.type);
  const currentKnown = !marketAsset || !!state.prices[asset.symbol]?.usd;
  const currentUSD = currentKnown ? assetUSD(asset) : null;
  const costKnown = asset.costBasis != null && Number.isFinite(Number(asset.costBasis));
  const costCurrency = CURRENCIES.includes(asset.costCurrency) ? asset.costCurrency : (asset.currency || state.settings.base);
  const costUSD = costKnown ? usd(asset.costBasis, costCurrency) : null;
  const changeUSD = currentKnown && costKnown ? currentUSD - costUSD : null;
  const percent = changeUSD == null || !(costUSD > .005) ? null : changeUSD / costUSD * 100;
  return { currentKnown, currentUSD, costKnown, costCurrency, costUSD, changeUSD, percent };
}

function signedMoney(value, currency) {
  const amount = Number(value || 0);
  const sign = amount > .005 ? '+' : amount < -.005 ? '−' : '';
  return `${sign}${money(Math.abs(amount), currency)}`;
}

function assetUnitComparison(asset) {
  if (!['metal', 'crypto'].includes(asset.type) || !(Number(asset.quantity) > 0)) return '';
  const performance = assetPerformance(asset);
  if (!performance.costKnown || !performance.currentKnown) return '';
  const boughtUnit = Number(asset.costBasis) / Number(asset.quantity);
  const currentUnitUSD = asset.type === 'metal'
    ? Number(state.prices[asset.symbol]?.usd || 0) / 31.1034768
    : Number(state.prices[asset.symbol]?.usd || 0);
  const currentUnit = fromUSD(currentUnitUSD, performance.costCurrency);
  const unit = asset.type === 'metal' ? 'g' : asset.symbol;
  return `Bought at ${money(boughtUnit, performance.costCurrency)} per ${esc(unit)} · now ${money(currentUnit, performance.costCurrency)} per ${esc(unit)}`;
}

function moneyCheckAccountsHtml() {
  const accounts = activeAccounts();
  if (!accounts.length) return '<div class="moneyCheckEmpty"><b>No accounts added yet</b><span>Add each bank, cash account or wallet with its real opening balance.</span><button class="secondary compact" onclick="openAccountForm()">＋ Add account</button></div>';
  const unassigned = state.transactions.filter(transaction => !transaction.accountId && transaction.type !== 'transfer').length;
  return `<div class="moneyCheckList">${accounts.map(account => {
    const activity = accountActivityNative(account);
    const transferText = activity.transferIn || activity.transferOut
      ? `In ${money(activity.transferIn, account.currency)} · out ${money(activity.transferOut, account.currency)}`
      : 'No transfers';
    return `<article class="moneyCheckItem accountCheckItem">
      <div class="moneyCheckItemHead"><div><span>${esc(accountTypeLabel(account.type))}</span><h3>${esc(account.name)}</h3></div><div><small>Calculated balance</small><b>${money(activity.balance, account.currency)}</b></div></div>
      <div class="accountEquation" aria-label="How this account balance was calculated">
        <div><span>Opening</span><b>${money(activity.opening, account.currency)}</b></div>
        <div class="positive"><span>Money in</span><b>+${money(activity.income, account.currency)}</b></div>
        <div class="negative"><span>Spending</span><b>−${money(activity.spending, account.currency)}</b></div>
        <div><span>Transfers</span><b>${signedMoney(activity.transferNet, account.currency)}</b><small>${transferText}</small></div>
        <div class="${activity.adjustments < -.005 ? 'negative' : activity.adjustments > .005 ? 'positive' : ''}"><span>Corrections</span><b>${signedMoney(activity.adjustments, account.currency)}</b></div>
      </div>
      <div class="moneyCheckActions"><span>${activity.count} linked record${activity.count === 1 ? '' : 's'} since ${esc(formatDate(account.openingDate))}</span><div><button class="linkBtn" onclick="openAccountStatement('${account.id}')">View statement</button><button class="linkBtn" onclick="reconcileAccount('${account.id}')">Correct balance</button></div></div>
    </article>`;
  }).join('')}${unassigned ? `<div class="moneyCheckWarning">${unassigned} older record${unassigned === 1 ? '' : 's'} ${unassigned === 1 ? 'is' : 'are'} not linked to an account. ${unassigned === 1 ? 'It' : 'They'} still affect Money available, but cannot appear in an account check.</div>` : ''}</div>`;
}

function moneyCheckAssetsHtml() {
  if (!state.assets.length) return '<div class="moneyCheckEmpty"><b>No other assets added yet</b><span>Add gold, investments, crypto or property. Enter what you paid so Our DHAN can show whether it is growing or falling.</span><button class="secondary compact" onclick="openAssetForm()">＋ Add asset</button></div>';
  return `<div class="moneyCheckList">${state.assets.map(asset => {
    const performance = assetPerformance(asset);
    const displayCurrency = performance.costCurrency;
    const currentValue = performance.currentKnown ? money(fromUSD(performance.currentUSD, displayCurrency), displayCurrency) : 'Rate needed';
    const costValue = performance.costKnown ? money(asset.costBasis, displayCurrency) : 'Not added';
    const changeValue = performance.changeUSD == null ? '—' : signedMoney(fromUSD(performance.changeUSD, displayCurrency), displayCurrency);
    const changeClass = performance.changeUSD > .005 ? 'good' : performance.changeUSD < -.005 ? 'bad' : 'neutral';
    const status = !performance.costKnown ? 'Add purchase cost' : !performance.currentKnown ? 'Waiting for live rate' : performance.changeUSD > .005 ? 'Appreciating' : performance.changeUSD < -.005 ? 'Depreciating' : 'No change';
    const percent = performance.percent == null ? '' : ` · ${performance.percent > 0 ? '+' : ''}${performance.percent.toFixed(1)}%`;
    const unitLine = assetUnitComparison(asset);
    return `<article class="moneyCheckItem assetCheckItem">
      <div class="moneyCheckItemHead"><div><span>${esc(asset.type === 'manual' ? 'Other asset' : asset.type === 'metal' ? 'Precious metal' : asset.type === 'crypto' ? 'Crypto' : 'Legacy cash')}</span><h3>${esc(asset.name)}</h3></div><i class="assetTrend ${changeClass}">${esc(status)}</i></div>
      <div class="assetPerformanceGrid">
        <div><span>Bought for</span><b>${costValue}</b>${asset.acquiredDate ? `<small>${esc(formatDate(asset.acquiredDate))}</small>` : ''}</div>
        <div><span>Current value</span><b>${currentValue}</b></div>
        <div class="${changeClass}"><span>Gain / loss</span><b>${changeValue}${esc(percent)}</b></div>
      </div>
      ${unitLine ? `<p class="assetUnitLine">${unitLine}</p>` : ''}
      <div class="moneyCheckActions"><span>${esc(marketLabel(asset))}</span><div><button class="linkBtn" onclick="openAssetForm('${asset.id}')">${performance.costKnown ? 'Edit asset' : 'Add purchase cost'}</button></div></div>
    </article>`;
  }).join('')}</div>`;
}

function renderMoneyCheck() {
  const content = $('moneyCheckContent');
  if (!content) return;
  const accountsButton = $('moneyCheckAccountsButton');
  const assetsButton = $('moneyCheckAssetsButton');
  accountsButton?.classList.toggle('active', moneyCheckMode === 'accounts');
  assetsButton?.classList.toggle('active', moneyCheckMode === 'assets');
  accountsButton?.setAttribute('aria-selected', String(moneyCheckMode === 'accounts'));
  assetsButton?.setAttribute('aria-selected', String(moneyCheckMode === 'assets'));
  content.innerHTML = moneyCheckMode === 'assets' ? moneyCheckAssetsHtml() : moneyCheckAccountsHtml();
}

function setMoneyCheckMode(mode) {
  if (!['accounts', 'assets'].includes(mode)) return;
  moneyCheckMode = mode;
  renderMoneyCheck();
}

function marketLabel(asset) {
  if (asset.type === 'metal') return `${Number(asset.quantity).toLocaleString()} g · ${asset.symbol}`;
  if (asset.type === 'crypto') return `${Number(asset.quantity).toLocaleString(undefined, { maximumFractionDigits: 8 })} ${asset.symbol}`;
  if (asset.type === 'cash') return money(asset.quantity, asset.currency);
  return money(asset.manualValue || 0, asset.currency);
}

function monthTransactions() {
  const currentMonth = monthKey();
  return state.transactions.filter(transaction =>
    transaction.date.startsWith(currentMonth) &&
    transaction.type !== 'transfer' &&
    transaction.category !== 'Balance adjustment'
  );
}

function monthMoneySummary(month = monthKey()) {
  const transactions = state.transactions.filter(transaction =>
    transaction.date?.startsWith(month) &&
    ['income', 'expense'].includes(transaction.type) &&
    transaction.category !== 'Balance adjustment'
  );
  const incomeUSD = transactions.filter(transaction => transaction.type === 'income')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spentUSD = transactions.filter(transaction => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  return { month, transactions, incomeUSD, spentUSD, balanceUSD: incomeUSD - spentUSD };
}

function previousMonthSummary() {
  return monthMoneySummary(monthKey(addMonths(monthStart(), -1)));
}

function previousMonthAllocation() {
  const summary = previousMonthSummary();
  const surplusUSD = Math.max(0, summary.balanceUSD);
  const hasDebt = activeDebts().some(debt => debt.remaining > .005);
  return {
    ...summary,
    label: formatDate(`${summary.month}-01`, { month: 'long', year: 'numeric' }),
    hasDebt,
    debtUSD: hasDebt ? surplusUSD * .6 : 0,
    futureUSD: hasDebt ? surplusUSD * .4 : surplusUSD
  };
}

function moneyMetrics() {
  const monthTx = monthTransactions();
  const incomeUSD = monthTx.filter(t => t.type === 'income').reduce((sum, t) => sum + usd(t.amount, t.currency), 0);
  const spentUSD = monthTx.filter(t => t.type === 'expense').reduce((sum, t) => sum + usd(t.amount, t.currency), 0);
  const accountTotalUSD = activeAccounts().reduce((sum, account) => sum + accountBalanceUSD(account), 0);
  const unassignedCashUSD = state.transactions
    .filter(t => !t.accountId && t.type !== 'transfer')
    .reduce((sum, t) => sum + (t.type === 'income' ? 1 : -1) * usd(t.amount, t.currency), 0);
  const cashUSD = accountTotalUSD + unassignedCashUSD;
  const assetsUSD = state.assets.reduce((sum, asset) => sum + assetUSD(asset), 0);
  const debtUSD = state.debts.reduce((sum, debt) => sum + usd(debt.remaining, debt.currency), 0);
  const goalSavedUSD = activeGoals().reduce((sum, goal) => sum + usd(goal.saved, goal.currency), 0);
  const goalTargetUSD = activeGoals().reduce((sum, goal) => sum + usd(goal.target, goal.currency), 0);
  const sinkingSavedUSD = state.sinkingFunds.filter(fund => fund.active !== false).reduce((sum, fund) => sum + usd(fund.saved, fund.currency), 0);
  const sinkingTargetUSD = state.sinkingFunds.filter(fund => fund.active !== false).reduce((sum, fund) => sum + usd(fund.target, fund.currency), 0);
  const budgetUSD = Object.values(state.budgets).reduce((sum, budget) => sum + usd(budget.amount, budget.currency), 0);
  return {
    monthTx, incomeUSD, spentUSD, accountTotalUSD, unassignedCashUSD, cashUSD, assetsUSD, debtUSD,
    goalSavedUSD, goalTargetUSD, sinkingSavedUSD, sinkingTargetUSD, budgetUSD, surplusUSD: incomeUSD - spentUSD,
    spendableUSD: cashUSD - goalSavedUSD - sinkingSavedUSD, netWorthUSD: cashUSD + assetsUSD - debtUSD
  };
}

function allocationBuckets(metrics = moneyMetrics()) {
  const expenseFor = categories => metrics.monthTx
    .filter(t => t.type === 'expense' && categories.includes(t.category))
    .reduce((sum, t) => sum + usd(t.amount, t.currency), 0);
  const futureContributionsUSD = state.contributions
    .filter(c => c.date.startsWith(monthKey()))
    .reduce((sum, c) => sum + usd(c.amount, c.currency), 0);
  const sinkingContributionsUSD = state.sinkingFunds
    .filter(fund => fund.lastReservedMonth === monthStart())
    .reduce((sum, fund) => sum + Math.min(sinkingMonthlyNeedUSD(fund), usd(fund.saved, fund.currency)), 0);
  return [
    { key: 'essential', label: 'Essentials', pct: 40, target: metrics.incomeUSD * .4, actual: expenseFor(ESSENTIAL_CATEGORIES) },
    { key: 'debt', label: 'Debt freedom', pct: 30, target: metrics.incomeUSD * .3, actual: expenseFor(['Debt']) },
    { key: 'future', label: 'Future', pct: 20, target: metrics.incomeUSD * .2, actual: expenseFor(['Savings']) + futureContributionsUSD + sinkingContributionsUSD },
    { key: 'wants', label: 'Fun & wants', pct: 10, target: metrics.incomeUSD * .1, actual: expenseFor(WANT_CATEGORIES) }
  ];
}

function nextPaydayInfo() {
  const day = Number(state.settings.paydayDay);
  if (!(day >= 1 && day <= 31)) return null;
  const now = new Date(`${today()}T12:00:00`);
  const makePayday = (year, month) => {
    const last = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(day, last), 12);
  };
  let date = makePayday(now.getFullYear(), now.getMonth());
  if (date < now) date = makePayday(now.getFullYear(), now.getMonth() + 1);
  const days = Math.max(1, Math.round((date - now) / 86400000) + 1);
  return { date: localDate(date), days };
}

function dateObject(value) { return new Date(`${value}T12:00:00`); }
function addDays(value, days) {
  const date = dateObject(value);
  date.setDate(date.getDate() + days);
  return localDate(date);
}
function weekStart(value = today()) {
  const date = dateObject(value);
  const day = date.getDay();
  date.setDate(date.getDate() - (day === 0 ? 6 : day - 1));
  return localDate(date);
}
function addMonths(value, months) {
  const date = dateObject(value.length === 7 ? `${value}-01` : value);
  date.setMonth(date.getMonth() + months);
  return localDate(date);
}
function monthsUntil(value) {
  if (!value || value <= today()) return 1;
  const now = dateObject(monthStart());
  const due = dateObject(`${monthKey(value)}-01`);
  return Math.max(1, (due.getFullYear() - now.getFullYear()) * 12 + due.getMonth() - now.getMonth() + 1);
}
function sinkingMonthlyNeedUSD(fund) {
  return usd(Math.max(0, fund.target - fund.saved), fund.currency) / monthsUntil(fund.due);
}
function dateDistance(start, end) { return Math.max(0, Math.round((dateObject(end) - dateObject(start)) / 86400000)); }
function monthDatesBetween(start, end) {
  const values = [];
  const cursor = dateObject(`${monthKey(start)}-01`);
  const last = dateObject(`${monthKey(end)}-01`);
  while (cursor <= last) {
    values.push(localDate(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return values;
}
function monthlyDate(month, day) {
  const base = dateObject(month);
  const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  return `${monthKey(month)}-${String(Math.min(Number(day) || 1, lastDay)).padStart(2, '0')}`;
}
function recurringConfirmed(itemId, occurrenceDate) {
  return state.transactions.some(transaction =>
    transaction.recurringItemId === itemId && transaction.recurringMonth === monthStart(occurrenceDate)
  );
}
function recurringOccurrences(start, end, predicate = () => true) {
  const occurrences = [];
  for (const month of monthDatesBetween(start, end)) {
    state.recurring.filter(item => item.active !== false && predicate(item)).forEach(item => {
      const date = monthlyDate(month, item.day);
      if (date >= start && date <= end && !recurringConfirmed(item.id, date)) occurrences.push({ item, date });
    });
  }
  return occurrences;
}
function debtPaidInMonthUSD(debt, month) {
  return state.transactions.filter(transaction => transaction.debtId === debt.id && transaction.date.startsWith(monthKey(month)))
    .reduce((sum, transaction) => sum + usd(Number(transaction.debtPrincipal || 0) + Number(transaction.debtInterest || 0), debt.currency), 0);
}
function upcomingObligations(start, end) {
  const expenseOccurrences = recurringOccurrences(start, end, item => item.kind === 'expense');
  const billsUSD = expenseOccurrences.filter(({ item }) => item.category !== 'Debt')
    .reduce((sum, { item }) => sum + usd(item.amount, item.currency), 0);
  let debtUSD = 0;
  for (const month of monthDatesBetween(start, end)) {
    const monthEnd = monthlyDate(month, 31);
    const rangeStart = monthKey(month) === monthKey(start) ? start : month;
    const rangeEnd = monthKey(month) === monthKey(end) ? end : monthEnd;
    const recurringDebtUSD = expenseOccurrences
      .filter(({ item, date }) => item.category === 'Debt' && date >= rangeStart && date <= rangeEnd)
      .reduce((sum, { item }) => sum + usd(item.amount, item.currency), 0);
    const minimumDebtUSD = activeDebts().reduce((sum, debt) => {
      if (!(debt.minimum > 0)) return sum;
      const dueDate = debt.paymentDay ? monthlyDate(month, debt.paymentDay) : rangeEnd;
      if (dueDate < rangeStart || dueDate > rangeEnd) return sum;
      return sum + Math.max(0, usd(debt.minimum, debt.currency) - debtPaidInMonthUSD(debt, month));
    }, 0);
    debtUSD += Math.max(recurringDebtUSD, minimumDebtUSD);
  }
  return { billsUSD, debtUSD, totalUSD: billsUSD + debtUSD, occurrences: expenseOccurrences };
}

function safeSpendPlan(metrics = moneyMetrics(), buckets = allocationBuckets(metrics)) {
  const payday = nextPaydayInfo();
  if (!(metrics.incomeUSD > 0) || !payday) return { ready: false, dailyUSD: 0, weeklyUSD: 0, payday, protectedUSD: 0, bufferUSD: 0 };
  const wants = buckets.find(bucket => bucket.key === 'wants');
  const obligations = upcomingObligations(today(), payday.date);
  const sinkingUSD = activeSinkingFunds()
    .filter(fund => fund.lastReservedMonth !== monthStart())
    .reduce((sum, fund) => sum + sinkingMonthlyNeedUSD(fund), 0);
  const essentialsBudgetUSD = Object.entries(state.budgets)
    .filter(([category]) => ESSENTIAL_CATEGORIES.includes(category))
    .reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0);
  const daysThisMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const bufferUSD = essentialsBudgetUSD > 0 ? essentialsBudgetUSD / daysThisMonth * 3 : 0;
  const wantsRemainingUSD = Math.max(0, wants.target - wants.actual);
  const cashAfterProtectionUSD = Math.max(0, metrics.spendableUSD - obligations.totalUSD - sinkingUSD - bufferUSD);
  const remainingUSD = Math.min(wantsRemainingUSD, cashAfterProtectionUSD);
  const dailyUSD = remainingUSD / payday.days;
  return {
    ready: true, dailyUSD, weeklyUSD: dailyUSD * Math.min(7, payday.days), payday, remainingUSD,
    wantsRemainingUSD, protectedUSD: obligations.totalUSD + sinkingUSD, billsUSD: obligations.billsUSD,
    debtUSD: obligations.debtUSD, sinkingUSD, bufferUSD, spendableCashUSD: metrics.spendableUSD,
    shortfallUSD: Math.max(0, obligations.totalUSD + sinkingUSD + bufferUSD - metrics.spendableUSD)
  };
}

function openSafeBreakdown() {
  const metrics = moneyMetrics();
  const safe = safeSpendPlan(metrics, allocationBuckets(metrics));
  if (!safe.ready) {
    openModal('Safe-to-spend guide', `<div class="form"><div class="friendlyNote">Add this month’s salary and set the salary day first. The app then protects real cash, goals, upcoming bills, debt minimums and a three-day essentials buffer.</div><button class="primary" onclick="closeModal();openQuickIncome({category:'Salary'})">Add salary</button></div>`);
    return;
  }
  openModal('Safe-to-spend guide', `<div class="form">
    <div class="friendlyNote">This is the lower of your remaining 10% wants allowance and the cash that is genuinely free after protection.</div>
    <div class="statement">
      <div class="statementRow"><time>1</time><div><b>Spendable cash</b><div class="meta">Accounts minus money reserved for goals and sinking funds</div></div><div class="statementValue"><strong>${baseMoney(safe.spendableCashUSD)}</strong></div></div>
      <div class="statementRow"><time>2</time><div><b>Upcoming bills</b><div class="meta">Unconfirmed regular expenses before payday</div></div><div class="statementValue"><strong>− ${baseMoney(safe.billsUSD)}</strong></div></div>
      <div class="statementRow"><time>3</time><div><b>Debt minimums</b><div class="meta">Still due before payday</div></div><div class="statementValue"><strong>− ${baseMoney(safe.debtUSD)}</strong></div></div>
      <div class="statementRow"><time>4</time><div><b>Sinking funds</b><div class="meta">This month's set-asides not yet recorded</div></div><div class="statementValue"><strong>− ${baseMoney(safe.sinkingUSD)}</strong></div></div>
      <div class="statementRow"><time>5</time><div><b>Three-day buffer</b><div class="meta">Based on essential category limits</div></div><div class="statementValue"><strong>− ${baseMoney(safe.bufferUSD)}</strong></div></div>
      <div class="statementRow"><time>✓</time><div><b>Safe wants left</b><div class="meta">Never above the remaining 10% allowance</div></div><div class="statementValue"><strong>${baseMoney(safe.remainingUSD)}</strong></div></div>
    </div>
    ${safe.shortfallUSD > 0 ? `<div class="warningNote">Protected commitments exceed spendable cash by <b>${baseMoney(safe.shortfallUSD)}</b>. Pause non-essential spending and update any bill that has already been paid.</div>` : ''}
    <button class="primary" onclick="closeModal()">Got it</button>
  </div>`);
}

function setPriceRefreshUi(message, busy = false) {
  ['priceStatus', 'moneyRateStatus'].forEach(id => {
    const element = $(id);
    if (element) element.textContent = message;
  });
  const button = $('moneyRefreshRates');
  if (button) {
    button.disabled = busy;
    button.classList.toggle('isRefreshing', busy);
  }
  const label = $('moneyRefreshLabel');
  if (label) label.textContent = busy ? 'Refreshing…' : 'Refresh rates';
}

async function refreshPrices(force = false) {
  if (priceRefresh) return priceRefresh;
  priceRefresh = (async () => {
    const defaults = ['XAU', 'XAG', 'BTC', 'ETH'];
    const owned = state.assets.filter(a => ['metal', 'crypto'].includes(a.type)).map(a => a.symbol).filter(Boolean);
    const symbols = [...new Set([...defaults, ...owned])];
    setPriceRefreshUi('Refreshing free market rates…', true);
    await Promise.allSettled(symbols.map(async symbol => {
      const cached = state.prices[symbol];
      if (!force && cached && Date.now() - new Date(cached.updated).getTime() < 15 * 60 * 1000) return;
      try {
        const response = await fetch(`https://api.gold-api.com/price/${encodeURIComponent(symbol)}`, { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json();
        const price = Number(payload.price);
        if (Number.isFinite(price) && price > 0) {
          state.prices[symbol] = { usd: price, updated: payload.updatedAt || new Date().toISOString(), source: 'Gold API' };
        }
      } catch (_error) { /* Cached values remain available offline. */ }
    }));
    cache();
    render();
    const newest = Object.values(state.prices).map(p => new Date(p.updated).getTime()).filter(Number.isFinite).sort((a, b) => b - a)[0];
    const stale = newest && Date.now() - newest > 60 * 60 * 1000;
    setPriceRefreshUi(newest
      ? `${stale ? 'Last saved rates' : 'Live rates updated'} · ${new Date(newest).toLocaleString()}`
      : 'Live rates unavailable · using saved values');
  })();
  try { return await priceRefresh; }
  finally {
    priceRefresh = null;
    const button = $('moneyRefreshRates');
    if (button) {
      button.disabled = false;
      button.classList.remove('isRefreshing');
    }
    const label = $('moneyRefreshLabel');
    if (label) label.textContent = 'Refresh rates';
  }
}

async function ensureTodaySnapshot() {
  if (state.settings.startDate && today() < state.settings.startDate) return;
  if (!db || !householdId || pending().length) return;
  const missingMarketPrice = state.assets.some(a => ['metal', 'crypto'].includes(a.type) && !state.prices[a.symbol]?.usd);
  if (missingMarketPrice) return;
  const metrics = moneyMetrics();
  const existing = state.snapshots.find(snapshot => snapshot.date === today());
  if (existing && Math.abs(existing.netWorthUSD - metrics.netWorthUSD) < .005 &&
      Math.abs(existing.cashUSD - metrics.cashUSD) < .005 && Math.abs(existing.debtUSD - metrics.debtUSD) < .005) return;
  const row = {
    household_id: householdId, snapshot_date: today(), cash_usd: metrics.cashUSD,
    assets_usd: metrics.assetsUSD, debt_usd: metrics.debtUSD, net_worth_usd: metrics.netWorthUSD
  };
  const { error } = await runOperation({ action: 'snapshot', row });
  if (!error) {
    const local = { id: existing?.id || crypto.randomUUID(), date: today(), cashUSD: metrics.cashUSD, assetsUSD: metrics.assetsUSD, debtUSD: metrics.debtUSD, netWorthUSD: metrics.netWorthUSD };
    const index = state.snapshots.findIndex(snapshot => snapshot.date === today());
    if (index >= 0) state.snapshots[index] = local;
    else state.snapshots.push(local);
    cache();
    render();
  }
}

function txIcon(transaction) {
  if (transaction.type === 'transfer') return '⇄';
  if (transaction.debtId) return '🧾';
  return EXPENSE_CATEGORIES.find(([category]) => category === transaction.category)?.[1] || (transaction.type === 'income' ? '↑' : '•');
}

function transactionHtml(transaction, actions = false) {
  const source = accountName(transaction.accountId) || transaction.account;
  const destination = accountName(transaction.toAccountId);
  const accountLine = transaction.type === 'transfer'
    ? `${source || 'Account'} → ${destination || 'Account'}`
    : source ? source : 'Not linked to an account';
  const amount = transaction.type === 'transfer'
    ? `${money(transaction.amount, transaction.currency)} → ${money(transaction.toAmount, state.accounts.find(a => a.id === transaction.toAccountId)?.currency || transaction.currency)}`
    : `${transaction.type === 'income' ? '+' : '−'} ${money(transaction.amount, transaction.currency)}`;
  return `<div class="tx ${transaction.type}">
    <div class="txLeft"><div class="txIcon">${txIcon(transaction)}</div><div class="txMain">
      <div class="txName">${esc(transaction.category)}</div>
      <div class="meta">${esc(transaction.date)} · ${esc(accountLine)}${transaction.note ? ` · ${esc(transaction.note)}` : ''}</div>
      ${actions ? `<div class="cardActions"><button class="linkBtn" onclick="editTransaction('${transaction.id}')">Edit</button><button class="dangerLink" onclick="deleteTransaction('${transaction.id}')">Delete</button></div>` : ''}
    </div></div><div class="txAmount ${transaction.type}">${amount}</div>
  </div>`;
}

function todayMoneyHighlightHtml(metrics = moneyMetrics()) {
  const dayTransactions = state.transactions.filter(transaction =>
    transaction.date === today() &&
    transaction.type !== 'transfer' &&
    transaction.category !== 'Balance adjustment'
  );
  const incomeUSD = dayTransactions.filter(transaction => transaction.type === 'income')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spentUSD = dayTransactions.filter(transaction => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const netUSD = incomeUSD - spentUSD;
  const previous = previousMonthAllocation();
  const previousHasRecords = previous.transactions.length > 0;
  const previousPositive = previous.balanceUSD > .005;
  const previousNegative = previous.balanceUSD < -.005;
  const previousAmount = !previousHasRecords ? 'Not recorded yet'
    : previousNegative ? `− ${baseMoney(Math.abs(previous.balanceUSD))}`
      : `${previousPositive ? '+ ' : ''}${baseMoney(Math.abs(previous.balanceUSD))}`;
  const previousJob = !previousHasRecords ? `Tap to check ${previous.label}`
    : previousPositive ? previous.hasDebt ? '60% debt · 40% future' : '100% savings & investments'
      : previousNegative ? 'Protect Future · trim Wants first' : 'Aim to grow this next month';
  const budgetEntries = Object.entries(state.budgets);
  const budgets = budgetEntries.length ? budgetEntries.map(([category, budget]) => {
    const limitUSD = usd(budget.amount, budget.currency);
    const monthSpentUSD = metrics.monthTx
      .filter(transaction => transaction.type === 'expense' && transaction.category === category)
      .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
    const todaySpentUSD = dayTransactions
      .filter(transaction => transaction.type === 'expense' && transaction.category === category)
      .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
    const remainingUSD = limitUSD - monthSpentUSD;
    const used = limitUSD > .005 ? Math.min(100, Math.max(0, monthSpentUSD / limitUSD * 100)) : 0;
    return { category, limitUSD, monthSpentUSD, todaySpentUSD, remainingUSD, used };
  }) : [];
  return `<section class="todayMoneyCard">
    <div class="todayMoneyTop"><div><span>TODAY'S MONEY</span><h2>Income and spending</h2><p>Updates automatically when either of you records money.</p></div><button type="button" onclick="openStatementFor('today')">Statement</button></div>
    <div class="todayMoneyStats">
      <div class="income"><span>Came in</span><b>${baseMoney(incomeUSD)}</b></div>
      <div class="expense"><span>Went out</span><b>${baseMoney(spentUSD)}</b></div>
      <div class="${netUSD < 0 ? 'expense' : 'net'}"><span>Today's difference</span><b>${netUSD < 0 ? '− ' : '+ '}${baseMoney(Math.abs(netUSD))}</b></div>
    </div>
    <div class="todayBudgetTitle"><div><b>Category budget remaining</b><span>This month · after all recorded spending</span></div><small>${dayTransactions.length} record${dayTransactions.length === 1 ? '' : 's'} today</small></div>
    <div class="todayBudgetGrid">
      <button type="button" class="todayBudgetItem previousBalance${previousNegative ? ' short' : ''}" onclick="openStatementFor('previous')">
        <div><b>Balance from previous month</b><span>${esc(previous.label)}</span></div>
        <strong>${previousAmount}</strong>
        <small>${previousHasRecords ? `${baseMoney(previous.incomeUSD)} in · ${baseMoney(previous.spentUSD)} out · already counted in Money` : 'Add or review last month’s income and spending'}</small>
        <div class="previousBalanceJob"><b>${esc(previousJob)}</b><span aria-hidden="true">›</span></div>
      </button>
      ${budgets.map(item => {
      const over = item.remainingUSD < -.005;
      const limitMissing = item.limitUSD <= .005;
      return `<div class="todayBudgetItem${over ? ' over' : ''}">
        <div><b>${esc(item.category)}</b><span>${item.todaySpentUSD > .005 ? `${baseMoney(item.todaySpentUSD)} today` : 'No spend today'}</span></div>
        <strong>${limitMissing ? 'No budget' : over ? `${baseMoney(Math.abs(item.remainingUSD))} over` : `${baseMoney(item.remainingUSD)} left`}</strong>
        <div class="todayBudgetBar"><i style="width:${item.used}%"></i></div>
        <small>${limitMissing ? 'Set a limit in Plan' : `${baseMoney(item.monthSpentUSD)} of ${baseMoney(item.limitUSD)} used`}</small>
      </div>`;
    }).join('')}
    </div>
    ${budgets.length ? '' : '<div class="todayBudgetEmpty">Set category limits in Plan to see what remains here.</div>'}
  </section>`;
}

const MONEY_BREAKDOWN_COLORS = ['#8566a8', '#248267', '#3478b8', '#f1b94b', '#d9584b', '#6e6e73', '#62a5a0', '#b78354'];

function signedBaseMoney(value, showPlus = true) {
  const amount = Number(value || 0);
  if (Math.abs(amount) <= .005) return baseMoney(0);
  return `${amount < 0 ? '− ' : showPlus ? '+ ' : ''}${baseMoney(Math.abs(amount))}`;
}

function moneyBreakdownChartHtml(items, totalUSD, centerLabel = 'Total') {
  const ordered = [...items].sort((a, b) => Math.abs(b.valueUSD) - Math.abs(a.valueUSD));
  const colored = ordered.map((item, index) => ({ ...item, color: MONEY_BREAKDOWN_COLORS[index % MONEY_BREAKDOWN_COLORS.length] }));
  const positive = colored.filter(item => item.valueUSD > .005);
  const positiveTotal = positive.reduce((sum, item) => sum + item.valueUSD, 0);
  let cursor = 0;
  const stops = positive.map(item => {
    const start = cursor;
    cursor += item.valueUSD / positiveTotal * 100;
    return `${item.color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });
  const gradient = stops.length ? `conic-gradient(${stops.join(',')})` : 'conic-gradient(#e4e4e9 0 100%)';
  const visible = colored.slice(0, 8);
  return `<div class="moneyBreakdownVisual">
    <div class="moneyBreakdownDonut" style="--money-breakdown-gradient:${gradient}" role="img" aria-label="${esc(centerLabel)} ${esc(baseMoney(totalUSD))}"><div><span>${esc(centerLabel)}</span><b>${baseMoney(totalUSD)}</b></div></div>
    <div class="moneyBreakdownList">${visible.length ? visible.map(item => `<div><i style="background:${item.color}"></i><span><b>${esc(item.name)}</b><small>${esc(item.detail || '')}</small></span><strong class="${item.valueUSD < -.005 ? 'negative' : ''}">${item.valueUSD < -.005 ? '− ' : ''}${baseMoney(Math.abs(item.valueUSD))}</strong></div>`).join('') : '<div class="moneyBreakdownEmpty">Nothing has been added here yet.</div>'}${colored.length > visible.length ? `<small class="moneyBreakdownMore">Plus ${colored.length - visible.length} more item${colored.length - visible.length === 1 ? '' : 's'}.</small>` : ''}</div>
  </div>`;
}

function openMoneyBreakdown(kind) {
  const metrics = moneyMetrics();
  let title = 'Money breakdown';
  let description = '';
  let body = '';
  if (kind === 'accounts') {
    title = 'What Accounts includes';
    description = 'Every active bank account, cash account and mobile wallet, plus any older entries not linked to an account. Transfers only move money between accounts and never increase this total.';
    const items = activeAccounts().map(account => ({
      name: account.name,
      detail: `${accountTypeLabel(account.type)} · ${money(accountBalanceNative(account), account.currency)}`,
      valueUSD: accountBalanceUSD(account)
    }));
    if (Math.abs(metrics.unassignedCashUSD) > .005) items.push({ name: 'Older unlinked entries', detail: 'Income and spending not assigned to an account', valueUSD: metrics.unassignedCashUSD });
    body = moneyBreakdownChartHtml(items, metrics.cashUSD, 'Accounts');
  } else if (kind === 'assets') {
    title = 'What Other assets includes';
    description = 'Gold, crypto and other investments outside your accounts. Live-priced assets use the latest saved market rate; manual assets use the value you entered.';
    const items = state.assets.map(asset => {
      const waiting = ['metal', 'crypto'].includes(asset.type) && !state.prices[asset.symbol];
      const type = asset.type === 'metal' ? 'Metal' : asset.type === 'crypto' ? 'Crypto' : asset.type === 'cash' ? 'Legacy cash asset' : 'Manual asset';
      return { name: asset.name, detail: waiting ? `${type} · waiting for a live price` : `${type} · ${marketLabel(asset)}`, valueUSD: assetUSD(asset) };
    });
    body = moneyBreakdownChartHtml(items, metrics.assetsUSD, 'Assets');
  } else if (kind === 'debt') {
    title = 'What Debt includes';
    description = 'The outstanding amount on every active debt. This total is subtracted once from accounts and assets to calculate household net worth.';
    const items = activeDebts().filter(debt => debt.remaining > .005).map(debt => ({
      name: debt.name,
      detail: `${debt.apr ? `${debt.apr}% APR · ` : ''}${debt.minimum ? `${money(debt.minimum, debt.currency)} minimum` : 'No minimum recorded'}`,
      valueUSD: usd(debt.remaining, debt.currency)
    }));
    body = moneyBreakdownChartHtml(items, metrics.debtUSD, 'Owed');
  } else {
    title = 'How Spendable is calculated';
    description = 'This is money in accounts after amounts reserved for goals and sinking funds. Other assets are excluded because they may not be ready to spend.';
    body = `<div class="moneyEquation">
      <div><i>+</i><span><b>Money in accounts</b><small>Bank, cash, wallets and unlinked entries</small></span><strong>${baseMoney(metrics.cashUSD)}</strong></div>
      <div><i>−</i><span><b>Reserved for goals</b><small>Already held inside your accounts</small></span><strong>${baseMoney(metrics.goalSavedUSD)}</strong></div>
      <div><i>−</i><span><b>Reserved sinking funds</b><small>Planned costs protected from spending</small></span><strong>${baseMoney(metrics.sinkingSavedUSD)}</strong></div>
      <div class="total"><i>=</i><span><b>Spendable after goals</b><small>${metrics.spendableUSD < -.005 ? 'Reservations are above recorded cash' : 'Available before upcoming bills'}</small></span><strong>${signedBaseMoney(metrics.spendableUSD, false)}</strong></div>
    </div>`;
  }
  openModal(title, `<div class="moneyBreakdown"><p class="moneyBreakdownIntro">${esc(description)}</p>${body}<button type="button" class="primary wide" onclick="closeModal()">Done</button></div>`);
}

function openWealthPoint(index) {
  const points = [...state.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const position = Math.max(0, Math.min(points.length - 1, Number(index) || 0));
  const point = points[position];
  if (!point) return;
  const previous = points[position - 1] || null;
  const insideWindow = date => date <= point.date && (previous ? date > previous.date : date === point.date);
  const windowTransactions = state.transactions.filter(transaction => insideWindow(transaction.date));
  const moneyTransactions = windowTransactions.filter(transaction => ['income', 'expense'].includes(transaction.type) && transaction.category !== 'Balance adjustment');
  const incomeUSD = moneyTransactions.filter(transaction => transaction.type === 'income').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spentUSD = moneyTransactions.filter(transaction => transaction.type === 'expense').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const debtPaidUSD = moneyTransactions.filter(transaction => transaction.debtPrincipal).reduce((sum, transaction) => sum + usd(transaction.debtPrincipal, state.debts.find(debt => debt.id === transaction.debtId)?.currency || transaction.currency), 0);
  const correctionTransactions = windowTransactions.filter(transaction => transaction.category === 'Balance adjustment');
  const correctionUSD = correctionTransactions.reduce((sum, transaction) => sum + (transaction.type === 'income' ? 1 : -1) * usd(transaction.amount, transaction.currency), 0);
  const goalUSD = state.contributions.filter(contribution => insideWindow(contribution.date)).reduce((sum, contribution) => sum + usd(contribution.amount, contribution.currency), 0);
  const netChangeUSD = previous ? point.netWorthUSD - previous.netWorthUSD : 0;
  const cashChangeUSD = previous ? point.cashUSD - previous.cashUSD : 0;
  const assetChangeUSD = previous ? point.assetsUSD - previous.assetsUSD : 0;
  const debtChangeUSD = previous ? point.debtUSD - previous.debtUSD : 0;
  const movement = !previous ? 'This is your first saved baseline.'
    : netChangeUSD > .005 ? `Net worth grew by ${baseMoney(netChangeUSD)} since the previous point.`
      : netChangeUSD < -.005 ? `Net worth fell by ${baseMoney(Math.abs(netChangeUSD))} since the previous point.`
        : 'Net worth was unchanged from the previous point.';
  const activity = [];
  if (incomeUSD > .005) activity.push(['Income recorded', `${moneyTransactions.filter(transaction => transaction.type === 'income').length} entr${moneyTransactions.filter(transaction => transaction.type === 'income').length === 1 ? 'y' : 'ies'}`, `+ ${baseMoney(incomeUSD)}`, 'income']);
  if (spentUSD > .005) activity.push(['Spending recorded', `${moneyTransactions.filter(transaction => transaction.type === 'expense').length} entr${moneyTransactions.filter(transaction => transaction.type === 'expense').length === 1 ? 'y' : 'ies'}`, `− ${baseMoney(spentUSD)}`, 'expense']);
  if (debtPaidUSD > .005) activity.push(['Debt principal paid', 'Included in spending above', `− ${baseMoney(debtPaidUSD)} owed`, 'good']);
  if (goalUSD > .005) activity.push(['Reserved for goals', 'Money already held in accounts', `+ ${baseMoney(goalUSD)}`, 'goal']);
  if (correctionTransactions.length) activity.push(['Account balance corrected', `${correctionTransactions.length} manual reconciliation${correctionTransactions.length === 1 ? '' : 's'}`, signedBaseMoney(correctionUSD), correctionUSD >= 0 ? 'income' : 'expense']);
  const moneyRecordCount = moneyTransactions.length + correctionTransactions.length;
  const interval = previous ? `${formatDate(previous.date, { day: 'numeric', month: 'short' })} → ${formatDate(point.date, { day: 'numeric', month: 'short' })}` : formatDate(point.date, { day: 'numeric', month: 'long', year: 'numeric' });
  openModal(`Wealth point · ${formatDate(point.date, { day: 'numeric', month: 'short' })}`, `<div class="wealthPointSummary">
    <div class="wealthPointHero${previous && netChangeUSD < -.005 ? ' down' : ''}"><span>${esc(interval)}</span><small>Household net worth</small><b>${baseMoney(point.netWorthUSD)}</b><p>${esc(movement)}</p></div>
    <div class="wealthPointStats">
      <div><span>Accounts</span><b>${baseMoney(point.cashUSD)}</b><small>${previous ? `${signedBaseMoney(cashChangeUSD)} change` : 'Starting balance'}</small></div>
      <div><span>Other assets</span><b>${baseMoney(point.assetsUSD)}</b><small>${previous ? `${signedBaseMoney(assetChangeUSD)} change` : 'Starting value'}</small></div>
      <div><span>Debt owed</span><b>${baseMoney(point.debtUSD)}</b><small class="${debtChangeUSD < -.005 ? 'good' : debtChangeUSD > .005 ? 'bad' : ''}">${previous ? `${signedBaseMoney(debtChangeUSD)} change` : 'Starting balance'}</small></div>
    </div>
    <div class="wealthPointActivity"><div class="wealthPointActivityHead"><b>What happened</b><span>${moneyRecordCount} money record${moneyRecordCount === 1 ? '' : 's'}</span></div>${activity.length ? activity.map(([label, detail, amount, kind]) => `<div class="wealthPointActivityRow ${kind}"><span><b>${esc(label)}</b><small>${esc(detail)}</small></span><strong>${amount}</strong></div>`).join('') : `<div class="wealthPointEmpty">${previous ? 'No income, spending, goal saving or balance correction was recorded between these points. Any movement came from assets, debt edits or refreshed market values.' : 'No activity was recorded on this date; this point simply saved your starting position.'}</div>`}</div>
    <div class="sourceNote">A snapshot explains the totals saved on that date. It does not invent missing transactions.</div>
    <button type="button" class="primary wide" onclick="closeModal()">Done</button>
  </div>`);
}

function actualChartHtml(metrics) {
  const pointsData = [...state.snapshots].sort((a, b) => a.date.localeCompare(b.date));
  if (!pointsData.length) return '<div class="emptyChart"><b>Your honest starting point begins today</b><span>The app will save one net-worth point per day automatically.</span></div>';
  const values = pointsData.map(point => point.netWorthUSD);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const range = Math.max(1, high - low);
  const count = Math.max(1, pointsData.length - 1);
  const coords = pointsData.map((point, index) => ({ x: 42 + index * (556 / count), y: 164 - ((point.netWorthUSD - low) / range) * 118 }));
  if (coords.length === 1) coords[0].x = 320;
  const points = coords.map(point => `${point.x},${point.y}`).join(' ');
  const areaPoints = coords.length === 1 ? `42,164 320,${coords[0].y} 598,164` : `42,164 ${points} 598,164`;
  const zeroY = 164 - ((0 - low) / range) * 118;
  return `<div class="chartLabels"><div><span>First point · ${formatDate(pointsData[0].date, { day: 'numeric', month: 'short' })}</span><b>${baseMoney(pointsData[0].netWorthUSD)}</b></div><div><span>Today</span><b>${baseMoney(metrics.netWorthUSD)}</b></div></div>
    <svg class="wealthSvg" viewBox="0 0 640 195" role="img" aria-label="Actual household net worth history">
      <defs><linearGradient id="wealthFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#31846c" stop-opacity=".28"/><stop offset="1" stop-color="#31846c" stop-opacity=".02"/></linearGradient></defs>
      <line x1="42" y1="${zeroY}" x2="598" y2="${zeroY}" class="chartZero"/>
      <polygon points="${areaPoints}" class="chartArea"/>
      ${coords.length > 1 ? `<polyline points="${points}" class="chartLine"/>` : ''}
      ${coords.map((point, index) => `<g class="wealthPointButton" role="button" tabindex="0" aria-label="${esc(formatDate(pointsData[index].date))}, net worth ${esc(baseMoney(pointsData[index].netWorthUSD))}" onclick="openWealthPoint(${index})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openWealthPoint(${index})}"><title>${esc(formatDate(pointsData[index].date))} · ${esc(baseMoney(pointsData[index].netWorthUSD))}</title><circle cx="${point.x}" cy="${point.y}" r="16" class="chartPointHit"/><circle cx="${point.x}" cy="${point.y}" r="5" class="chartPoint"/></g>`).join('')}
      <text x="42" y="188">${esc(pointsData[0].date.slice(5))}</text><text x="598" y="188" text-anchor="end">${esc(pointsData.at(-1).date.slice(5))}</text>
    </svg><div class="chartFoot">Tap any point for its saved balances, change and recorded activity. Actual values use accounts, assets, market prices and debt.</div>`;
}

function projectionModel(metrics = moneyMetrics()) {
  const recurringIncomeUSD = state.recurring.filter(item => item.active !== false && item.kind === 'income')
    .reduce((sum, item) => sum + usd(item.amount, item.currency), 0);
  const monthlyIncomeUSD = recurringIncomeUSD || metrics.incomeUSD;
  const recurringLivingUSD = state.recurring.filter(item => item.active !== false && item.kind === 'expense' && !['Debt', 'Savings'].includes(item.category))
    .reduce((sum, item) => sum + usd(item.amount, item.currency), 0);
  const monthlyInterestUSD = activeDebts().reduce((sum, debt) => sum + usd(debt.remaining, debt.currency) * Number(debt.apr || 0) / 1200, 0);
  const scenarios = [
    { key: 'cautious', label: 'Cautious', color: '#e96d5b', livingShare: .60 },
    { key: 'current', label: 'Current plan', color: '#557fa3', livingShare: .50 },
    { key: 'improved', label: 'Improved', color: '#31846c', livingShare: .45 }
  ].map(scenario => {
    const livingUSD = Math.max(recurringLivingUSD, monthlyIncomeUSD * scenario.livingShare);
    const monthlyGrowthUSD = monthlyIncomeUSD - livingUSD - monthlyInterestUSD;
    return { ...scenario, livingUSD, monthlyGrowthUSD, values: Array.from({ length: 13 }, (_, index) => metrics.netWorthUSD + monthlyGrowthUSD * index) };
  });
  return { monthlyIncomeUSD, recurringLivingUSD, monthlyInterestUSD, scenarios };
}

function openProjectionPoint(index) {
  const metrics = moneyMetrics();
  const model = projectionModel(metrics);
  if (!(model.monthlyIncomeUSD > 0)) return;
  const month = Math.max(0, Math.min(12, Number(index) || 0));
  const current = model.scenarios.find(scenario => scenario.key === 'current');
  const valueUSD = current.values[month];
  const changeUSD = valueUSD - metrics.netWorthUSD;
  const date = addMonths(monthStart(), month);
  openModal(month ? `Plan point · month ${month}` : 'Plan starting point', `<div class="wealthPointSummary projectionPointSummary">
    <div class="wealthPointHero"><span>${month ? esc(formatDate(date, { month: 'long', year: 'numeric' })) : 'TODAY'}</span><small>Estimated net worth</small><b>${baseMoney(valueUSD)}</b><p>${month ? `${signedBaseMoney(changeUSD)} from today if the Current plan assumptions hold.` : 'This is the real net worth used as the projection starting point.'}</p></div>
    <div class="projectionAssumptions">
      <div><span>Monthly income</span><b>${baseMoney(model.monthlyIncomeUSD)}</b></div>
      <div><span>Living estimate</span><b>− ${baseMoney(current.livingUSD)}</b></div>
      <div><span>Debt interest</span><b>− ${baseMoney(model.monthlyInterestUSD)}</b></div>
      <div class="total"><span>Estimated monthly growth</span><b>${signedBaseMoney(current.monthlyGrowthUSD)}</b></div>
    </div>
    <div class="friendlyNote">This point has not happened yet. It keeps market prices unchanged and assumes the same monthly income, living costs and debt interest.</div>
    <button type="button" class="primary wide" onclick="closeModal()">Done</button>
  </div>`);
}

function projectionChartHtml(metrics) {
  const model = projectionModel(metrics);
  if (!(model.monthlyIncomeUSD > 0)) return '<div class="emptyChart"><b>Add salary to see a one-year direction</b><span>The projection will use your regular income, bills, debt interest and current 40–30–20–10 plan.</span></div>';
  const { scenarios } = model;
  const allValues = scenarios.flatMap(scenario => scenario.values);
  const low = Math.min(0, ...allValues);
  const high = Math.max(0, ...allValues);
  const range = Math.max(1, high - low);
  const zeroY = 164 - ((0 - low) / range) * 118;
  const current = scenarios.find(scenario => scenario.key === 'current');
  const plotted = scenarios.map(scenario => {
    const coords = scenario.values.map((value, index) => ({ x: 42 + index * (556 / 12), y: 164 - ((value - low) / range) * 118 }));
    return { ...scenario, coords };
  });
  const lines = plotted.map(scenario => `<polyline points="${scenario.coords.map(point => `${point.x},${point.y}`).join(' ')}" fill="none" stroke="${scenario.color}" stroke-width="${scenario.key === 'current' ? 5 : 3}" stroke-linecap="round" stroke-linejoin="round" opacity="${scenario.key === 'current' ? 1 : .82}"/>`).join('');
  const currentPlot = plotted.find(scenario => scenario.key === 'current');
  return `<div class="chartLabels"><div><span>Now</span><b>${baseMoney(metrics.netWorthUSD)}</b></div><div><span>Current plan · 12 months</span><b>${baseMoney(current.values.at(-1))}</b></div></div>
    <svg class="wealthSvg" viewBox="0 0 640 195" role="img" aria-label="Projected household net worth for twelve months">
      <line x1="42" y1="${zeroY}" x2="598" y2="${zeroY}" class="chartZero"/>
      ${lines}
      ${currentPlot.coords.map((point, index) => `<g class="wealthPointButton projection" role="button" tabindex="0" aria-label="Current plan month ${index}, ${esc(baseMoney(current.values[index]))}" onclick="openProjectionPoint(${index})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openProjectionPoint(${index})}"><title>Month ${index} · ${esc(baseMoney(current.values[index]))}</title><circle cx="${point.x}" cy="${point.y}" r="13" class="chartPointHit"/><circle cx="${point.x}" cy="${point.y}" r="4" class="chartPoint"/></g>`).join('')}
      <text x="42" y="188">NOW</text><text x="598" y="188" text-anchor="end">12 MONTHS</text>
    </svg><div class="forecastLegend">${scenarios.map(scenario => `<span><i style="background:${scenario.color}"></i>${scenario.label}</span>`).join('')}</div><div class="chartFoot">Tap a Current plan point to see its assumptions. Market prices stay unchanged, so this is guidance—not a promise.</div>`;
}

function setWealthChart(mode) {
  wealthChartMode = mode;
  render();
}

function cashflowForecast(days = cashflowDays) {
  const start = today();
  const end = addDays(start, days);
  const events = recurringOccurrences(start, end).map(({ item, date }) => ({
    date, label: item.name, accountId: item.accountId,
    deltaUSD: (item.kind === 'income' ? 1 : -1) * usd(item.amount, item.currency),
    deltaNative: (item.kind === 'income' ? 1 : -1) * Number(item.amount), currency: item.currency,
    category: item.category
  }));
  for (const month of monthDatesBetween(start, end)) {
    const hasRecurringDebt = events.some(event => event.category === 'Debt' && event.date.startsWith(monthKey(month)));
    if (hasRecurringDebt) continue;
    activeDebts().filter(debt => debt.remaining > .005 && debt.minimum > 0).forEach(debt => {
      const date = debt.paymentDay ? monthlyDate(month, debt.paymentDay) : monthlyDate(month, 31);
      if (date < start || date > end) return;
      const remainingUSD = Math.max(0, usd(debt.minimum, debt.currency) - debtPaidInMonthUSD(debt, month));
      if (remainingUSD > .005) events.push({ date, label: `${debt.name} minimum`, accountId: '', deltaUSD: -remainingUSD, deltaNative: null, currency: debt.currency, category: 'Debt' });
    });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  let balanceUSD = moneyMetrics().cashUSD;
  let eventIndex = 0;
  const points = [{ date: start, balanceUSD }];
  for (let offset = 1; offset <= days; offset += 1) {
    const date = addDays(start, offset);
    while (eventIndex < events.length && events[eventIndex].date <= date) {
      balanceUSD += events[eventIndex].deltaUSD;
      eventIndex += 1;
    }
    points.push({ date, balanceUSD });
  }
  const accountEnd = activeAccounts().map(account => {
    const delta = events.filter(event => event.accountId === account.id && event.currency === account.currency)
      .reduce((sum, event) => sum + Number(event.deltaNative || 0), 0);
    return { id: account.id, name: account.name, currency: account.currency, balance: accountBalanceNative(account) + delta };
  });
  const lowest = points.reduce((result, point) => point.balanceUSD < result.balanceUSD ? point : result, points[0]);
  return { start, end, days, events, points, accountEnd, startUSD: points[0]?.balanceUSD || 0, endUSD: points.at(-1)?.balanceUSD || 0, lowest };
}

function cashflowChartHtml(forecast) {
  if (!forecast.events.length) return '<div class="emptyChart"><b>Add regular salary and bills</b><span>Your 30–90 day outlook will then populate automatically.</span></div>';
  const values = forecast.points.map(point => point.balanceUSD);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const range = Math.max(1, high - low);
  const coords = forecast.points.map((point, index) => ({
    x: 42 + index * (556 / Math.max(1, forecast.points.length - 1)),
    y: 164 - ((point.balanceUSD - low) / range) * 118
  }));
  const points = coords.map(point => `${point.x},${point.y}`).join(' ');
  const zeroY = 164 - ((0 - low) / range) * 118;
  const danger = forecast.lowest.balanceUSD < 0;
  return `<div class="forecastSummary"><div><span>Today</span><b>${baseMoney(forecast.startUSD)}</b></div><div><span>Expected in ${forecast.days} days</span><b>${baseMoney(forecast.endUSD)}</b></div></div>
    <svg class="wealthSvg" viewBox="0 0 640 195" role="img" aria-label="Expected household cash for ${forecast.days} days">
      <defs><linearGradient id="cashflowFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${danger ? '#e96d5b' : '#557fa3'}" stop-opacity=".24"/><stop offset="1" stop-color="#557fa3" stop-opacity=".02"/></linearGradient></defs>
      <line x1="42" y1="${zeroY}" x2="598" y2="${zeroY}" class="chartZero"/>
      <polygon points="42,164 ${points} 598,164" class="forecastArea"/><polyline points="${points}" class="forecastLine${danger ? ' forecastDanger' : ''}"/>
      <text x="42" y="188">${esc(forecast.start.slice(5))}</text><text x="598" y="188" text-anchor="end">${esc(forecast.end.slice(5))}</text>
    </svg>
    <div class="chartFoot">Lowest expected balance: <b>${baseMoney(forecast.lowest.balanceUSD)}</b> on ${formatDate(forecast.lowest.date)}. Confirmed items disappear from this forecast.</div>
    <div class="forecastAccounts">${forecast.accountEnd.map(account => `<div><span>${esc(account.name)}</span><b>${money(account.balance, account.currency)}</b></div>`).join('')}</div>`;
}

function setCashflowDays(days) {
  cashflowDays = [30, 60, 90].includes(Number(days)) ? Number(days) : 30;
  render();
}

function buildSuggestions(metrics, buckets) {
  const suggestions = [];
  const previous = previousMonthAllocation();
  const essentialsBudgetUSD = Object.entries(state.budgets)
    .filter(([category]) => ESSENTIAL_CATEGORIES.includes(category))
    .reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0);
  if (previous.transactions.length && previous.balanceUSD > .005) {
    suggestions.push(previous.hasDebt
      ? ['Put last month’s balance to work', `${previous.label} ended ${baseMoney(previous.balanceUSD)} ahead. If it is still available, consider ${baseMoney(previous.debtUSD)} for debt and ${baseMoney(previous.futureUSD)} for emergency savings, goals or long-term investing.`]
      : ['Grow last month’s balance', `${previous.label} ended ${baseMoney(previous.balanceUSD)} ahead. If it is still available, consider directing it to emergency savings, goals or long-term investments.`]);
  } else if (previous.transactions.length && previous.balanceUSD < -.005) {
    suggestions.push(['Turn last month into a lesson', `${previous.label} spending was ${baseMoney(Math.abs(previous.balanceUSD))} above income. Protect the 20% Future target first and trim flexible Wants before touching savings.`]);
  }
  if (!activeAccounts().length) {
    suggestions.push(['Add your real bank balance', 'Start with the amount currently in the bank. Salary and spending will then update it automatically.']);
  }
  if (!(metrics.incomeUSD > 0)) {
    suggestions.push(['Add this month’s salary', 'That unlocks your safe daily spending amount and exact 40–30–20–10 targets.']);
  }
  if (metrics.debtUSD > 0) {
    if (metrics.incomeUSD > 0) {
      const monthly = metrics.incomeUSD * .3;
      const target = debtPriority(activeDebts().filter(debt => debt.remaining > .005).map(debt => ({ ...debt, balanceUSD: usd(debt.remaining, debt.currency) })), state.settings.debtStrategy)[0];
      suggestions.push(['Give debt its 30%', `Aim for ${baseMoney(monthly)} this month${target ? ` and direct extra to ${target.name}` : ''}.`]);
    } else {
      suggestions.push(['Debt gets the next 30%', 'Once salary is entered, the Plan page will turn 30% into a simple payment amount.']);
    }
  }
  if (metrics.goalSavedUSD > metrics.cashUSD) {
    suggestions.push(['Check reserved savings', `Goals currently reserve ${baseMoney(metrics.goalSavedUSD - metrics.cashUSD)} more than tracked cash. Update an account balance or reduce the goal amount.`]);
  }
  const emergencyTargetUSD = essentialsBudgetUSD * 3;
  const emergencyGoal = activeGoals().find(goal => /emergency/i.test(goal.name));
  const emergencySavedUSD = emergencyGoal ? usd(emergencyGoal.saved, emergencyGoal.currency) : 0;
  if (emergencyTargetUSD > 0 && emergencySavedUSD < emergencyTargetUSD) {
    suggestions.push(['Build a 3-month safety cushion', `Based on essential limits, the first target is ${baseMoney(emergencyTargetUSD)}. Keep it in an accessible account.`]);
  }
  const wants = buckets.find(bucket => bucket.key === 'wants');
  if (metrics.incomeUSD > 0 && wants.actual > wants.target) {
    suggestions.push(['Pause fun spending briefly', `Wants are ${baseMoney(wants.actual - wants.target)} over the 10% guide this month.`]);
  }
  if (activeGoals().length) {
    const goal = activeGoals().find(item => item.saved < item.target);
    if (goal?.due) {
      const months = Math.max(1, Math.ceil((new Date(`${goal.due}T12:00:00`) - new Date(`${today()}T12:00:00`)) / (86400000 * 30.44)));
      const monthly = Math.max(0, goal.target - goal.saved) / months;
      suggestions.push([`Keep ${goal.name} moving`, `${money(monthly, goal.currency)} a month reaches the current target date, if the date and balance stay unchanged.`]);
    }
  }
  if (!suggestions.length) suggestions.push(['Keep the rhythm', 'Record spending, confirm recurring items and check your Money page together once a week.']);
  return suggestions.slice(0, 4);
}

function debtPriority(debts, strategy) {
  return [...debts].sort((a, b) => strategy === 'snowball'
    ? a.balanceUSD - b.balanceUSD || b.apr - a.apr
    : b.apr - a.apr || a.balanceUSD - b.balanceUSD
  );
}

function simulateDebtPlan(incomeUSD, extraUSD = 0, strategy = state.settings.debtStrategy) {
  const debts = activeDebts().filter(debt => debt.remaining > .005).map(debt => ({
    id: debt.id, name: debt.name, currency: debt.currency, apr: Number(debt.apr || 0),
    minimumUSD: usd(debt.minimum || 0, debt.currency), balanceUSD: usd(debt.remaining, debt.currency)
  }));
  const requestedBudgetUSD = Math.max(0, incomeUSD * .3 + Number(extraUSD || 0));
  const minimumRequiredUSD = debts.reduce((sum, debt) => sum + Math.min(debt.minimumUSD, debt.balanceUSD), 0);
  const monthlyBudgetUSD = Math.max(requestedBudgetUSD, minimumRequiredUSD);
  const minimumShortfallUSD = Math.max(0, minimumRequiredUSD - requestedBudgetUSD);
  if (!debts.length) return { debts, months: 0, interestUSD: 0, monthlyBudgetUSD, requestedBudgetUSD, minimumRequiredUSD, minimumShortfallUSD, firstAllocations: [], paidOffAt: {} };
  if (!(monthlyBudgetUSD > 0)) return { debts, months: Infinity, interestUSD: 0, monthlyBudgetUSD, requestedBudgetUSD, minimumRequiredUSD, minimumShortfallUSD, firstAllocations: [], paidOffAt: {} };

  let working = debts.map(debt => ({ ...debt }));
  let months = 0;
  let interestUSD = 0;
  let firstAllocations = [];
  const paidOffAt = {};
  while (working.some(debt => debt.balanceUSD > .005) && months < 600) {
    months += 1;
    const payments = new Map();
    working.forEach(debt => {
      if (debt.balanceUSD <= .005) return;
      const interest = debt.balanceUSD * debt.apr / 1200;
      debt.balanceUSD += interest;
      interestUSD += interest;
    });
    let available = monthlyBudgetUSD;
    debtPriority(working.filter(debt => debt.balanceUSD > .005), strategy).forEach(debt => {
      const payment = Math.min(debt.minimumUSD, debt.balanceUSD, available);
      if (payment > 0) {
        payments.set(debt.id, payment);
        debt.balanceUSD -= payment;
        available -= payment;
      }
    });
    for (const debt of debtPriority(working.filter(item => item.balanceUSD > .005), strategy)) {
      if (available <= .005) break;
      const payment = Math.min(debt.balanceUSD, available);
      payments.set(debt.id, (payments.get(debt.id) || 0) + payment);
      debt.balanceUSD -= payment;
      available -= payment;
    }
    working.forEach(debt => {
      if (debt.balanceUSD <= .005 && paidOffAt[debt.id] == null) paidOffAt[debt.id] = months;
    });
    if (months === 1) firstAllocations = debts.map(debt => ({ id: debt.id, name: debt.name, currency: debt.currency, amountUSD: payments.get(debt.id) || 0 }));
    const paid = [...payments.values()].reduce((sum, amount) => sum + amount, 0);
    if (paid <= .005) { months = Infinity; break; }
  }
  if (months >= 600 && working.some(debt => debt.balanceUSD > .005)) months = Infinity;
  return { debts, months, interestUSD, monthlyBudgetUSD, requestedBudgetUSD, minimumRequiredUSD, minimumShortfallUSD, firstAllocations, paidOffAt };
}

function payoffDateLabel(months) {
  if (!Number.isFinite(months)) return 'Not reducing yet';
  if (months <= 0) return 'Debt-free now';
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  return new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' }).format(date);
}

function debtPlanSummaryHtml(plan) {
  if (!plan.debts.length) return '<div class="friendlyEmpty"><b>No active debt</b><span>When every debt is cleared, the 30% bucket can move to your future.</span></div>';
  if (!(plan.monthlyBudgetUSD > 0)) return '<div class="friendlyEmpty"><b>Add salary or minimum payments</b><span>The app needs one of those amounts to build a payoff route.</span></div>';
  const firstTarget = debtPriority(plan.debts, state.settings.debtStrategy)[0];
  return `<div><b>${state.settings.debtStrategy === 'snowball' ? 'Quick-win plan' : 'Lowest-interest-cost plan'}</b><p>Minimums are covered first. Extra money targets ${esc(firstTarget?.name || 'the next debt')}.</p></div>
    <div class="debtPlanStats">
      <div><span>Monthly debt money</span><b>${baseMoney(plan.monthlyBudgetUSD)}</b></div>
      <div><span>Debt-free estimate</span><b>${payoffDateLabel(plan.months)}</b></div>
      <div><span>Estimated interest</span><b>${Number.isFinite(plan.months) ? baseMoney(plan.interestUSD) : 'Needs more'}</b></div>
    </div>
    ${plan.minimumShortfallUSD > .005 ? `<div class="warningNote" style="margin-top:10px">Minimums exceed the 30% bucket by ${baseMoney(plan.minimumShortfallUSD)}. The plan protects every minimum before sending extra to one debt.</div>` : ''}`;
}

async function setDebtStrategy(strategy) {
  if (!['avalanche', 'snowball'].includes(strategy) || state.settings.debtStrategy === strategy) return;
  state.settings.debtStrategy = strategy;
  await saveOperation({ action: 'settings', row: settingsRow() }, { close: false, message: strategy === 'snowball' ? 'Quick-win debt plan selected' : 'Interest-saving debt plan selected' });
}

function debtSimulatorResultHtml(extraUSD) {
  const metrics = moneyMetrics();
  const baseline = simulateDebtPlan(metrics.incomeUSD, 0, state.settings.debtStrategy);
  const plan = simulateDebtPlan(metrics.incomeUSD, extraUSD, state.settings.debtStrategy);
  if (!plan.debts.length) return '<div class="friendlyNote">You have no active debt to simulate.</div>';
  const monthsSaved = Number.isFinite(baseline.months) && Number.isFinite(plan.months) ? Math.max(0, baseline.months - plan.months) : 0;
  const interestSavedUSD = Number.isFinite(baseline.months) && Number.isFinite(plan.months) ? Math.max(0, baseline.interestUSD - plan.interestUSD) : 0;
  return `<div class="debtPlanStats">
      <div><span>Debt-free</span><b>${payoffDateLabel(plan.months)}</b></div>
      <div><span>Time saved</span><b>${monthsSaved} month${monthsSaved === 1 ? '' : 's'}</b></div>
      <div><span>Interest saved</span><b>${baseMoney(interestSavedUSD)}</b></div>
    </div>
    <div class="debtAllocationList">${plan.firstAllocations.filter(item => item.amountUSD > .005).map(item => `<div class="debtAllocationRow"><div><b>${esc(item.name)}</b><span>Suggested this month</span></div><div><b>${baseMoney(item.amountUSD)}</b></div></div>`).join('')}</div>`;
}

function openDebtSimulator() {
  const metrics = moneyMetrics();
  if (!activeDebts().some(debt => debt.remaining > .005)) {
    openModal('Debt what-if', '<div class="form"><div class="friendlyNote">There is no active debt to simulate.</div><button class="primary" onclick="closeModal();openDebtForm()">Add debt</button></div>');
    return;
  }
  openModal('Debt what-if', `<div class="form">
    <div class="friendlyNote">Test an extra monthly payment without changing real data. The base plan already uses ${baseMoney(metrics.incomeUSD * .3)}—30% of this month’s income.</div>
    <label>Extra each month (${esc(state.settings.base)})<input id="debtExtra" type="number" min="0" step="0.01" value="0"></label>
    <div id="debtSimulatorResult"></div>
    <button class="primary" onclick="closeModal()">Done</button>
  </div>`);
  const update = () => { $('debtSimulatorResult').innerHTML = debtSimulatorResultHtml(usd(+$('debtExtra').value || 0, state.settings.base)); };
  $('debtExtra').oninput = update;
  update();
}

function paydayAssistantHtml(metrics, buckets) {
  if (!(metrics.incomeUSD > 0)) return `<div class="paydayTop"><div><h3>Payday assistant</h3><p>Add salary and the app will turn 40–30–20–10 into exact actions.</p></div><button class="primary compact" onclick="openQuickIncome({category:'Salary'})">Add salary</button></div>`;
  return `<div class="paydayTop"><div><h3>Payday assistant</h3><p>One salary, four simple jobs. These targets update automatically.</p></div><button class="primary compact" onclick="openPaydayAssistant()">Use plan</button></div>
    <div class="paydayBuckets">${buckets.map(bucket => `<div><span>${bucket.pct}% ${esc(bucket.label)}</span><b>${baseMoney(bucket.target)}</b></div>`).join('')}</div>`;
}

function previousMonthPlanHtml() {
  const previous = previousMonthAllocation();
  const hasRecords = previous.transactions.length > 0;
  const positive = previous.balanceUSD > .005;
  const negative = previous.balanceUSD < -.005;
  const amount = !hasRecords ? '—'
    : negative ? `− ${baseMoney(Math.abs(previous.balanceUSD))}`
      : `${positive ? '+ ' : ''}${baseMoney(Math.abs(previous.balanceUSD))}`;
  let jobs = '';
  let title = `Close ${previous.label} when ready`;
  let message = 'Check last month’s income and spending. The app will show what remained and give it a simple next job.';
  if (positive) {
    title = 'Put the previous month’s win to work';
    message = 'This result is already reflected in your Money totals. If the money is still available, use the guide below after your normal bills are protected.';
    jobs = previous.hasDebt
      ? `<div><span>60% · Debt freedom</span><b>${baseMoney(previous.debtUSD)}</b></div><div><span>40% · Savings & investments</span><b>${baseMoney(previous.futureUSD)}</b></div>`
      : `<div class="full"><span>100% · Savings, goals & investments</span><b>${baseMoney(previous.futureUSD)}</b></div>`;
  } else if (negative) {
    title = 'Use the short month as a clean reset';
    message = 'No blame—this is useful information. Protect Future savings first this month, then reduce Wants before essential spending.';
    jobs = '<div><span>Keep protecting</span><b>20% Future</b></div><div><span>Trim first</span><b>10% Wants</b></div>';
  } else if (hasRecords) {
    title = 'A balanced month—now build a surplus';
    message = 'Income matched recorded spending. Try to create one small amount this month for emergency savings, goals or investments.';
    jobs = '<div class="full"><span>Next milestone</span><b>Your first positive carry-forward</b></div>';
  }
  return `<div class="rolloverPlanTop"><div><span>PREVIOUS MONTH BALANCE</span><h3>${esc(title)}</h3><p>${esc(message)}</p></div><button type="button" onclick="openStatementFor('previous')">Review</button></div>
    <div class="rolloverPlanAmount${negative ? ' short' : ''}"><span>${esc(previous.label)} result</span><b>${amount}</b><small>${hasRecords ? `${baseMoney(previous.incomeUSD)} income · ${baseMoney(previous.spentUSD)} spending` : 'No income or spending recorded for this period'}</small></div>
    ${jobs ? `<div class="rolloverPlanJobs">${jobs}</div>` : ''}
    <div class="rolloverPlanNote">A guide only: do not enter this as new income. Move money first, then record only the real debt payment, saving or investment.</div>`;
}

function openPaydayAssistant() {
  const metrics = moneyMetrics();
  const buckets = allocationBuckets(metrics);
  if (!(metrics.incomeUSD > 0)) { openQuickIncome({ category: 'Salary' }); return; }
  const debtPlan = simulateDebtPlan(metrics.incomeUSD);
  const debtAction = debtPlan.firstAllocations.filter(item => item.amountUSD > .005).sort((a, b) => b.amountUSD - a.amountUSD)[0];
  const goal = activeGoals().find(item => item.saved < item.target);
  const future = buckets.find(bucket => bucket.key === 'future');
  openModal('Use this payday', `<div class="form">
    <div class="friendlyNote">These are targets, not automatic bank transfers. Record an action only after the money has actually moved.</div>
    <div class="statement">
      ${buckets.map((bucket, index) => `<div class="statementRow"><time>${bucket.pct}%</time><div><b>${esc(bucket.label)}</b><div class="meta">${bucket.key === 'essential' ? 'Keep ready for living costs' : bucket.key === 'debt' ? 'Minimums first, then the priority debt' : bucket.key === 'future' ? 'Reserve for goals and emergency savings' : 'Your flexible spending limit'}</div></div><div class="statementValue"><strong>${baseMoney(bucket.target)}</strong><span>${baseMoney(bucket.actual)} recorded</span></div></div>`).join('')}
    </div>
    <div class="buttonRow">
      ${debtAction ? `<button class="secondary" onclick="closeModal();openDebtPayment('${debtAction.id}',null,{paymentUSD:${debtAction.amountUSD}})">Record debt payment</button>` : ''}
      ${goal && future.target > 0 ? `<button class="secondary" onclick="closeModal();openGoalContribution('${goal.id}',null,{amountUSD:${future.target}})">Reserve for ${esc(goal.name)}</button>` : ''}
      <button class="primary" onclick="closeModal()">Done</button>
    </div>
  </div>`);
}

function statementRangeFor(period = 'month', customFrom = '', customTo = '') {
  const end = today();
  if (period === 'today') return { from: end, to: end };
  if (period === '30days') return { from: addDays(end, -29), to: end };
  if (period === 'month') return { from: monthStart(), to: end };
  if (period === 'previous') return { from: addMonths(monthStart(), -1), to: addDays(monthStart(), -1) };
  let from = customFrom || monthStart();
  let to = customTo || end;
  if (from > end) from = end;
  if (to > end) to = end;
  if (from > to) [from, to] = [to, from];
  return { from, to };
}

function statementRange() {
  const range = statementRangeFor(statementPeriod, statementFrom, statementTo);
  if (statementPeriod === 'custom') {
    statementFrom = range.from;
    statementTo = range.to;
  }
  return range;
}

function statementTransactionsFor(range, kind = 'all') {
  return state.transactions.filter(transaction =>
    transaction.date >= range.from &&
    transaction.date <= range.to &&
    ['income', 'expense'].includes(transaction.type) &&
    transaction.category !== 'Balance adjustment' &&
    (kind === 'all' || transaction.type === kind)
  ).sort((a, b) => `${b.date}${b.createdAt || ''}`.localeCompare(`${a.date}${a.createdAt || ''}`));
}

function statementTransactions(kind = statementKind) {
  return statementTransactionsFor(statementRange(), kind);
}

function statementTransactionHtml(transaction) {
  const source = accountName(transaction.accountId) || transaction.account || 'Not linked';
  const amount = `${transaction.type === 'income' ? '+' : '−'} ${money(transaction.amount, transaction.currency)}`;
  return `<div class="statementEntry ${transaction.type}">
    <div class="statementEntryIcon">${txIcon(transaction)}</div>
    <div class="statementEntryCopy"><b>${esc(transaction.category)}</b><span>${esc(formatDate(transaction.date, { day: 'numeric', month: 'short', year: 'numeric' }))} · ${esc(source)} · ${esc(transaction.paidBy || 'Shared')}${transaction.note ? ` · ${esc(transaction.note)}` : ''}</span></div>
    <strong>${amount}</strong>
  </div>`;
}

function renderStatement() {
  if (!$('statementSummary')) return;
  const range = statementRange();
  const allTransactions = statementTransactions('all');
  const visibleTransactions = statementTransactions(statementKind);
  const incomeUSD = allTransactions.filter(transaction => transaction.type === 'income')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spentUSD = allTransactions.filter(transaction => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const netUSD = incomeUSD - spentUSD;
  const rangeText = range.from === range.to
    ? formatDate(range.from)
    : `${formatDate(range.from, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatDate(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  document.querySelectorAll('#statementPeriodTabs button').forEach(button => button.classList.toggle('active', button.dataset.period === statementPeriod));
  $('statementCustomRange').classList.toggle('hidden', statementPeriod !== 'custom');
  $('statementFrom').value = range.from;
  $('statementTo').value = range.to;
  $('statementFrom').max = today();
  $('statementTo').max = today();
  $('statementSummary').innerHTML = `<div class="statementRangeLabel"><span>${esc(rangeText)}</span><b>${allTransactions.length} ${allTransactions.length === 1 ? 'entry' : 'entries'}</b></div>
    <div class="statementTotals">
      <div class="income"><span>Money received</span><b>${baseMoney(incomeUSD)}</b></div>
      <div class="expense"><span>Money spent</span><b>${baseMoney(spentUSD)}</b></div>
      <div class="${netUSD < 0 ? 'expense' : 'net'}"><span>Net change</span><b>${signedBaseMoney(netUSD)}</b></div>
    </div>`;
  document.querySelectorAll('#statementKindTabs button').forEach(button => button.classList.toggle('active', button.dataset.kind === statementKind));
  $('statementList').innerHTML = visibleTransactions.length
    ? `${visibleTransactions.slice(0, 250).map(statementTransactionHtml).join('')}${visibleTransactions.length > 250 ? `<div class="statementLimitNote">Showing the latest 250 of ${visibleTransactions.length} entries.</div>` : ''}`
    : `<div class="statementEmpty">No ${statementKind === 'all' ? 'income or spends' : statementKind === 'income' ? 'income' : 'spends'} recorded in this period.</div>`;
}

function setStatementPeriod(period) {
  statementPeriod = ['today', 'month', 'previous', '30days', 'custom'].includes(period) ? period : 'month';
  if (statementPeriod === 'custom' && (!statementFrom || !statementTo)) {
    statementFrom = monthStart();
    statementTo = today();
  }
  render();
}

function setStatementCustomRange() {
  statementPeriod = 'custom';
  statementFrom = $('statementFrom').value || monthStart();
  statementTo = $('statementTo').value || today();
  render();
}

function setStatementKind(kind) {
  statementKind = ['all', 'income', 'expense'].includes(kind) ? kind : 'all';
  renderStatement();
}

function openStatementFor(period = 'today') {
  statementPeriod = ['today', 'month', 'previous', '30days', 'custom'].includes(period) ? period : 'today';
  statementKind = 'all';
  showPage('timeline');
  requestAnimationFrame(() => document.querySelector('.statementPanel')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
}

function reportRange() { return statementRangeFor(reportPeriod, reportFrom, reportTo); }

function statementReportTotals(range = reportRange()) {
  const transactions = statementTransactionsFor(range, 'all');
  const incomeUSD = transactions.filter(transaction => transaction.type === 'income').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spentUSD = transactions.filter(transaction => transaction.type === 'expense').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  return { transactions, incomeUSD, spentUSD, differenceUSD: incomeUSD - spentUSD };
}

function statementPeriodLabel(range) {
  const fullMonth = range.from.endsWith('-01') && range.to === addDays(addMonths(range.from, 1), -1);
  if (fullMonth) return formatDate(range.from, { month: 'long', year: 'numeric' });
  if (range.from === range.to) return formatDate(range.from, { day: 'numeric', month: 'long', year: 'numeric' });
  return `${formatDate(range.from, { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatDate(range.to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function statementDailySeries(range, transactions) {
  if (dateDistance(range.from, range.to) > 61) return [];
  const byDate = new Map();
  transactions.forEach(transaction => {
    const day = byDate.get(transaction.date) || { incomeUSD: 0, spentUSD: 0, transactions: [] };
    const amountUSD = usd(transaction.amount, transaction.currency);
    if (transaction.type === 'income') day.incomeUSD += amountUSD;
    else day.spentUSD += amountUSD;
    day.transactions.push(transaction);
    byDate.set(transaction.date, day);
  });
  const days = [];
  let runningUSD = 0;
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    const saved = byDate.get(date) || { incomeUSD: 0, spentUSD: 0, transactions: [] };
    runningUSD += saved.incomeUSD - saved.spentUSD;
    days.push({ date, ...saved, runningUSD });
  }
  return days;
}

function statementSummaryModel(range = statementRange()) {
  const totals = statementReportTotals(range);
  const categoryMap = new Map();
  totals.transactions.filter(transaction => transaction.type === 'expense').forEach(transaction => {
    const category = transaction.category || 'Other';
    categoryMap.set(category, (categoryMap.get(category) || 0) + usd(transaction.amount, transaction.currency));
  });
  const allCategories = [...categoryMap].map(([label, amountUSD]) => ({
    label,
    amountUSD,
    share: totals.spentUSD > 0 ? amountUSD / totals.spentUSD : 0
  })).sort((left, right) => right.amountUSD - left.amountUSD);
  const categories = allCategories.slice(0, 5);
  if (allCategories.length > 5) {
    const amountUSD = allCategories.slice(5).reduce((sum, item) => sum + item.amountUSD, 0);
    categories.push({ label: 'Everything else', amountUSD, share: totals.spentUSD > 0 ? amountUSD / totals.spentUSD : 0 });
  }
  const hasRecords = totals.transactions.length > 0;
  const topCategory = allCategories[0];
  let status = 'even';
  let headline = 'Income and spending matched.';
  let explanation = 'Nothing was left from the money recorded for this period.';
  let nextAction = 'Choose one small amount to protect for Future before the next month starts.';
  if (!hasRecords) {
    status = 'empty';
    headline = 'There are no entries for this period yet.';
    explanation = 'Add money received and money spent to create the story for this period.';
    nextAction = 'Add the first income or spend, then open this summary again.';
  } else if (!(totals.incomeUSD > .005) && totals.spentUSD > .005) {
    status = 'missing';
    headline = 'Money received is missing.';
    explanation = `You recorded ${baseMoney(totals.spentUSD)} spent, but no income. If salary arrived in this period, add it before judging the result.`;
    nextAction = 'Add the missing salary or other income to the account that received it.';
  } else if (totals.differenceUSD > .005) {
    status = 'good';
    headline = `You kept ${baseMoney(totals.differenceUSD)} more than you spent.`;
    explanation = 'That is progress. The amount is already included in your account balances—do not enter it again as income.';
    nextAction = activeDebts().some(debt => debt.remaining > .005)
      ? `Agree together how much of the ${baseMoney(totals.differenceUSD)} will go to Debt and how much will go to Future.`
      : `Give the ${baseMoney(totals.differenceUSD)} one clear Future job: emergency savings, a goal or investing.`;
  } else if (totals.differenceUSD < -.005) {
    status = 'short';
    headline = `Spending was ${baseMoney(Math.abs(totals.differenceUSD))} higher than recorded income.`;
    explanation = `Check for missing income first.${topCategory ? ` If the records are complete, ${topCategory.label} was the biggest spending area.` : ''}`;
    nextAction = topCategory
      ? `Review ${topCategory.label} together and choose one small change for the next month.`
      : 'Check that every income entry was recorded for this period.';
  }
  const plan = [
    { pct: 40, label: 'Essentials', hint: 'home, food, transport and bills', targetUSD: totals.incomeUSD * .4, color: '#166b50' },
    { pct: 30, label: 'Debt', hint: 'minimums, then extra payoff', targetUSD: totals.incomeUSD * .3, color: '#654783' },
    { pct: 20, label: 'Future', hint: 'savings, goals and investing', targetUSD: totals.incomeUSD * .2, color: '#2878a8' },
    { pct: 10, label: 'Wants', hint: 'fun and flexible spending', targetUSD: totals.incomeUSD * .1, color: '#c96b59' }
  ];
  const days = statementDailySeries(range, totals.transactions);
  return { range, label: statementPeriodLabel(range), totals, categories, status, headline, explanation, nextAction, plan, days };
}

function statementGraphGeometry(days) {
  const width = 640;
  const height = 228;
  const pad = { left: 52, right: 18, top: 18, bottom: 34 };
  const values = days.map(day => day.runningUSD);
  let low = Math.min(0, ...values);
  let high = Math.max(0, ...values);
  if (Math.abs(high - low) < .01) { high += 1; low -= 1; }
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const x = index => pad.left + (days.length === 1 ? plotWidth / 2 : index * plotWidth / (days.length - 1));
  const y = value => pad.top + (high - value) * plotHeight / (high - low);
  return { width, height, pad, low, high, x, y, zeroY: y(0) };
}

function statementGraphMoney(value) {
  const converted = fromUSD(Math.abs(Number(value || 0)), state.settings.base);
  let amount = '';
  try { amount = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(converted); }
  catch (_error) { amount = converted.toFixed(0); }
  return `${value < 0 ? '−' : ''}${state.settings.base} ${amount}`;
}

function statementGraphDayHtml(day) {
  const activity = day.transactions.slice().sort((left, right) => `${right.createdAt || ''}`.localeCompare(`${left.createdAt || ''}`));
  const items = activity.length
    ? `<div class="statementGraphItems">${activity.slice(0, 4).map(transaction => `<span class="${transaction.type}"><b>${esc(transaction.category)}</b><small>${transaction.type === 'income' ? '+' : '−'} ${money(transaction.amount, transaction.currency)}</small></span>`).join('')}${activity.length > 4 ? `<em>+ ${activity.length - 4} more ${activity.length - 4 === 1 ? 'entry' : 'entries'}</em>` : ''}</div>`
    : '<div class="statementGraphQuiet">No money received or spent on this day.</div>';
  return `<div class="statementGraphDayHead"><div><span>SELECTED DAY</span><b>${esc(formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'long' }))}</b></div><strong class="${day.runningUSD < 0 ? 'negative' : ''}">${signedBaseMoney(day.runningUSD)}</strong></div>
    <div class="statementGraphDayTotals"><span><i class="income"></i>Received <b>${baseMoney(day.incomeUSD)}</b></span><span><i class="expense"></i>Spent <b>${baseMoney(day.spentUSD)}</b></span><span><i class="change"></i>Running change <b>${signedBaseMoney(day.runningUSD)}</b></span></div>${items}`;
}

function statementMonthGraphHtml(model) {
  if (!model.days.length) return `<section class="statementSimpleSection statementMonthGraph"><div class="statementSimpleHead"><div><b>Money through the period</b><span>Choose a month or up to 62 days for the daily graph</span></div></div></section>`;
  activeStatementGraphModel = model;
  const graphTitle = monthKey(model.range.from) === monthKey(model.range.to) ? 'How the month moved' : 'How this period moved';
  const geometry = statementGraphGeometry(model.days);
  const points = model.days.map((day, index) => ({ x: geometry.x(index), y: geometry.y(day.runningUSD), active: day.transactions.length > 0 }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  const area = `M${points[0].x.toFixed(2)},${geometry.zeroY.toFixed(2)} ${line} L${points.at(-1).x.toFixed(2)},${geometry.zeroY.toFixed(2)} Z`;
  const selectedIndex = model.days.length - 1;
  const selected = points[selectedIndex];
  const middleIndex = Math.floor((model.days.length - 1) / 2);
  return `<section class="statementSimpleSection statementMonthGraph"><div class="statementSimpleHead"><div><b>${graphTitle}</b><span>Tap or drag across any day</span></div><strong>Running change</strong></div>
    <div class="statementGraphPlot">
      <svg id="statementMonthGraphSvg" viewBox="0 0 ${geometry.width} ${geometry.height}" role="img" aria-label="Running monthly change by day" onpointerdown="selectStatementGraphFromPointer(event)" onpointermove="selectStatementGraphFromPointer(event, true)">
        <line class="statementGraphZero" x1="${geometry.pad.left}" x2="${geometry.width - geometry.pad.right}" y1="${geometry.zeroY.toFixed(2)}" y2="${geometry.zeroY.toFixed(2)}"></line>
        <path class="statementGraphArea" d="${area}"></path><path class="statementGraphLine" d="${line}"></path>
        ${points.map((point, index) => point.active ? `<circle class="statementGraphActivity${index === selectedIndex ? ' selected' : ''}" data-graph-index="${index}" cx="${point.x.toFixed(2)}" cy="${point.y.toFixed(2)}" r="4"></circle>` : '').join('')}
        <line id="statementGraphGuide" class="statementGraphGuide" x1="${selected.x.toFixed(2)}" x2="${selected.x.toFixed(2)}" y1="${geometry.pad.top}" y2="${geometry.height - geometry.pad.bottom}"></line>
        <circle id="statementGraphMarker" class="statementGraphMarker" cx="${selected.x.toFixed(2)}" cy="${selected.y.toFixed(2)}" r="7"></circle>
        <text class="statementGraphValue high" x="${geometry.pad.left}" y="12">${esc(statementGraphMoney(geometry.high))}</text>
        <text class="statementGraphValue low" x="${geometry.pad.left}" y="${geometry.height - 7}">${esc(statementGraphMoney(geometry.low))}</text>
        <text class="statementGraphDate first" x="${geometry.pad.left}" y="${geometry.height - 18}">${esc(formatDate(model.days[0].date, { day: 'numeric', month: 'short' }))}</text>
        <text class="statementGraphDate middle" x="${geometry.x(middleIndex).toFixed(2)}" y="${geometry.height - 18}">${esc(formatDate(model.days[middleIndex].date, { day: 'numeric', month: 'short' }))}</text>
        <text class="statementGraphDate last" x="${geometry.width - geometry.pad.right}" y="${geometry.height - 18}">${esc(formatDate(model.days.at(-1).date, { day: 'numeric', month: 'short' }))}</text>
      </svg>
      <input id="statementGraphSlider" class="statementGraphSlider" type="range" min="0" max="${selectedIndex}" value="${selectedIndex}" aria-label="Choose a day in the statement" oninput="selectStatementGraphPoint(this.value)">
    </div>
    <div id="statementGraphDetail" class="statementGraphDetail">${statementGraphDayHtml(model.days[selectedIndex])}</div>
    <details class="statementGraphHelp"><summary>How do I read this graph?</summary><p><b>Up</b> means more money came in than went out. <b>Down</b> means spending reduced the month’s result. <b>Flat</b> means no change. Tap a day to see what caused it. This is not your bank balance.</p></details>
  </section>`;
}

function selectStatementGraphPoint(value) {
  const days = activeStatementGraphModel?.days || [];
  if (!days.length) return;
  const index = Math.max(0, Math.min(days.length - 1, Math.round(Number(value) || 0)));
  const geometry = statementGraphGeometry(days);
  const day = days[index];
  const x = geometry.x(index);
  const y = geometry.y(day.runningUSD);
  $('statementGraphMarker')?.setAttribute('cx', x.toFixed(2));
  $('statementGraphMarker')?.setAttribute('cy', y.toFixed(2));
  $('statementGraphGuide')?.setAttribute('x1', x.toFixed(2));
  $('statementGraphGuide')?.setAttribute('x2', x.toFixed(2));
  if ($('statementGraphSlider')) $('statementGraphSlider').value = index;
  document.querySelectorAll('[data-graph-index]').forEach(point => point.classList.toggle('selected', Number(point.dataset.graphIndex) === index));
  if ($('statementGraphDetail')) $('statementGraphDetail').innerHTML = statementGraphDayHtml(day);
}

function selectStatementGraphFromPointer(event, moving = false) {
  if (moving && event.pointerType !== 'mouse' && !event.buttons) return;
  const days = activeStatementGraphModel?.days || [];
  const svg = event.currentTarget;
  if (!days.length || !svg) return;
  if (!moving) svg.setPointerCapture?.(event.pointerId);
  const rect = svg.getBoundingClientRect();
  const geometry = statementGraphGeometry(days);
  const scaledX = (event.clientX - rect.left) * geometry.width / Math.max(1, rect.width);
  const ratio = Math.max(0, Math.min(1, (scaledX - geometry.pad.left) / (geometry.width - geometry.pad.left - geometry.pad.right)));
  selectStatementGraphPoint(Math.round(ratio * (days.length - 1)));
}

function statementSummaryHtml(model) {
  const categoryRows = model.categories.length
    ? model.categories.map(item => `<div class="statementCategoryRow"><div><b>${esc(item.label)}</b><span>${Math.round(item.share * 100)}% of spending</span></div><strong>${baseMoney(item.amountUSD)}</strong><i style="--statement-bar:${Math.max(3, Math.round(item.share * 100))}%"></i></div>`).join('')
    : '<div class="statementSimpleEmpty">No spending was recorded for this period.</div>';
  return `<div class="statementSimple">
    <div class="statementStoryHero ${model.status}"><span>YOUR MONEY STORY</span><h3>${esc(model.label)}</h3><p>${esc(model.headline)}</p></div>
    <div class="statementEasyTotals">
      <div class="income"><span><b>Money received</b><small>Came in</small></span><strong>${baseMoney(model.totals.incomeUSD)}</strong></div>
      <div class="expense"><span><b>Money spent</b><small>Went out</small></span><strong>${baseMoney(model.totals.spentUSD)}</strong></div>
      <div class="${model.totals.differenceUSD < 0 ? 'expense' : 'change'}"><span><b>Net change</b><small>Received minus spent</small></span><strong>${signedBaseMoney(model.totals.differenceUSD)}</strong></div>
    </div>
    <div class="statementPlainAnswer"><b>What this means</b><p>${esc(model.explanation)}</p><small>Net change is not your bank balance. See Money for what is currently in each account.</small></div>
    ${statementMonthGraphHtml(model)}
    <section class="statementSimpleSection"><div class="statementSimpleHead"><div><b>Where money went</b><span>Largest area first</span></div><strong>${baseMoney(model.totals.spentUSD)}</strong></div><div class="statementCategoryList">${categoryRows}</div></section>
    <section class="statementSimpleSection"><div class="statementSimpleHead"><div><b>40–30–20–10 guide</b><span>A job for every bit of money received</span></div></div><div class="statementPlanGrid">${model.plan.map(item => `<div style="--plan-color:${item.color}"><span><b>${item.pct}%</b> ${esc(item.label)}</span><strong>${baseMoney(item.targetUSD)}</strong><small>${esc(item.hint)}</small></div>`).join('')}</div></section>
    <div class="statementNextAction"><span>ONE NEXT ACTION</span><b>${esc(model.nextAction)}</b></div>
    <details class="statementSakhiHelp"><summary>Sakhi's quick key</summary><p><b>पैसे आले</b> = money received · <b>खर्च</b> = money spent · <b>फरक</b> = the change during this period.</p></details>
  </div>`;
}

function statementCsvPackage(range = statementRange()) {
  const totals = statementReportTotals(range);
  const dashboardCurrency = state.settings.base;
  const rows = [
    ['OUR DHAN · DETAILED RECORDS'],
    ['Period', statementPeriodLabel(range)],
    ['From', range.from, 'To', range.to],
    ['Currency used for the summary', dashboardCurrency],
    [],
    ['MONTH AT A GLANCE'],
    ['Money received', Number(fromUSD(totals.incomeUSD, dashboardCurrency).toFixed(2)), dashboardCurrency],
    ['Money spent', Number(fromUSD(totals.spentUSD, dashboardCurrency).toFixed(2)), dashboardCurrency],
    ['Net change (received minus spent)', Number(fromUSD(totals.differenceUSD, dashboardCurrency).toFixed(2)), dashboardCurrency],
    ['Important', 'Net change is not your bank balance. Open Money in Our DHAN to see current account balances.'],
    ...(!(totals.incomeUSD > .005) && totals.spentUSD > .005 ? [['Check this month', 'No income was recorded. Add salary or other income if it was received during this period.']] : []),
    [],
    ['DETAILED ENTRIES · kept for backup and checking'],
    ['Date', 'Money in or out', 'What was it for', 'Original amount', 'Currency', `Value in ${dashboardCurrency}`, 'Who', 'Account', 'Note'],
    ...[...totals.transactions].reverse().map(transaction => [
      transaction.date, transaction.type === 'income' ? 'Money in' : 'Money out', transaction.category, transaction.amount, transaction.currency,
      Number(fromUSD(usd(transaction.amount, transaction.currency), dashboardCurrency).toFixed(2)),
      transaction.paidBy || 'Shared', accountName(transaction.accountId) || transaction.account || 'Not linked', transaction.note || ''
    ])
  ];
  return {
    totals,
    filename: `our-dhan-statement-${range.from}-to-${range.to}.csv`,
    text: rows.map(row => row.map(csvCell).join(',')).join('\n')
  };
}

function renderStatementGenerator() {
  const root = $('statementGeneratorBody');
  if (!root) return;
  const range = reportRange();
  const model = statementSummaryModel(range);
  const periods = [['today', 'Today'], ['month', 'This month'], ['previous', 'Previous month'], ['30days', 'Last 30 days'], ['custom', 'Custom']];
  root.innerHTML = `<div class="statementGenerator">
    <p>Choose a period. The simple summary is made for reading and sharing; detailed records remain available when you need them.</p>
    <div class="reportPeriodTabs">${periods.map(([value, label]) => `<button type="button" class="${reportPeriod === value ? 'active' : ''}" onclick="setReportPeriod('${value}')">${label}</button>`).join('')}</div>
    ${reportPeriod === 'custom' ? `<div class="statementCustomRange reportCustomRange"><label>From<input id="reportFrom" type="date" max="${today()}" value="${esc(range.from)}" onchange="setReportCustomRange()"></label><label>To<input id="reportTo" type="date" max="${today()}" value="${esc(range.to)}" onchange="setReportCustomRange()"></label></div>` : ''}
    ${statementSummaryHtml(model)}
    <div class="friendlyNote">Transfers and balance corrections stay out of this summary so money is not counted twice.</div>
    <div class="buttonRow statementShareActions"><button type="button" class="secondary" onclick="viewGeneratedStatement()">Timeline</button><button type="button" class="secondary" onclick="downloadGeneratedStatement()">Detailed CSV</button><button type="button" class="primary" onclick="shareGeneratedStatement()">Share simple summary</button></div>
  </div>`;
}

function openStatementGenerator(period = statementPeriod) {
  reportPeriod = ['today', 'month', 'previous', '30days', 'custom'].includes(period) ? period : 'month';
  reportFrom = statementFrom || monthStart();
  reportTo = statementTo || today();
  openModal('Generate statement', '<div id="statementGeneratorBody"></div>');
  renderStatementGenerator();
}

function setReportPeriod(period) {
  reportPeriod = ['today', 'month', 'previous', '30days', 'custom'].includes(period) ? period : 'month';
  if (reportPeriod === 'custom' && (!reportFrom || !reportTo)) {
    reportFrom = monthStart();
    reportTo = today();
  }
  renderStatementGenerator();
}

function setReportCustomRange() {
  reportPeriod = 'custom';
  reportFrom = $('reportFrom')?.value || monthStart();
  reportTo = $('reportTo')?.value || today();
  renderStatementGenerator();
}

function viewGeneratedStatement() {
  const range = reportRange();
  statementPeriod = reportPeriod;
  statementFrom = range.from;
  statementTo = range.to;
  statementKind = 'all';
  closeModal();
  showPage('timeline');
  requestAnimationFrame(() => document.querySelector('.statementPanel')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
}

function downloadStatementCsv(range = statementRange()) {
  const statement = statementCsvPackage(range);
  downloadFile(statement.filename, statement.text, 'text/csv;charset=utf-8');
  toast(`Statement downloaded · ${statement.totals.transactions.length} ${statement.totals.transactions.length === 1 ? 'entry' : 'entries'}`);
}

function downloadGeneratedStatement() { downloadStatementCsv(reportRange()); }
function downloadCurrentStatement() { downloadStatementCsv(statementRange()); }

function statementSummaryFilename(range) { return `our-dhan-simple-summary-${range.from}-to-${range.to}.png`; }

function canvasRoundedRect(context, x, y, width, height, radius, fill) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
  context.fillStyle = fill;
  context.fill();
}

function canvasWrappedText(context, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  words.forEach(word => {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) { lines.push(line); line = word; }
    else line = candidate;
  });
  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) {
    while (visible[maxLines - 1] && context.measureText(`${visible[maxLines - 1]}…`).width > maxWidth) {
      visible[maxLines - 1] = visible[maxLines - 1].split(' ').slice(0, -1).join(' ');
    }
    visible[maxLines - 1] = `${visible[maxLines - 1]}…`;
  }
  visible.forEach((value, index) => context.fillText(value, x, y + index * lineHeight));
  return y + visible.length * lineHeight;
}

function canvasFittedText(context, text, x, y, maxWidth, startSize = 40, minSize = 25) {
  let size = startSize;
  do { context.font = `750 ${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; size -= 1; }
  while (size >= minSize && context.measureText(text).width > maxWidth);
  context.fillText(text, x, y);
}

function statementSummaryCanvas(range) {
  const model = statementSummaryModel(range);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 2100;
  const context = canvas.getContext('2d');
  const ink = '#1d1d1f';
  const muted = '#6e6e73';
  const purple = '#654783';
  const green = '#166b50';
  const coral = '#b45446';
  context.fillStyle = '#f4f3f6';
  context.fillRect(0, 0, canvas.width, canvas.height);

  const heroColor = ['short', 'missing'].includes(model.status) ? '#71473f' : model.status === 'good' ? '#175c49' : '#49365f';
  canvasRoundedRect(context, 56, 54, 968, 250, 38, heroColor);
  context.fillStyle = 'rgba(255,255,255,.7)';
  context.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.letterSpacing = '2px';
  context.fillText('OUR DHAN · YOUR MONEY STORY', 94, 102);
  context.letterSpacing = '0px';
  context.fillStyle = '#ffffff';
  context.font = '760 58px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText(model.label, 94, 177);
  context.fillStyle = 'rgba(255,255,255,.84)';
  context.font = '500 29px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  canvasWrappedText(context, model.headline, 94, 229, 870, 38, 2);

  const totalCards = [
    { label: 'MONEY RECEIVED', hint: 'Came in', value: baseMoney(model.totals.incomeUSD), color: green },
    { label: 'MONEY SPENT', hint: 'Went out', value: baseMoney(model.totals.spentUSD), color: coral },
    { label: 'NET CHANGE', hint: 'Received minus spent', value: signedBaseMoney(model.totals.differenceUSD), color: purple }
  ];
  totalCards.forEach((card, index) => {
    const x = 56 + index * 327;
    canvasRoundedRect(context, x, 330, 307, 170, 28, '#ffffff');
    context.fillStyle = card.color;
    context.font = '750 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    context.fillText(card.label, x + 28, 373);
    context.fillStyle = ink;
    canvasFittedText(context, card.value, x + 28, 427, 251, 36, 23);
    context.fillStyle = muted;
    context.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    context.fillText(card.hint, x + 28, 469);
  });

  canvasRoundedRect(context, 56, 526, 968, 344, 32, '#ffffff');
  context.fillStyle = ink;
  context.font = '740 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText(monthKey(range.from) === monthKey(range.to) ? 'How the month moved' : 'How this period moved', 88, 575);
  context.fillStyle = muted;
  context.font = '500 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText('The line is the running change—not your bank balance.', 88, 609);
  if (model.days.length) {
    const chart = { x: 105, y: 638, width: 868, height: 172 };
    const values = model.days.map(day => day.runningUSD);
    let low = Math.min(0, ...values);
    let high = Math.max(0, ...values);
    if (Math.abs(high - low) < .01) { high += 1; low -= 1; }
    const pointX = index => chart.x + (model.days.length === 1 ? chart.width / 2 : index * chart.width / (model.days.length - 1));
    const pointY = value => chart.y + (high - value) * chart.height / (high - low);
    const zeroY = pointY(0);
    context.strokeStyle = '#d8d6dd';
    context.setLineDash([10, 10]);
    context.beginPath(); context.moveTo(chart.x, zeroY); context.lineTo(chart.x + chart.width, zeroY); context.stroke();
    context.setLineDash([]);
    context.beginPath();
    model.days.forEach((day, index) => {
      const x = pointX(index); const y = pointY(day.runningUSD);
      if (index) context.lineTo(x, y); else context.moveTo(x, y);
    });
    context.strokeStyle = purple;
    context.lineWidth = 7;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
    model.days.forEach((day, index) => {
      if (!day.transactions.length) return;
      context.beginPath(); context.arc(pointX(index), pointY(day.runningUSD), 7, 0, Math.PI * 2);
      context.fillStyle = '#ffffff'; context.fill(); context.lineWidth = 5; context.strokeStyle = purple; context.stroke();
    });
    context.fillStyle = muted;
    context.font = '600 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    context.textAlign = 'left'; context.fillText(formatDate(model.days[0].date, { day: 'numeric', month: 'short' }), chart.x, 844);
    context.textAlign = 'center'; context.fillText(formatDate(model.days[Math.floor((model.days.length - 1) / 2)].date, { day: 'numeric', month: 'short' }), chart.x + chart.width / 2, 844);
    context.textAlign = 'right'; context.fillText(formatDate(model.days[model.days.length - 1].date, { day: 'numeric', month: 'short' }), chart.x + chart.width, 844);
    context.textAlign = 'left';
  }

  const categoryHeight = 116 + Math.max(1, model.categories.length) * 62;
  canvasRoundedRect(context, 56, 896, 968, categoryHeight, 32, '#ffffff');
  context.fillStyle = ink;
  context.font = '740 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText('Where money went', 88, 947);
  context.fillStyle = muted;
  context.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText('Largest area first', 88, 978);
  if (model.categories.length) {
    model.categories.forEach((item, index) => {
      const y = 1020 + index * 62;
      context.fillStyle = ink; context.font = '650 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText(item.label, 88, y);
      context.textAlign = 'right'; context.fillText(baseMoney(item.amountUSD), 986, y); context.textAlign = 'left';
      canvasRoundedRect(context, 88, y + 17, 898, 10, 5, '#eceaf0');
      canvasRoundedRect(context, 88, y + 17, Math.max(12, 898 * item.share), 10, 5, purple);
    });
  } else {
    context.fillStyle = muted; context.font = '500 21px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText('No spending was recorded.', 88, 1030);
  }

  const planY = 896 + categoryHeight + 24;
  canvasRoundedRect(context, 56, planY, 968, 334, 32, '#ffffff');
  context.fillStyle = ink; context.font = '740 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText('40–30–20–10 guide', 88, planY + 51);
  context.fillStyle = muted; context.font = '500 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText('A simple job for all money received', 88, planY + 82);
  model.plan.forEach((item, index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = 88 + column * 454;
    const y = planY + 110 + row * 98;
    canvasRoundedRect(context, x, y, 426, 78, 19, '#f5f4f7');
    canvasRoundedRect(context, x, y, 9, 78, 5, item.color);
    context.fillStyle = item.color; context.font = '760 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText(`${item.pct}% ${item.label}`, x + 26, y + 31);
    context.fillStyle = ink; context.font = '680 23px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.textAlign = 'right'; context.fillText(baseMoney(item.targetUSD), x + 404, y + 31); context.textAlign = 'left';
    context.fillStyle = muted; context.font = '500 16px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText(item.hint, x + 26, y + 59);
  });

  const actionY = planY + 358;
  canvasRoundedRect(context, 56, actionY, 968, 170, 32, '#eee7f5');
  context.fillStyle = purple; context.font = '780 19px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'; context.fillText('ONE NEXT ACTION', 88, actionY + 44);
  context.fillStyle = ink; context.font = '680 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  canvasWrappedText(context, model.nextAction, 88, actionY + 88, 890, 38, 2);
  context.fillStyle = muted; context.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillText('Made privately on your phone · Detailed records stay in Our DHAN', 56, canvas.height - 30);
  return canvas;
}

function canvasPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Picture could not be created')), 'image/png');
      return;
    }
    try {
      const encoded = canvas.toDataURL('image/png').split(',')[1];
      const binary = atob(encoded);
      const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
      resolve(new Blob([bytes], { type: 'image/png' }));
    } catch (error) { reject(error); }
  });
}

async function statementSummaryBlob(range) { return canvasPngBlob(statementSummaryCanvas(range)); }

function downloadBlobFile(name, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function shareStatementSummary(range, preparedPeriodStart = '') {
  const model = statementSummaryModel(range);
  const label = model.label;
  let blob = null;
  try { blob = await statementSummaryBlob(range); }
  catch (_error) { toast('The summary picture could not be created. Your records are safe.'); return false; }
  const filename = statementSummaryFilename(range);
  let file = null;
  try { file = new File([blob], filename, { type: 'image/png' }); }
  catch (_error) { file = null; }
  const summary = preparedStatementEmailText(range, model.totals);
  const shareData = file ? { title: `Our DHAN · ${label}`, text: summary, files: [file] } : null;
  let canShareFile = false;
  try { canShareFile = Boolean(shareData && navigator.share && navigator.canShare?.(shareData)); }
  catch (_error) { canShareFile = false; }
  if (canShareFile) {
    try {
      await navigator.share(shareData);
      if (preparedPeriodStart) markPreparedStatementHandled(preparedPeriodStart, 'shared');
      closeModal();
      toast('Simple summary shared ✓');
      return true;
    } catch (error) {
      if (error?.name !== 'AbortError') toast('Sharing did not open. Use Save picture instead.');
      return false;
    }
  }
  downloadBlobFile(filename, blob);
  if (preparedPeriodStart) markPreparedStatementHandled(preparedPeriodStart, 'email_opened');
  const recipient = state.member.role === 'owner' ? currentUser?.email || '' : '';
  const draftBody = 'Your simple Our DHAN summary picture was saved on this device. Attach the PNG picture to this draft, then send it to yourself.';
  location.href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(`Our DHAN · ${label} summary`)}&body=${encodeURIComponent(draftBody)}`;
  toast('Summary picture saved · email draft opened');
  return true;
}

async function downloadStatementSummary(range, preparedPeriodStart = '') {
  try {
    const blob = await statementSummaryBlob(range);
    downloadBlobFile(statementSummaryFilename(range), blob);
    if (preparedPeriodStart) markPreparedStatementHandled(preparedPeriodStart, 'picture_downloaded');
    toast('Simple summary picture saved ✓');
  } catch (_error) { toast('The summary picture could not be created. Your records are safe.'); }
}

function shareGeneratedStatement() { return shareStatementSummary(reportRange()); }

function preparedStatementFor(periodStart = '') {
  const item = pendingStatementEmails().find(entry => entry.periodStart === periodStart)
    || (!periodStart ? latestPreparedStatement() : null);
  const range = item ? statementItemRange(item) : previousMonthRangeForDate(today());
  return { item, range, statement: statementCsvPackage(range) };
}

function markPreparedStatementHandled(periodStart, action) {
  const items = pendingStatementEmails();
  const item = items.find(entry => entry.periodStart === periodStart);
  if (!item) return;
  item.handledAt = new Date().toISOString();
  item.lastAction = action;
  savePendingStatementEmails(items);
  renderStatementEmailSettings();
}

function preparedStatementEmailText(range, totals) {
  const label = formatDate(range.from, { month: 'long', year: 'numeric' });
  return `Our DHAN · ${label}\n\nMoney received: ${baseMoney(totals.incomeUSD)}\nMoney spent: ${baseMoney(totals.spentUSD)}\nNet change: ${signedBaseMoney(totals.differenceUSD)}\n\nNet change means received minus spent; it is not the bank balance. The attached picture includes the daily graph, spending areas, 40–30–20–10 guide and one next action. Transfers and balance corrections are excluded.`;
}

function openPreparedMonthlyStatement(periodStart = '') {
  const prepared = preparedStatementFor(periodStart);
  const { range } = prepared;
  const label = formatDate(range.from, { month: 'long', year: 'numeric' });
  const model = statementSummaryModel(range);
  openModal(`${label} money story`, `<div class="statementGenerator preparedStatement">
    <p>Prepared automatically from your saved records. The easy summary is created on this device and no statement file is stored online.</p>
    ${statementSummaryHtml(model)}
    <div class="friendlyNote">Share sends the easy picture through your phone. The detailed CSV is optional and intended for backup or checking.</div>
    <div class="buttonRow statementShareActions"><button type="button" class="secondary" onclick="downloadPreparedMonthlyStatement('${range.from}')">Detailed CSV</button><button type="button" class="secondary" onclick="downloadPreparedMonthlySummary('${range.from}')">Save picture</button><button type="button" class="primary" onclick="sharePreparedMonthlyStatement('${range.from}')">Share simple summary</button></div>
  </div>`);
}

function downloadPreparedMonthlyStatement(periodStart) {
  const prepared = preparedStatementFor(periodStart);
  downloadStatementCsv(prepared.range);
  markPreparedStatementHandled(prepared.range.from, 'downloaded');
}

function downloadPreparedMonthlySummary(periodStart) {
  const prepared = preparedStatementFor(periodStart);
  return downloadStatementSummary(prepared.range, prepared.range.from);
}

async function sharePreparedMonthlyStatement(periodStart) {
  const prepared = preparedStatementFor(periodStart);
  return shareStatementSummary(prepared.range, prepared.range.from);
}

function timelineEvents() {
  const events = [];
  state.transactions.forEach(transaction => {
    const destination = accountName(transaction.toAccountId);
    events.push({
      date: transaction.date,
      group: 'money',
      kind: transaction.type,
      title: transaction.type === 'transfer' ? `Transfer to ${destination || 'account'}` : transaction.category,
      detail: transaction.type === 'transfer'
        ? `${money(transaction.amount, transaction.currency)} sent · ${money(transaction.toAmount, state.accounts.find(a => a.id === transaction.toAccountId)?.currency || transaction.currency)} received`
        : `${transaction.type === 'income' ? '+' : '−'} ${money(transaction.amount, transaction.currency)} · ${transaction.paidBy}`,
      id: transaction.id,
      action: 'transaction'
    });
    if (transaction.debtId && transaction.debtPrincipal) {
      const debt = state.debts.find(item => item.id === transaction.debtId);
      events.push({ date: transaction.date, group: 'wins', kind: 'win', title: `${debt?.name || 'Debt'} reduced`, detail: `${money(transaction.debtPrincipal, debt?.currency || transaction.currency)} principal cleared` });
    }
  });
  state.accounts.forEach(account => events.push({ date: account.openingDate, group: 'money', kind: 'account', title: `${account.name} tracking started`, detail: `Opening balance ${money(account.openingBalance, account.currency)}` }));
  state.assets.forEach(asset => asset.createdAt && events.push({ date: asset.createdAt.slice(0, 10), group: 'money', kind: 'asset', title: `${asset.name} added`, detail: `Asset · ${baseMoney(assetUSD(asset))}` }));
  state.debts.forEach(debt => {
    if (debt.createdAt) events.push({ date: debt.createdAt.slice(0, 10), group: 'plans', kind: 'debt', title: `${debt.name} added`, detail: `${money(debt.remaining, debt.currency)} remaining` });
    if (debt.due && debt.active !== false) events.push({ date: debt.due, group: 'plans', kind: 'debt', title: `${debt.name} target date`, detail: `${money(debt.remaining, debt.currency)} remaining` });
  });
  state.goals.forEach(goal => {
    if (goal.createdAt) events.push({ date: goal.createdAt.slice(0, 10), group: 'plans', kind: 'goal', title: `${goal.name} goal added`, detail: `${money(goal.saved, goal.currency)} saved` });
    if (goal.due && goal.active !== false) events.push({ date: goal.due, group: 'plans', kind: 'goal', title: `${goal.name} target date`, detail: `Goal ${money(goal.target, goal.currency)}` });
  });
  state.contributions.forEach(contribution => {
    const goal = state.goals.find(item => item.id === contribution.goalId);
    events.push({ date: contribution.date, group: 'wins', kind: 'win', title: `${goal?.name || 'Goal'} grew`, detail: `+ ${money(contribution.amount, contribution.currency)} reserved` });
  });
  state.sinkingFunds.forEach(fund => {
    if (fund.createdAt) events.push({ date: fund.createdAt.slice(0, 10), group: 'plans', kind: 'goal', title: `${fund.name} fund added`, detail: `${money(fund.target, fund.currency)} target` });
    if (fund.due && fund.active !== false) events.push({ date: fund.due, group: 'plans', kind: 'goal', title: `${fund.name} needed`, detail: `${money(fund.saved, fund.currency)} of ${money(fund.target, fund.currency)} ready` });
  });
  state.weeklyReviews.forEach(review => events.push({ date: review.completedAt?.slice(0, 10) || review.weekStart, group: 'wins', kind: 'win', title: 'Weekly money date complete', detail: review.nextAction || review.win || 'Reviewed together' }));
  state.recurring.filter(item => item.active !== false).forEach(item => events.push({ date: `${monthKey()}-${String(Math.min(item.day, new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate())).padStart(2, '0')}`, group: 'plans', kind: 'recurring', title: item.name, detail: `Monthly ${item.kind} · ${money(item.amount, item.currency)}` }));
  const budgetUSD = Object.values(state.budgets).reduce((sum, budget) => sum + usd(budget.amount, budget.currency), 0);
  if (budgetUSD > 0) events.push({ date: monthStart(), group: 'plans', kind: 'budget', title: 'Monthly category plan', detail: baseMoney(budgetUSD) });
  state.snapshots.forEach(snapshot => events.push({ date: snapshot.date, group: 'wins', kind: 'snapshot', title: 'Net worth check-in', detail: baseMoney(snapshot.netWorthUSD) }));
  state.checkups.forEach(checkup => {
    if (checkup.balancesCheckedAt) events.push({ date: checkup.balancesCheckedAt.slice(0, 10), group: 'wins', kind: 'win', title: 'Monthly money check complete', detail: `${checkup.accountCount} account${checkup.accountCount === 1 ? '' : 's'} confirmed${checkup.note ? ` · ${checkup.note}` : ''}` });
    if (checkup.closedAt) events.push({ date: checkup.closedAt.slice(0, 10), group: 'wins', kind: 'win', title: `${formatDate(checkup.month, { month: 'long' })} closed together`, detail: checkup.focus ? `Next focus · ${checkup.focus}` : 'Month reviewed' });
  });
  const now = today();
  return events.filter(event => event.date && (timelineFilter === 'all' || event.group === timelineFilter)).sort((a, b) => {
    const aFuture = a.date > now;
    const bFuture = b.date > now;
    if (aFuture !== bFuture) return aFuture ? -1 : 1;
    return aFuture ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
  });
}

function timelineHtml() {
  const events = timelineEvents();
  if (!events.length) return '<div class="card hint">Nothing in this view yet. Your actions and plans will appear automatically.</div>';
  return events.slice(0, 150).map(event => `<div class="timelineItem">
    <div class="timelineDot ${event.kind}"></div><div class="timelineBody">
      <div class="timelineDate">${esc(formatDate(event.date))}${event.date > today() ? ' · upcoming' : ''}</div>
      <div class="timelineTitle">${esc(event.title)}</div><div class="meta">${esc(event.detail)}</div>
      ${event.action === 'transaction' ? `<div class="cardActions"><button class="linkBtn" onclick="editTransaction('${event.id}')">Edit</button><button class="dangerLink" onclick="deleteTransaction('${event.id}')">Delete</button></div>` : ''}
    </div></div>`).join('');
}

function setTimelineFilter(filter) {
  timelineFilter = filter;
  render();
}

function currentWeeklyReview() { return state.weeklyReviews.find(review => review.weekStart === weekStart()); }

function moneyDateHtml(metrics) {
  const start = weekStart();
  const review = currentWeeklyReview();
  const weekTx = state.transactions.filter(transaction => transaction.date >= start && transaction.date <= today() && transaction.type !== 'transfer' && transaction.category !== 'Balance adjustment');
  const income = weekTx.filter(transaction => transaction.type === 'income').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const spent = weekTx.filter(transaction => transaction.type === 'expense').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const nextBill = recurringOccurrences(today(), addDays(today(), 14), item => item.kind === 'expense').sort((a, b) => a.date.localeCompare(b.date))[0];
  const goal = activeGoals().sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))[0];
  const previous = previousMonthAllocation();
  const previousHasRecords = previous.transactions.length > 0;
  const previousNegative = previous.balanceUSD < -.005;
  const previousAmount = !previousHasRecords ? 'Not recorded'
    : previousNegative ? `− ${baseMoney(Math.abs(previous.balanceUSD))}`
      : `${previous.balanceUSD > .005 ? '+ ' : ''}${baseMoney(Math.abs(previous.balanceUSD))}`;
  const action = metrics.cashUSD < 0 ? 'Correct account balances and pause optional spending.'
    : nextBill ? `Keep ${money(nextBill.item.amount, nextBill.item.currency)} ready for ${nextBill.item.name}.`
      : activeSinkingFunds().some(fund => fund.lastReservedMonth !== monthStart()) ? 'Make this month’s first sinking-fund set-aside.'
        : activeDebts().some(debt => debt.remaining > 0) ? 'Record the next debt payment when it leaves the bank.'
          : 'Choose one small amount to move toward your nearest goal.';
  return `<div class="moneyDateTop"><div><div class="eyebrow">5-MINUTE MONEY DATE</div><h2>${review ? 'Reviewed together ✓' : 'One calm check-in'}</h2><p>${review ? `This week’s action: ${esc(review.nextAction || action)}` : 'Look at the facts, celebrate one win, and agree on one action.'}</p></div><div class="coupleMark">D<span>♥</span>S</div></div>
    <div class="moneyDateStats"><div><span>Came in</span><b>${baseMoney(income)}</b></div><div><span>Went out</span><b>${baseMoney(spent)}</b></div><div><span>Net worth</span><b>${baseMoney(metrics.netWorthUSD)}</b></div>${goal ? `<div><span>${esc(goal.name)}</span><b>${Math.round(goal.saved / Math.max(.01, goal.target) * 100)}%</b></div>` : '<div><span>Goals</span><b>Start one</b></div>'}</div>
    <button class="moneyDateRollover${previousNegative ? ' short' : ''}" type="button" onclick="openStatementFor('previous')"><span>Balance from previous month</span><b>${previousAmount}</b><small>${previousHasRecords ? previous.balanceUSD > .005 ? 'Tap to decide how to grow it' : previousNegative ? 'Tap to learn and reset gently' : 'Tap to create the next small win' : `Tap to review ${esc(previous.label)}`}</small><i aria-hidden="true">›</i></button>
    <div class="moneyDateAction"><span>Suggested action</span><b>${esc(action)}</b></div>
    <button class="${review ? 'secondary' : 'primary'} wide" onclick="openMoneyDate()">${review ? 'Update this week' : 'Review together'}</button>`;
}

function calendarEventsFor(month) {
  const events = [];
  const start = `${month}-01`;
  const end = monthlyDate(start, 31);
  state.recurring.filter(item => item.active !== false).forEach(item => events.push({ date: monthlyDate(start, item.day), type: item.kind, title: item.name, amount: money(item.amount, item.currency) }));
  activeDebts().filter(debt => debt.paymentDay && debt.minimum > 0).forEach(debt => {
    const alreadyListed = state.recurring.some(item => item.active !== false && item.kind === 'expense' && item.category === 'Debt' && Number(item.day) === Number(debt.paymentDay) && Math.abs(usd(item.amount, item.currency) - usd(debt.minimum, debt.currency)) < .01);
    if (!alreadyListed) events.push({ date: monthlyDate(start, debt.paymentDay), type: 'debt', title: debt.name, amount: money(debt.minimum, debt.currency) });
  });
  activeGoals().filter(goal => goal.due >= start && goal.due <= end).forEach(goal => events.push({ date: goal.due, type: 'goal', title: goal.name, amount: money(goal.target, goal.currency) }));
  activeSinkingFunds().filter(fund => fund.due >= start && fund.due <= end).forEach(fund => events.push({ date: fund.due, type: 'fund', title: fund.name, amount: money(fund.target, fund.currency) }));
  const payday = Number(state.settings.paydayDay);
  if (payday) events.push({ date: monthlyDate(start, payday), type: 'income', title: 'Expected payday', amount: '' });
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

function calendarHtml(month) {
  const first = dateObject(`${month}-01`);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const events = calendarEventsFor(month);
  const cells = Array.from({ length: offset }, () => '<div class="calendarDay empty"></div>');
  for (let day = 1; day <= days; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const dayEvents = events.filter(event => event.date === date);
    cells.push(`<div class="calendarDay${date === today() ? ' today' : ''}${dayEvents.length ? ' hasEvent' : ''}"><b>${day}</b><div>${dayEvents.slice(0, 3).map(event => `<i class="${event.type}" title="${esc(event.title)}"></i>`).join('')}</div></div>`);
  }
  return `<div class="calendarWeek"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div><div class="calendarGrid">${cells.join('')}</div>`;
}

function moveCalendar(direction) {
  if (!calendarMonth) calendarMonth = monthKey();
  calendarMonth = monthKey(addMonths(`${calendarMonth}-01`, direction));
  render();
}

function runwayHtml(metrics) {
  const essentials = Object.entries(state.budgets).filter(([category]) => ESSENTIAL_CATEGORIES.includes(category)).reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0)
    || state.recurring.filter(item => item.active !== false && item.kind === 'expense' && ESSENTIAL_CATEGORIES.includes(item.category)).reduce((sum, item) => sum + usd(item.amount, item.currency), 0);
  if (!(essentials > 0)) return '<div class="friendlyEmpty"><b>Add essential category limits first</b><span>Housing, food, transport, bills and health are used to calculate your runway.</span><button class="secondary compact" onclick="showPage(\'plan\');openBudget()">Set essentials</button></div>';
  const protectedCash = Math.max(0, metrics.cashUSD - metrics.goalSavedUSD - metrics.sinkingSavedUSD);
  const scenarios = [
    ['Current free cash', protectedCash, 'cash'],
    ['If income falls 25%', Math.max(0, protectedCash + metrics.incomeUSD * .75), 'caution'],
    ['Unexpected cost', Math.max(0, protectedCash - usd(500, state.settings.base)), 'shock']
  ];
  const currentMonths = protectedCash / essentials;
  return `<div class="runwayTop"><div class="runwayGauge" style="--runway:${Math.min(100, currentMonths / 6 * 100)}%"><div><b>${currentMonths.toFixed(1)}</b><span>months</span></div></div><div><h3>${currentMonths >= 3 ? 'A useful cushion' : currentMonths >= 1 ? 'Build the next month' : 'Cash is tight'}</h3><p>Based on ${baseMoney(essentials)} of essentials each month. Goal and sinking-fund money stays protected.</p></div></div><div class="scenarioList">${scenarios.map(([label, cash, tone]) => `<div class="${tone}"><span>${label}</span><b>${(cash / essentials).toFixed(1)} months</b></div>`).join('')}</div><button class="secondary wide" onclick="openRunwayWhatIf()">Try another income drop or expense</button>`;
}

function monthCloseHtml(metrics) {
  const checkup = currentCheckup();
  const closed = Boolean(checkup?.closedAt);
  const priorKey = monthKey(addMonths(monthStart(), -1));
  const priorTx = state.transactions.filter(transaction => transaction.date.startsWith(priorKey) && transaction.type !== 'transfer' && transaction.category !== 'Balance adjustment');
  const priorSpent = priorTx.filter(transaction => transaction.type === 'expense').reduce((sum, transaction) => sum + usd(transaction.amount, transaction.currency), 0);
  const debtPaid = metrics.monthTx.filter(transaction => transaction.debtId).reduce((sum, transaction) => sum + usd(transaction.debtPrincipal || 0, transaction.currency), 0);
  const saved = state.contributions.filter(item => item.date.startsWith(monthKey())).reduce((sum, item) => sum + usd(item.amount, item.currency), 0);
  const comparison = priorSpent > 0 ? (metrics.spentUSD - priorSpent) / priorSpent * 100 : null;
  return `<div class="closeTop"><div><h3>${closed ? `${formatDate(monthStart(), { month: 'long' })} closed ✓` : 'Finish with clean numbers'}</h3><p>${closed ? `Next focus: ${esc(checkup.focus || 'Keep the plan simple.')}` : 'Review the month without blame. Keep one lesson and one next step.'}</p></div><span class="closeSeal">${closed ? '✓' : monthKey().slice(5)}</span></div><div class="closeStats"><div><span>Spent</span><b>${baseMoney(metrics.spentUSD)}</b><small>${comparison == null ? 'First comparison month' : `${Math.abs(comparison).toFixed(0)}% ${comparison <= 0 ? 'less' : 'more'} than last month`}</small></div><div><span>Debt cleared</span><b>${baseMoney(debtPaid)}</b><small>Principal this month</small></div><div><span>Goals added</span><b>${baseMoney(saved)}</b><small>Recorded contributions</small></div></div><div class="buttonRow">${checkup?.balancesCheckedAt ? '' : '<button class="secondary" onclick="openMonthlyCheckup()">Check balances first</button>'}<button class="primary" onclick="openMonthClose()">${closed ? 'Update focus' : 'Close this month'}</button></div>`;
}

function openMoneyDate() {
  const review = currentWeeklyReview();
  openModal('Our weekly money date', `<form id="moneyDateForm" class="form"><div class="friendlyNote">No blame and no long meeting. Agree on one win and one useful action for the next seven days.</div><label>What went well?<textarea id="moneyDateWin" maxlength="300" placeholder="We recorded our spending…">${esc(review?.win || '')}</textarea></label><label>Our one next action<textarea id="moneyDateAction" maxlength="300" required placeholder="Move money to the emergency goal…">${esc(review?.nextAction || '')}</textarea></label><button class="primary" type="submit">Reviewed together ✓</button></form>`);
  $('moneyDateForm').onsubmit = async event => {
    event.preventDefault();
    const item = { id: review?.id || crypto.randomUUID(), weekStart: weekStart(), reviewedBy: currentUser.id, win: $('moneyDateWin').value.trim(), nextAction: $('moneyDateAction').value.trim(), completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const index = state.weeklyReviews.findIndex(existing => existing.id === item.id);
    if (index >= 0) state.weeklyReviews[index] = item; else state.weeklyReviews.push(item);
    await saveOperation({ action: 'moneyDate', row: { id: item.id, household_id: householdId, week_start: item.weekStart, reviewed_by: currentUser.id, win: item.win || null, next_action: item.nextAction, completed_at: item.completedAt, updated_at: item.updatedAt } }, { message: 'Weekly money date complete ✓', celebrate: true });
  };
}

function openRunwayWhatIf() {
  openModal('Emergency what-if', `<div class="form"><label>Monthly income reduction (%)<input id="runwayDrop" type="range" min="0" max="100" step="5" value="25"><span id="runwayDropLabel" class="rangeLabel">25%</span></label><label>Unexpected expense (${esc(state.settings.base)})<input id="runwayExpense" type="number" min="0" step="50" value="500"></label><div id="runwayResult" class="friendlyNote"></div><button class="primary" onclick="closeModal()">Done</button></div>`);
  const update = () => {
    const metrics = moneyMetrics();
    const essentials = Object.entries(state.budgets).filter(([category]) => ESSENTIAL_CATEGORIES.includes(category)).reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0);
    const drop = +$('runwayDrop').value;
    const cash = Math.max(0, metrics.cashUSD - metrics.goalSavedUSD - metrics.sinkingSavedUSD - usd(+$('runwayExpense').value || 0, state.settings.base));
    const monthlyGap = Math.max(0, essentials - metrics.incomeUSD * (1 - drop / 100));
    const months = monthlyGap > 0 ? cash / monthlyGap : Infinity;
    $('runwayDropLabel').textContent = `${drop}%`;
    $('runwayResult').innerHTML = monthlyGap <= 0 ? 'Reduced income still covers the current essential plan.' : `Free cash could cover the monthly shortfall for <b>${months.toFixed(1)} months</b>.`;
  };
  $('runwayDrop').oninput = update; $('runwayExpense').oninput = update; update();
}

function openMonthClose() {
  const existing = currentCheckup();
  openModal('Close the month', `<form id="monthCloseForm" class="form"><div class="friendlyNote">Closing a month does not lock or delete anything. It simply saves your lesson and next focus.</div><label>What should we remember?<textarea id="monthCloseNote" maxlength="300" placeholder="We spent less on takeaways…">${esc(existing?.note || '')}</textarea></label><label>One focus for next month<textarea id="monthCloseFocus" maxlength="300" required placeholder="Build the car repair fund…">${esc(existing?.focus || '')}</textarea></label><button class="primary" type="submit">Close this month ✓</button></form>`);
  $('monthCloseForm').onsubmit = async event => {
    event.preventDefault();
    const item = { id: existing?.id || crypto.randomUUID(), month: monthStart(), accountCount: existing?.accountCount || 0, adjustmentUSD: existing?.adjustmentUSD || 0, note: $('monthCloseNote').value.trim(), focus: $('monthCloseFocus').value.trim(), closedAt: new Date().toISOString(), balancesCheckedAt: existing?.balancesCheckedAt || '', completedBy: currentUser.id, completedAt: existing?.completedAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
    const index = state.checkups.findIndex(checkup => checkup.id === item.id);
    if (index >= 0) state.checkups[index] = item; else state.checkups.push(item);
    await saveOperation({ action: 'checkup', row: { id: item.id, household_id: householdId, month: item.month, completed_by: currentUser.id, account_count: item.accountCount, adjustment_total_usd: item.adjustmentUSD, note: item.note || null, focus: item.focus, closed_at: item.closedAt, balances_checked_at: item.balancesCheckedAt || null, completed_at: item.completedAt, updated_at: item.updatedAt } }, { message: 'Month closed together ✓', celebrate: true });
  };
}

function sinkingFundRow(fund) {
  return { id: fund.id, household_id: householdId, created_by: currentUser.id, name: fund.name, target_amount: fund.target, saved_amount: fund.saved, currency: fund.currency, due_date: fund.due || null, last_reserved_month: fund.lastReservedMonth || null, note: fund.note || null, active: fund.active !== false, updated_at: new Date().toISOString() };
}

function openSinkingFundForm(id = null) {
  const fund = id ? state.sinkingFunds.find(item => item.id === id) : null;
  openModal(fund ? 'Edit sinking fund' : 'Add sinking fund', `<form id="sinkingFundForm" class="form"><div class="friendlyNote">Use this for expected costs such as annual insurance, travel, gifts, repairs or medical expenses—not long-term dreams already tracked in Goals.</div><label>Name<input id="fundName" required maxlength="100" value="${esc(fund?.name || '')}" placeholder="Annual insurance"></label><div class="fieldRow"><label>Target amount<input id="fundTarget" type="number" min="0.01" step="0.01" required value="${fund?.target ?? ''}"></label><label>Currency<select id="fundCurrency">${currencyOptions(fund?.currency || state.settings.lastCurrency)}</select></label></div><label>Already set aside<input id="fundSaved" type="number" min="0" step="0.01" required value="${fund?.saved ?? 0}"></label><label>Needed by<input id="fundDue" type="date" min="${today()}" value="${fund?.due || ''}"></label><label>Note<input id="fundNote" maxlength="300" value="${esc(fund?.note || '')}" placeholder="Optional"></label><button class="primary" type="submit">Save sinking fund</button></form>`);
  $('sinkingFundForm').onsubmit = async event => {
    event.preventDefault();
    const item = { id: fund?.id || crypto.randomUUID(), name: $('fundName').value.trim(), target: +$('fundTarget').value, saved: +$('fundSaved').value || 0, currency: $('fundCurrency').value, due: $('fundDue').value, lastReservedMonth: fund?.lastReservedMonth || '', note: $('fundNote').value.trim(), active: true, createdAt: fund?.createdAt || new Date().toISOString() };
    if (item.saved > item.target) item.saved = item.target;
    rememberCurrency(item.currency);
    const index = state.sinkingFunds.findIndex(existing => existing.id === item.id);
    if (index >= 0) state.sinkingFunds[index] = item; else state.sinkingFunds.push(item);
    await saveOperation({ action: 'upsert', table: 'sinking_funds', row: sinkingFundRow(item) }, { message: 'Sinking fund saved ✓' });
  };
}

async function reserveSinkingFund(id) {
  const fund = state.sinkingFunds.find(item => item.id === id);
  if (!fund || fund.lastReservedMonth === monthStart()) return;
  const amountUSD = Math.min(sinkingMonthlyNeedUSD(fund), usd(fund.target - fund.saved, fund.currency));
  fund.saved = Math.min(fund.target, fund.saved + fromUSD(amountUSD, fund.currency));
  fund.lastReservedMonth = monthStart();
  await saveOperation({ action: 'upsert', table: 'sinking_funds', row: sinkingFundRow(fund) }, { close: false, message: `${fund.name} set-aside recorded ✓`, celebrate: fund.saved + .005 >= fund.target });
}

async function archiveSinkingFund(id) {
  const fund = state.sinkingFunds.find(item => item.id === id);
  if (!fund || !confirm(`Archive ${fund.name}? Its saved history will remain in backups.`)) return;
  fund.active = false;
  await saveOperation({ action: 'upsert', table: 'sinking_funds', row: sinkingFundRow(fund) }, { close: false, message: 'Sinking fund archived' });
}

function render() {
  if (!$('app')) return;
  const metrics = moneyMetrics();
  const buckets = allocationBuckets(metrics);
  const safe = safeSpendPlan(metrics, buckets);
  const name = state.member.displayName || 'there';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  $('greeting').textContent = `Our DHAN · ${name}`;
  $('todayDate').textContent = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  $('todayHello').textContent = `${greeting}, ${name}`;
  $('trackingBadge').textContent = pending().length ? 'Saving offline' : 'Together ✓';
  $('trackingBadge').className = `statusBadge${pending().length ? ' warn' : ''}`;
  const freshStart = $('freshStartBanner');
  const showFreshStart = !!state.settings.startDate && (today() < state.settings.startDate || (!state.accounts.length && !state.transactions.length));
  freshStart.classList.toggle('hidden', !showFreshStart);
  if (showFreshStart) freshStart.innerHTML = `<b>Fresh start · ${esc(formatDate(state.settings.startDate, { day: 'numeric', month: 'long', year: 'numeric' }))}</b><span>Add each real bank, cash and wallet opening balance first. Opening balances are not income.</span>`;

  $('safeToday').textContent = safe.ready ? baseMoney(safe.dailyUSD) : 'Not ready yet';
  $('safeWeek').textContent = safe.ready ? baseMoney(safe.weeklyUSD) : '—';
  $('nextPayday').textContent = safe.payday ? formatDate(safe.payday.date, { day: 'numeric', month: 'short' }) : 'Not set';
  $('safeProtected').textContent = safe.ready ? baseMoney(safe.protectedUSD) : '—';
  $('safeBuffer').textContent = safe.ready ? baseMoney(safe.bufferUSD) : '—';
  $('safeMessage').textContent = safe.ready
    ? safe.shortfallUSD > .005
      ? `Pause optional spending for now. Protected commitments are ${baseMoney(safe.shortfallUSD)} above free cash.`
      : safe.remainingUSD + .005 < safe.wantsRemainingUSD
        ? `Your real available cash—not only the 10% allowance—sets this safer limit until payday.`
        : `${baseMoney(safe.remainingUSD)} of the 10% wants allowance is safely available until payday.`
    : metrics.incomeUSD > 0 ? 'Set the salary day in Settings to calculate a safe daily fun amount.' : 'Add salary and set the salary day to calculate this safely.';
  $('todayCash').textContent = baseMoney(metrics.cashUSD);
  $('todayReserved').textContent = baseMoney(metrics.goalSavedUSD + metrics.sinkingSavedUSD);
  $('todaySurplus').textContent = baseMoney(metrics.surplusUSD);
  $('todayMoneyHighlight').innerHTML = todayMoneyHighlightHtml(metrics);
  $('todayAllocation').innerHTML = buckets.map(bucket => `<div class="bucket ${bucket.key}"><span>${bucket.pct}% ${esc(bucket.label)}</span><b>${baseMoney(bucket.target)}</b><small>${baseMoney(bucket.actual)} used</small></div>`).join('');
  $('monthlyCheckupCard').innerHTML = monthlyCheckupHtml();

  const currentRecurringMonth = monthStart();
  const dueItems = state.recurring.filter(item => item.active !== false).sort((a, b) => a.day - b.day);
  const currentMonthLastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  $('dueList').innerHTML = dueItems.length ? dueItems.map(item => {
    const done = state.transactions.some(t => t.recurringItemId === item.id && t.recurringMonth === currentRecurringMonth);
    const dueDate = `${monthKey()}-${String(Math.min(item.day, currentMonthLastDay)).padStart(2, '0')}`;
    return `<div class="dueItem${done ? ' done' : ''}"><div class="dueIcon">${done ? '✓' : item.kind === 'income' ? '↑' : '○'}</div><div class="dueBody"><b>${esc(item.name)}</b><span>${money(item.amount, item.currency)} · due ${formatDate(dueDate, { day: 'numeric', month: 'short' })}</span></div><button ${done ? 'disabled' : `onclick="confirmRecurring('${item.id}')"`}>${done ? 'Done' : 'Confirm'}</button></div>`;
  }).join('') : '<div class="card friendlyEmpty"><b>No monthly checklist yet</b><span>Add salary, rent or bills once, then confirm them each month.</span><button class="secondary compact" onclick="openRecurringForm()">＋ Add regular item</button></div>';

  const sortedTransactions = [...state.transactions].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  $('recentList').innerHTML = sortedTransactions.length ? sortedTransactions.slice(0, 6).map(t => transactionHtml(t)).join('') : '<div class="hint" style="padding:16px 0">No activity yet. Add salary or a spend to begin.</div>';

  $('netWorth').textContent = baseMoney(metrics.netWorthUSD);
  $('moneyCash').textContent = baseMoney(metrics.cashUSD);
  $('moneyAssets').textContent = baseMoney(metrics.assetsUSD);
  $('moneyDebt').textContent = baseMoney(metrics.debtUSD);
  $('moneySpendable').textContent = baseMoney(metrics.spendableUSD);
  $('netWorthMood').textContent = metrics.netWorthUSD < 0 ? '🧗' : metrics.debtUSD > 0 ? '🌱' : '🌳';
  $('wealthMessage').textContent = metrics.netWorthUSD < 0
    ? 'Every principal payment lifts this number. You are moving, not stuck.'
    : metrics.debtUSD > 0 ? 'Your assets are growing while you work toward debt freedom.'
      : metrics.netWorthUSD > 0 ? 'You are building real momentum together.' : 'Add your real balances to see your starting point.';
  $('actualChartButton').classList.toggle('active', wealthChartMode === 'actual');
  $('projectionChartButton').classList.toggle('active', wealthChartMode === 'projection');
  $('wealthChart').innerHTML = wealthChartMode === 'actual' ? actualChartHtml(metrics) : projectionChartHtml(metrics);
  renderMoneyCheck();

  const accountCards = activeAccounts().map(account => {
    const native = accountBalanceNative(account);
    const converted = account.currency === state.settings.base ? '' : baseMoney(usd(native, account.currency));
    return `<div class="accountCard"><div class="cardTop"><div><span class="accountBadge">${esc(accountTypeLabel(account.type))}</span><h3>${esc(account.name)}</h3><div class="meta">Since ${esc(account.openingDate)}${account.notes ? ` · ${esc(account.notes)}` : ''}</div></div><div class="value">${money(native, account.currency)}${converted ? `<div class="meta">${converted}</div>` : ''}</div></div><div class="cardActions"><button class="linkBtn" onclick="openAccountStatement('${account.id}')">Statement</button><button class="linkBtn" onclick="reconcileAccount('${account.id}')">Correct balance</button><button class="linkBtn" onclick="openAccountForm('${account.id}')">Edit</button><button class="dangerLink" onclick="archiveAccount('${account.id}')">Archive</button></div></div>`;
  });
  if (Math.abs(metrics.unassignedCashUSD) > .005 || state.transactions.some(t => !t.accountId && t.type !== 'transfer')) {
    const count = state.transactions.filter(t => !t.accountId && t.type !== 'transfer').length;
    accountCards.push(`<div class="accountCard unassigned"><div class="cardTop"><div><span class="accountBadge">Not linked</span><h3>Older entries</h3><div class="meta">${count} record${count === 1 ? '' : 's'} without an account. They still count in Money available.</div></div><div class="value">${baseMoney(metrics.unassignedCashUSD)}</div></div></div>`);
  }
  $('accountList').innerHTML = accountCards.length ? accountCards.join('') : '<div class="card friendlyEmpty"><b>Start with the bank</b><span>Add today’s real balance, then choose this account for salary and spending.</span><button class="secondary compact" onclick="openAccountForm()">＋ Add account</button></div>';

  $('assetTotal').textContent = baseMoney(metrics.assetsUSD);
  $('marketStrip').innerHTML = ['XAU', 'XAG', 'BTC', 'ETH'].map(symbol => {
    const price = state.prices[symbol];
    return `<div class="quote"><span>${symbol}${['XAU', 'XAG'].includes(symbol) ? ' / oz' : ''}</span><b>${price ? money(price.usd, 'USD') : '—'}</b></div>`;
  }).join('');
  $('assetList').innerHTML = state.assets.length ? state.assets.map(asset => {
    const value = assetUSD(asset);
    const missing = ['metal', 'crypto'].includes(asset.type) && !state.prices[asset.symbol];
    const performance = assetPerformance(asset);
    const changeText = performance.changeUSD == null
      ? 'Add purchase cost to see gain or loss'
      : `${performance.changeUSD > .005 ? 'Up' : performance.changeUSD < -.005 ? 'Down' : 'No change'} ${baseMoney(Math.abs(performance.changeUSD))}${performance.percent == null ? '' : ` · ${Math.abs(performance.percent).toFixed(1)}%`}`;
    const changeClass = performance.changeUSD > .005 ? 'good' : performance.changeUSD < -.005 ? 'bad' : '';
    return `<div class="assetCard"><div class="cardTop"><div><h3>${esc(asset.name)}</h3><div class="meta">${esc(marketLabel(asset))}${asset.notes ? ` · ${esc(asset.notes)}` : ''}</div><div class="meta assetCardChange ${changeClass}">${esc(changeText)}</div>${asset.type === 'cash' ? '<div class="meta legacyNote">Legacy cash asset: move this to Accounts when convenient.</div>' : ''}${missing ? '<div class="meta">Waiting for a live price; excluded from total for now.</div>' : ''}</div><div class="value">${baseMoney(value)}</div></div><div class="cardActions"><button class="linkBtn" onclick="openAssetForm('${asset.id}')">${performance.costKnown ? 'Edit' : 'Add purchase cost'}</button><button class="dangerLink" onclick="deleteAsset('${asset.id}')">Delete</button></div></div>`;
  }).join('') : '<div class="card hint">No other assets yet. Bank balances belong in Accounts above.</div>';
  const suggestions = buildSuggestions(metrics, buckets);
  $('moneySuggestions').innerHTML = suggestions.map(([title, body], index) => `<div class="adviceCard"><span class="adviceNumber">${index + 1}</span><div><h3>${esc(title)}</h3><p>${esc(body)}</p></div></div>`).join('');

  $('planIncome').textContent = metrics.incomeUSD > 0 ? `${baseMoney(metrics.incomeUSD)} income` : 'Add salary';
  $('planIncome').className = `statusBadge${metrics.incomeUSD > 0 ? '' : ' warn'}`;
  $('planAllocation').innerHTML = buckets.map(bucket => `<div class="allocationItem ${bucket.key}"><div class="allocationHeading"><span class="allocationColor"></span><b>${bucket.pct}% ${esc(bucket.label)}</b></div><div class="allocationTarget">${baseMoney(bucket.target)}</div><div class="allocationActual">Used ${baseMoney(bucket.actual)}</div></div>`).join('');
  $('paydayAssistant').innerHTML = paydayAssistantHtml(metrics, buckets);
  $('previousMonthPlan').innerHTML = previousMonthPlanHtml();

  const essentialsBudgetUSD = Object.entries(state.budgets).filter(([category]) => ESSENTIAL_CATEGORIES.includes(category)).reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0);
  const emergencyThreeUSD = essentialsBudgetUSD * 3;
  const emergencySixUSD = essentialsBudgetUSD * 6;
  const emergencyGoal = activeGoals().find(goal => /emergency/i.test(goal.name));
  const emergencySavedUSD = emergencyGoal ? usd(emergencyGoal.saved, emergencyGoal.currency) : 0;
  $('emergencyFundCard').innerHTML = `<div class="emergencyTop"><div class="emergencyIcon">☂️</div><div><h3>Emergency fund</h3><p>Based on essential category limits of ${baseMoney(essentialsBudgetUSD)} a month. Start with 3 months, then grow toward 6.</p></div></div><div class="emergencyNumbers"><div><span>First target · 3 months</span><b>${baseMoney(emergencyThreeUSD)}</b></div><div><span>Strong target · 6 months</span><b>${baseMoney(emergencySixUSD)}</b></div></div><div class="progress" style="margin-top:11px"><i style="width:${Math.min(100, emergencySavedUSD / Math.max(.01, emergencyThreeUSD) * 100)}%"></i></div><div class="cardActions" style="margin-top:10px">${emergencyGoal ? `<button class="linkBtn" onclick="openGoalContribution('${emergencyGoal.id}')">＋ Add saving</button>` : `<button class="linkBtn" onclick="createEmergencyGoal()">Create this goal</button>`}</div>`;

  const debtPlan = simulateDebtPlan(metrics.incomeUSD);
  document.querySelectorAll('#debtStrategyTabs button').forEach(button => button.classList.toggle('active', button.dataset.strategy === state.settings.debtStrategy));
  $('debtPlanSummary').innerHTML = debtPlanSummaryHtml(debtPlan);
  const debts = activeDebts().filter(debt => debt.active !== false || debt.remaining > 0);
  $('debtList').innerHTML = debts.length ? debts.map(debt => {
    const progress = Math.max(0, Math.min(100, (1 - debt.remaining / Math.max(debt.original, .01)) * 100));
    const payoffMonth = debtPlan.paidOffAt[debt.id];
    const allocation = debtPlan.firstAllocations.find(item => item.id === debt.id)?.amountUSD || 0;
    const estimateText = debt.remaining <= .005 ? 'Cleared' : payoffMonth ? `${payoffDateLabel(payoffMonth)} · ${baseMoney(allocation)} suggested this month` : !Number.isFinite(debtPlan.months) && debtPlan.monthlyBudgetUSD > 0 ? 'Current payment does not clear the growing interest' : 'Add salary or a minimum payment for an estimate';
    return `<div class="debtCard"><div class="cardTop"><div><h3>${esc(debt.name)}</h3><div class="meta">${money(debt.remaining, debt.currency)} left of ${money(debt.original, debt.currency)}${debt.apr ? ` · ${debt.apr}% APR` : ''}</div><div class="meta">${esc(estimateText)}</div></div><span class="pill${debt.remaining <= 0 ? '' : ' warn'}">${Math.round(progress)}% paid</span></div><div class="miniBar"><i style="width:${progress}%"></i></div><div class="cardActions">${debt.remaining > 0 ? `<button class="linkBtn" onclick="openDebtPayment('${debt.id}')">Make payment</button>` : ''}<button class="linkBtn" onclick="openDebtForm('${debt.id}')">Edit</button>${debt.remaining <= 0 ? `<button class="dangerLink" onclick="archiveDebt('${debt.id}')">Archive</button>` : ''}</div></div>`;
  }).join('') : '<div class="card friendlyEmpty"><b>No active debts</b><span>Add a balance to make a clear payoff plan.</span><button class="secondary compact" onclick="openDebtForm()">＋ Add debt</button></div>';

  const goals = activeGoals();
  $('goalList').innerHTML = goals.length ? goals.map(goal => {
    const progress = Math.max(0, Math.min(100, goal.saved / Math.max(goal.target, .01) * 100));
    const latest = state.contributions.filter(c => c.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date))[0];
    return `<div class="goalCard"><div class="cardTop"><div><h3>${esc(goal.name)}</h3><div class="meta">${money(goal.saved, goal.currency)} of ${money(goal.target, goal.currency)}${goal.due ? ` · target ${formatDate(goal.due)}` : ''}</div>${latest ? `<div class="meta">Last added ${money(latest.amount, latest.currency)} on ${formatDate(latest.date)}</div>` : ''}</div><span class="pill">${Math.round(progress)}%</span></div><div class="miniBar"><i style="width:${progress}%"></i></div><div class="cardActions"><button class="linkBtn" onclick="openGoalContribution('${goal.id}')">＋ Add saving</button><button class="linkBtn" onclick="openGoalHistory('${goal.id}')">History</button><button class="linkBtn" onclick="openGoalForm('${goal.id}')">Edit</button><button class="dangerLink" onclick="archiveGoal('${goal.id}')">Archive</button></div></div>`;
  }).join('') : '<div class="card friendlyEmpty"><b>No active goals</b><span>Add one clear target and celebrate every contribution.</span><button class="secondary compact" onclick="openGoalForm()">＋ Add goal</button></div>';

  const funds = state.sinkingFunds.filter(fund => fund.active !== false);
  const monthlyFundNeedUSD = activeSinkingFunds().reduce((sum, fund) => sum + sinkingMonthlyNeedUSD(fund), 0);
  $('sinkingFundSummary').innerHTML = funds.length ? `<div><span>Set aside each month</span><b>${baseMoney(monthlyFundNeedUSD)}</b></div><div><span>Already protected</span><b>${baseMoney(metrics.sinkingSavedUSD)}</b></div>` : '';
  $('sinkingFundList').innerHTML = funds.length ? funds.map(fund => {
    const progress = Math.max(0, Math.min(100, fund.saved / Math.max(.01, fund.target) * 100));
    const monthly = sinkingMonthlyNeedUSD(fund);
    const reserved = fund.lastReservedMonth === monthStart();
    return `<div class="fundCard"><div class="cardTop"><div><h3>${esc(fund.name)}</h3><div class="meta">${money(fund.saved, fund.currency)} of ${money(fund.target, fund.currency)}${fund.due ? ` · needed ${formatDate(fund.due)}` : ''}</div><div class="meta">${fund.saved + .005 >= fund.target ? 'Fully prepared' : `${baseMoney(monthly)} a month keeps this on track`}</div></div><span class="pill${reserved ? '' : ' warn'}">${reserved ? 'Set aside ✓' : `${Math.round(progress)}%`}</span></div><div class="miniBar"><i style="width:${progress}%"></i></div><div class="cardActions">${!reserved && fund.saved + .005 < fund.target ? `<button class="linkBtn" onclick="reserveSinkingFund('${fund.id}')">Reserve ${baseMoney(monthly)}</button>` : ''}<button class="linkBtn" onclick="openSinkingFundForm('${fund.id}')">Edit</button><button class="dangerLink" onclick="archiveSinkingFund('${fund.id}')">Archive</button></div></div>`;
  }).join('') : '<div class="card friendlyEmpty"><b>Turn future surprises into small monthly amounts</b><span>Start with one predictable cost such as insurance, travel or repairs.</span><button class="secondary compact" onclick="openSinkingFundForm()">＋ Add sinking fund</button></div>';

  $('budgetList').innerHTML = Object.keys(state.budgets).length ? Object.entries(state.budgets).map(([category, budget]) => {
    const spent = metrics.monthTx.filter(t => t.type === 'expense' && t.category === category).reduce((sum, t) => sum + usd(t.amount, t.currency), 0);
    const limit = usd(budget.amount, budget.currency);
    const ratio = Math.min(100, spent / Math.max(.01, limit) * 100);
    return `<div class="goalCard"><div class="cardTop"><div><h3>${esc(category)}</h3><div class="meta">${baseMoney(spent)} spent of ${baseMoney(limit)}</div></div><span class="pill${spent > limit ? ' danger' : ''}">${Math.round(ratio)}%</span></div><div class="miniBar"><i style="width:${ratio}%"></i></div></div>`;
  }).join('') : '<div class="card hint">No category budget yet.</div>';

  const recurringItems = state.recurring.filter(item => item.active !== false).sort((a, b) => a.day - b.day);
  $('recurringList').innerHTML = recurringItems.length ? recurringItems.map(item => `<div class="recurringCard"><div class="cardTop"><div><h3>${esc(item.name)}</h3><div class="meta">${item.kind === 'income' ? 'Income' : 'Expense'} · ${money(item.amount, item.currency)} · day ${item.day}${item.accountId ? ` · ${esc(accountName(item.accountId))}` : ''}</div></div><span class="pill">Monthly</span></div><div class="cardActions"><button class="linkBtn" onclick="openRecurringForm('${item.id}')">Edit</button><button class="dangerLink" onclick="archiveRecurring('${item.id}')">Archive</button></div></div>`).join('') : '<div class="card hint">No regular items yet.</div>';

  document.querySelectorAll('#cashflowTabs button').forEach(button => button.classList.toggle('active', Number(button.dataset.days) === cashflowDays));
  $('cashflowChart').innerHTML = cashflowChartHtml(cashflowForecast(cashflowDays));
  renderStatement();
  document.querySelectorAll('#timelineFilters button').forEach(button => button.classList.toggle('active', button.dataset.filter === timelineFilter));
  $('timelineList').innerHTML = timelineHtml();

  if (!calendarMonth) calendarMonth = monthKey();
  $('moneyDateCard').innerHTML = moneyDateHtml(metrics);
  $('togetherBadge').textContent = currentWeeklyReview() ? 'Reviewed ✓' : 'This week';
  $('togetherBadge').className = `statusBadge${currentWeeklyReview() ? '' : ' warn'}`;
  $('calendarTitle').textContent = formatDate(`${calendarMonth}-01`, { month: 'long', year: 'numeric' });
  $('moneyCalendar').innerHTML = calendarHtml(calendarMonth);
  const agenda = calendarEventsFor(calendarMonth);
  $('calendarAgenda').innerHTML = agenda.length ? agenda.map(event => `<div class="agendaItem"><time>${formatDate(event.date, { day: 'numeric', month: 'short' })}</time><i class="${event.type}"></i><div><b>${esc(event.title)}</b><span>${esc(event.amount || (event.type === 'income' ? 'Payday' : ''))}</span></div></div>`).join('') : '<div class="card hint">No planned money events this month.</div>';
  $('runwayCard').innerHTML = runwayHtml(metrics);
  $('monthCloseCard').innerHTML = monthCloseHtml(metrics);

  $('baseCurrency').value = state.settings.base;
  $('paydayDay').value = state.settings.paydayDay || '';
  $('rateAED').value = state.settings.rates.AED;
  $('rateMVR').value = state.settings.rates.MVR;
  $('rateINR').value = state.settings.rates.INR;
  renderStatementEmailSettings();
  renderDataSafetyStatus();
  renderPushReminderSettings();
  renderTextSizeSettings();
  updateSakhiTourLauncher();
  queueMicrotask(() => syncAllInlineControls());
}

function accountSelectOptions(selected = '', includeEmpty = true) {
  return `${includeEmpty ? '<option value="">Not linked to an account</option>' : ''}${activeAccounts().map(account => `<option value="${account.id}"${account.id === selected ? ' selected' : ''}>${esc(account.name)} · ${account.currency}</option>`).join('')}`;
}

function transactionRow(transaction) {
  return {
    id: transaction.id,
    household_id: householdId,
    user_id: currentUser.id,
    type: transaction.type,
    amount: transaction.amount,
    currency: transaction.currency,
    category: transaction.category,
    paid_by: transaction.paidBy,
    account_id: transaction.accountId || null,
    account: transaction.account || null,
    to_account_id: transaction.toAccountId || null,
    to_amount: transaction.toAmount == null ? null : transaction.toAmount,
    debt_id: transaction.debtId || null,
    debt_principal: transaction.debtPrincipal == null ? null : transaction.debtPrincipal,
    debt_interest: transaction.debtId ? Number(transaction.debtInterest || 0) : null,
    recurring_item_id: transaction.recurringItemId || null,
    recurring_month: transaction.recurringItemId ? transaction.recurringMonth || monthStart(transaction.date) : null,
    date: transaction.date,
    note: transaction.note || null,
    updated_at: new Date().toISOString()
  };
}

function quickNote(category) {
  return QUICK_NOTE_SUGGESTIONS[category] || '';
}

function openQuickExpense() {
  openQuickTransaction('expense');
}

function openQuickIncome(options = {}) {
  openQuickTransaction('income', options);
}

function openQuickTransaction(type, options = {}) {
  const accounts = activeAccounts();
  const isIncome = type === 'income';
  const rememberedAccountId = isIncome ? state.settings.lastIncomeAccountId : state.settings.lastExpenseAccountId;
  const rememberedAccount = accounts.some(a => a.id === rememberedAccountId) ? rememberedAccountId : accounts[0]?.id || '';
  const rememberedCategory = isIncome
    ? (INCOME_CATEGORIES.includes(options.category) ? options.category : 'Salary')
    : (EXPENSE_CATEGORIES.some(([category]) => category === state.settings.lastExpenseCategory) ? state.settings.lastExpenseCategory : 'Food');
  const categories = isIncome ? INCOME_CATEGORIES.map(category => [category, INCOME_CATEGORY_ICONS[category]]) : EXPENSE_CATEGORIES;
  const suggestedNote = options.note || quickNote(rememberedCategory);
  const startingCurrency = accounts.find(a => a.id === rememberedAccount)?.currency || options.currency || state.settings.lastCurrency;
  openModal(isIncome ? 'Add income' : 'Add spend', `<form id="quickTransactionForm" class="form quickEntryForm" data-flow-manual="true">
    <section class="flowStep" data-flow-title="Date, amount and currency">
      <label>Date<input id="quickDate" type="date" min="${trackingStartDate()}" value="${options.date || entryDefaultDate()}" required></label>
      <label class="amountField">Amount<span id="quickAmountPrefix" class="amountPrefix">${esc(startingCurrency)}</span><input id="quickAmount" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" value="${esc(options.amount || '')}" required></label>
      <label>Currency<select id="quickCurrency">${currencyOptions(startingCurrency)}</select></label>
    </section>
    <section class="flowStep" data-flow-title="${isIncome ? 'Received in' : 'Paid from'}">
      <label>${isIncome ? 'Which account received it?' : 'Which account paid?'}<select id="quickAccount">${accounts.length ? accounts.map(account => `<option value="${account.id}"${account.id === rememberedAccount ? ' selected' : ''}>${esc(account.name)} · ${account.currency}</option>`).join('') : '<option value="">Not linked</option>'}</select></label>
      ${accounts.length ? '' : '<div class="friendlyNote">You can save now and add the bank account later.</div>'}
      <div id="quickHistoricalHint" class="friendlyNote historicalAccountHint hidden"></div>
    </section>
    <section class="flowStep" data-flow-title="${isIncome ? 'Income type' : 'Reason'}">
      <label>${isIncome ? 'What type of income?' : 'What was it for?'}<select id="quickCategory">${categories.map(([category, icon]) => `<option value="${esc(category)}"${category === rememberedCategory ? ' selected' : ''}>${icon} ${esc(category)}</option>`).join('')}</select></label>
    </section>
    <section class="flowStep" data-flow-title="${isIncome ? 'Received by' : 'Who paid'}">
      <label>${isIncome ? 'Who received it?' : 'Who paid?'}<select id="quickPaidBy">${peopleOptions(options.paidBy || defaultPerson())}</select></label>
    </section>
    <section class="flowStep" data-flow-title="Note and save">
      <label>Short note<input id="quickNote" maxlength="160" value="${esc(suggestedNote)}" aria-describedby="quickNoteHint"><small id="quickNoteHint" class="fieldHint">Suggested from the reason—edit it or clear it.</small></label>
      <button class="primary quickSave" type="submit">${isIncome ? 'Save income' : 'Save spend'}</button>
    </section>
  </form>`);
  let category = rememberedCategory;
  let accountId = rememberedAccount;
  let autoNote = suggestedNote;
  $('quickPaidBy').value = options.paidBy || defaultPerson();
  $('quickCurrency').onchange = () => { $('quickAmountPrefix').textContent = $('quickCurrency').value; };
  $('quickDate').addEventListener('change', () => updateHistoricalAccountHint('quickDate', 'quickAccount', 'quickHistoricalHint'));
  $('quickCategory').onchange = () => {
    category = $('quickCategory').value;
    const note = $('quickNote');
    if (!note.value.trim() || note.value === autoNote) {
      autoNote = quickNote(category);
      note.value = autoNote;
    }
  };
  $('quickAccount').onchange = () => {
    accountId = $('quickAccount').value;
    const accountCurrency = accounts.find(a => a.id === accountId)?.currency;
    if (accountCurrency) {
      $('quickCurrency').value = accountCurrency;
      syncInlineOptionWheel($('quickCurrency'), false);
    }
    $('quickAmountPrefix').textContent = accountCurrency || $('quickCurrency').value;
    updateHistoricalAccountHint('quickDate', 'quickAccount', 'quickHistoricalHint');
  };
  updateHistoricalAccountHint('quickDate', 'quickAccount', 'quickHistoricalHint');
  $('quickTransactionForm').onsubmit = async event => {
    event.preventDefault();
    const account = accounts.find(a => a.id === accountId);
    const date = $('quickDate').value;
    const isOlderRecord = predatesAccountTracking(account, date);
    const transaction = {
      id: crypto.randomUUID(), type, amount: +$('quickAmount').value,
      currency: account?.currency || $('quickCurrency').value, category, paidBy: $('quickPaidBy').value,
      accountId: account?.id || '', account: account?.name || '', toAccountId: '', toAmount: null,
      debtId: '', debtPrincipal: null, debtInterest: 0, recurringItemId: options.recurringItemId || '', recurringMonth: options.recurringMonth || '',
      date, note: $('quickNote').value.trim(), createdAt: new Date().toISOString()
    };
    if (isIncome) state.settings.lastIncomeAccountId = transaction.accountId;
    else {
      state.settings.lastExpenseCategory = category;
      state.settings.lastExpenseAccountId = transaction.accountId;
    }
    rememberCurrency(transaction.currency);
    state.transactions.push(transaction);
    await saveOperation({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) }, {
      message: isOlderRecord ? 'Past record saved ✓ Current balance kept.' : isIncome ? 'Income added ✓' : 'Spend recorded ✓',
      celebrate: isIncome
    });
    queueSalaryStatement(transaction);
    ensureTodaySnapshot();
  };
}

function openTransaction(type, id = null, options = {}) {
  const existing = id ? state.transactions.find(t => t.id === id) : null;
  if (existing?.type === 'transfer') { openTransfer(id); return; }
  if (existing?.debtId) { openDebtPayment(existing.debtId, id); return; }
  if (existing) type = existing.type;
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES.map(([category]) => category);
  const selectedCategory = existing?.category || options.category || categories[0];
  const selectedAccount = existing?.accountId || options.accountId || '';
  openModal(existing ? `Edit ${type}` : type === 'income' ? 'Add income' : 'Add expense', `<form class="form" id="transactionForm" data-flow-manual="true">
    <section class="flowStep" data-flow-title="Date, amount and currency">
      <label>Date<input id="transactionDate" type="date" min="${trackingStartDate()}" required value="${existing?.date || options.date || entryDefaultDate()}"></label>
      <label>Amount<input id="transactionAmount" type="number" step="0.01" min="0.01" required value="${existing?.amount ?? options.amount ?? ''}"></label>
      <label>Currency<select id="transactionCurrency">${currencyOptions(existing?.currency || options.currency || state.settings.lastCurrency)}</select></label>
    </section>
    <section class="flowStep" data-flow-title="${type === 'income' ? 'Received in' : 'Paid from'}"><label>Account<select id="transactionAccount">${accountSelectOptions(selectedAccount)}</select></label>${activeAccounts().length ? '' : '<div class="friendlyNote">Add a bank or cash account later to update its balance automatically.</div>'}<div id="transactionHistoricalHint" class="friendlyNote historicalAccountHint hidden"></div></section>
    <section class="flowStep" data-flow-title="${type === 'income' ? 'Income type' : 'Reason'}"><label>${type === 'income' ? 'Income type' : 'What was it for?'}<select id="transactionCategory">${[...new Set([selectedCategory, ...categories])].map(category => `<option>${esc(category)}</option>`).join('')}</select></label></section>
    <section class="flowStep" data-flow-title="${type === 'income' ? 'Received by' : 'Who paid'}"><label>${type === 'income' ? 'Received by' : 'Paid by'}<select id="transactionPaidBy">${peopleOptions(existing?.paidBy || options.paidBy || defaultPerson())}</select></label></section>
    <section class="flowStep" data-flow-title="Note and save"><label>Note<input id="transactionNote" maxlength="200" value="${esc(existing?.note || options.note || '')}" placeholder="Optional"></label><button class="primary" type="submit">Save ${type}</button></section>
  </form>`);
  $('transactionCategory').value = selectedCategory;
  $('transactionPaidBy').value = existing?.paidBy || options.paidBy || defaultPerson();
  $('transactionAccount').value = selectedAccount;
  const syncCurrency = () => {
    const account = state.accounts.find(a => a.id === $('transactionAccount').value);
    $('transactionCurrency').disabled = !!account;
    if (account) $('transactionCurrency').value = account.currency;
    syncInlineOptionWheel($('transactionCurrency'), false);
  };
  const refreshHistoricalHint = () => updateHistoricalAccountHint('transactionDate', 'transactionAccount', 'transactionHistoricalHint');
  $('transactionAccount').onchange = () => { syncCurrency(); refreshHistoricalHint(); };
  $('transactionDate').addEventListener('change', refreshHistoricalHint);
  syncCurrency();
  refreshHistoricalHint();
  $('transactionForm').onsubmit = async event => {
    event.preventDefault();
    const account = state.accounts.find(a => a.id === $('transactionAccount').value);
    const date = $('transactionDate').value;
    const isOlderRecord = predatesAccountTracking(account, date);
    const transaction = {
      id: existing?.id || crypto.randomUUID(), type, amount: +$('transactionAmount').value,
      currency: account?.currency || $('transactionCurrency').value, category: $('transactionCategory').value,
      paidBy: $('transactionPaidBy').value, accountId: account?.id || '', account: account?.name || '',
      toAccountId: '', toAmount: null, debtId: '', debtPrincipal: null, debtInterest: 0,
      recurringItemId: existing?.recurringItemId || options.recurringItemId || '',
      recurringMonth: existing?.recurringMonth || options.recurringMonth || '',
      date, note: $('transactionNote').value.trim(), createdAt: existing?.createdAt || new Date().toISOString()
    };
    rememberCurrency(transaction.currency);
    const index = state.transactions.findIndex(t => t.id === transaction.id);
    if (index >= 0) state.transactions[index] = transaction;
    else state.transactions.push(transaction);
    await saveOperation({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) }, {
      message: isOlderRecord ? 'Past record saved ✓ Current balance kept.' : type === 'income' ? 'Income added ✓' : 'Expense saved ✓',
      celebrate: type === 'income'
    });
    queueSalaryStatement(transaction);
    ensureTodaySnapshot();
  };
}

function openTransfer(id = null) {
  const existing = id ? state.transactions.find(t => t.id === id && t.type === 'transfer') : null;
  const accounts = activeAccounts();
  if (accounts.length < 2) {
    openModal('Transfer between accounts', `<div class="form"><div class="friendlyNote">Add at least two active accounts first. A transfer moves money without changing income, spending or net worth.</div><button class="primary" onclick="closeModal();openAccountForm()">Add another account</button></div>`);
    return;
  }
  const sourceId = existing?.accountId || accounts[0].id;
  const destinationId = existing?.toAccountId || accounts.find(a => a.id !== sourceId)?.id;
  openModal(existing ? 'Edit transfer' : 'Transfer money', `<form class="form" id="transferForm">
    <div class="friendlyNote">One linked transfer updates both account balances and never counts as income or spending.</div>
    <label>From account<select id="transferFrom">${accountSelectOptions(sourceId, false)}</select></label>
    <label>To account<select id="transferTo">${accountSelectOptions(destinationId, false)}</select></label>
    <div class="fieldRow"><label>Amount sent <span id="transferFromCurrency"></span><input id="transferAmount" type="number" min="0.01" step="0.01" required value="${existing?.amount ?? ''}"></label><label>Amount received <span id="transferToCurrency"></span><input id="transferReceived" type="number" min="0.01" step="0.01" required value="${existing?.toAmount ?? ''}"></label></div>
    <label>Date<input id="transferDate" type="date" min="${trackingStartDate()}" required value="${existing?.date || entryDefaultDate()}"></label>
    <label>Note<input id="transferNote" maxlength="200" value="${esc(existing?.note || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">Save transfer</button>
  </form>`);
  const updateTransferCurrencies = changed => {
    const source = state.accounts.find(a => a.id === $('transferFrom').value);
    const destination = state.accounts.find(a => a.id === $('transferTo').value);
    $('transferFromCurrency').textContent = source?.currency || '';
    $('transferToCurrency').textContent = destination?.currency || '';
    if (source && destination && source.currency === destination.currency && (changed || !$('transferReceived').value)) {
      $('transferReceived').value = $('transferAmount').value;
      $('transferReceived').disabled = true;
    } else $('transferReceived').disabled = false;
  };
  $('transferFrom').value = sourceId;
  $('transferTo').value = destinationId;
  $('transferFrom').onchange = () => updateTransferCurrencies(true);
  $('transferTo').onchange = () => updateTransferCurrencies(true);
  $('transferAmount').oninput = () => {
    const source = state.accounts.find(a => a.id === $('transferFrom').value);
    const destination = state.accounts.find(a => a.id === $('transferTo').value);
    if (source?.currency === destination?.currency) $('transferReceived').value = $('transferAmount').value;
  };
  updateTransferCurrencies(false);
  $('transferForm').onsubmit = async event => {
    event.preventDefault();
    const source = state.accounts.find(a => a.id === $('transferFrom').value);
    const destination = state.accounts.find(a => a.id === $('transferTo').value);
    if (!source || !destination || source.id === destination.id) { toast('Choose two different accounts.'); return; }
    const date = $('transferDate').value;
    if (date < source.openingDate || date < destination.openingDate) { toast('Choose a date after both accounts started tracking.'); return; }
    const transaction = {
      id: existing?.id || crypto.randomUUID(), type: 'transfer', amount: +$('transferAmount').value,
      currency: source.currency, category: 'Transfer', paidBy: 'Shared', accountId: source.id, account: source.name,
      toAccountId: destination.id, toAmount: +$('transferReceived').value, debtId: '', debtPrincipal: null,
      debtInterest: 0, recurringItemId: '', recurringMonth: '', date,
      note: $('transferNote').value.trim(), createdAt: existing?.createdAt || new Date().toISOString()
    };
    const index = state.transactions.findIndex(t => t.id === transaction.id);
    if (index >= 0) state.transactions[index] = transaction;
    else state.transactions.push(transaction);
    await saveOperation({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) }, { message: 'Transfer saved ✓' });
    ensureTodaySnapshot();
  };
}

function editTransaction(id) {
  const transaction = state.transactions.find(t => t.id === id);
  if (!transaction) return;
  if (transaction.type === 'transfer') openTransfer(id);
  else if (transaction.debtId) openDebtPayment(transaction.debtId, id);
  else openTransaction(transaction.type, id);
}

async function deleteTransaction(id) {
  const transaction = state.transactions.find(t => t.id === id);
  if (!transaction || !confirm(`Delete this ${transaction.type === 'transfer' ? 'transfer' : 'record'}?`)) return;
  if (transaction.debtId && transaction.debtPrincipal) {
    const debt = state.debts.find(item => item.id === transaction.debtId);
    if (debt) debt.remaining = Math.min(debt.original, debt.remaining + transaction.debtPrincipal);
  }
  state.transactions = state.transactions.filter(t => t.id !== id);
  await saveOperation({ action: 'delete', table: 'transactions', id }, { close: false, message: 'Record deleted' });
  ensureTodaySnapshot();
}

function openAccountForm(id = null) {
  const account = id ? state.accounts.find(item => item.id === id) : null;
  openModal(account ? 'Edit account' : 'Add bank, cash or wallet', `<form class="form" id="accountForm">
    <div class="friendlyNote">Starting balance means the real balance just before tracking begins. Linked salary, spending and transfers update it after that.${account ? ' Currency stays fixed so older records keep their meaning.' : ''}</div>
    <label>Name<input id="accountName" required maxlength="80" value="${esc(account?.name || '')}" placeholder="Main bank account"></label>
    <div class="fieldRow"><label>Type<select id="accountType"><option value="bank">Bank account</option><option value="cash">Cash</option><option value="wallet">Mobile wallet</option></select></label><label>Currency<select id="accountCurrency"${account ? ' disabled' : ''}>${currencyOptions(account?.currency || state.settings.lastCurrency)}</select></label></div>
    <div class="fieldRow"><label>Starting balance<input id="accountOpening" type="number" step="0.01" required value="${account?.openingBalance ?? 0}"></label><label>Track from<input id="accountDate" type="date" min="${trackingStartDate()}" required value="${account?.openingDate || trackingStartDate() || today()}"></label></div>
    <label>Notes<input id="accountNotes" maxlength="200" value="${esc(account?.notes || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">${account ? 'Update account' : 'Add account'}</button>
  </form>`);
  $('accountType').value = account?.type || 'bank';
  $('accountForm').onsubmit = async event => {
    event.preventDefault();
    const name = $('accountName').value.trim();
    if (state.accounts.some(item => item.id !== account?.id && item.name.toLowerCase() === name.toLowerCase())) {
      toast('An account with that name already exists.');
      return;
    }
    const openingDate = $('accountDate').value;
    const movesTrackingForward = account && openingDate > account.openingDate;
    const earlierLinked = movesTrackingForward && state.transactions.some(transaction =>
      (transaction.accountId === account.id || transaction.toAccountId === account.id) &&
      transaction.date >= account.openingDate && transaction.date < openingDate
    );
    if (earlierLinked) { toast('The tracking date cannot move after an existing linked record.'); return; }
    const item = {
      id: account?.id || crypto.randomUUID(), name, type: $('accountType').value,
      currency: $('accountCurrency').value, openingBalance: +$('accountOpening').value,
      openingDate, notes: $('accountNotes').value.trim(), active: true,
      createdAt: account?.createdAt || new Date().toISOString()
    };
    rememberCurrency(item.currency);
    const index = state.accounts.findIndex(a => a.id === item.id);
    if (index >= 0) state.accounts[index] = item;
    else state.accounts.push(item);
    await saveOperation({ action: 'upsert', table: 'accounts', row: { id: item.id, household_id: householdId, name: item.name, account_type: item.type, currency: item.currency, opening_balance: item.openingBalance, opening_date: item.openingDate, notes: item.notes || null, active: true, updated_at: new Date().toISOString() } }, { message: 'Account saved ✓' });
    ensureTodaySnapshot();
  };
}

function openAccountStatement(id) {
  const account = state.accounts.find(item => item.id === id);
  if (!account) return;
  const olderRecords = state.transactions.filter(transaction =>
    transaction.date < account.openingDate && (transaction.accountId === id || transaction.toAccountId === id)
  );
  const records = state.transactions
    .filter(transaction => transaction.date >= account.openingDate && (transaction.accountId === id || transaction.toAccountId === id))
    .sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  let running = account.openingBalance;
  const rows = [{ date: account.openingDate, title: 'Opening balance', delta: null, balance: running }];
  records.forEach(transaction => {
    const delta = accountDeltaNative(account, transaction);
    running += delta;
    rows.push({ date: transaction.date, title: transaction.type === 'transfer' ? (delta < 0 ? `Transfer to ${accountName(transaction.toAccountId)}` : `Transfer from ${accountName(transaction.accountId)}`) : transaction.category, delta, balance: running });
  });
  const olderNote = olderRecords.length
    ? ` ${olderRecords.length} older record${olderRecords.length === 1 ? '' : 's'} remain${olderRecords.length === 1 ? 's' : ''} in Timeline and reports without changing this starting balance.`
    : '';
  openModal(`${account.name} statement`, `<div class="friendlyNote">This running balance starts from ${formatDate(account.openingDate)} and updates from every linked entry.${olderNote}</div><div class="statement">${rows.map(row => `<div class="statementRow"><time>${esc(row.date)}</time><div><b>${esc(row.title)}</b>${row.delta == null ? '' : `<div class="meta">${row.delta >= 0 ? '+' : '−'} ${money(Math.abs(row.delta), account.currency)}</div>`}</div><div class="statementValue"><strong>${money(row.balance, account.currency)}</strong><span>balance</span></div></div>`).join('')}</div><button class="secondary wide" onclick="closeModal();reconcileAccount('${account.id}')">Correct to today’s balance</button>`);
}

function reconcileAccount(id) {
  const account = state.accounts.find(item => item.id === id);
  if (!account) return;
  const current = accountBalanceNative(account);
  openModal('Correct account balance', `<form class="form" id="reconcileForm">
    <div class="friendlyNote">The app shows <b>${money(current, account.currency)}</b>. Enter the real bank or wallet balance; the difference will be kept as a clear adjustment in history.</div>
    <label>Actual balance<input id="actualBalance" type="number" step="0.01" required value="${current.toFixed(2)}"></label>
    <button class="primary" type="submit">Update balance</button>
  </form>`);
  $('reconcileForm').onsubmit = async event => {
    event.preventDefault();
    const actual = +$('actualBalance').value;
    const difference = actual - current;
    if (Math.abs(difference) < .005) { closeModal(); toast('Balance already matches ✓'); return; }
    const transaction = {
      id: crypto.randomUUID(), type: difference > 0 ? 'income' : 'expense', amount: Math.abs(difference),
      currency: account.currency, category: 'Balance adjustment', paidBy: 'Shared', accountId: account.id,
      account: account.name, toAccountId: '', toAmount: null, debtId: '', debtPrincipal: null, debtInterest: 0,
      recurringItemId: '', recurringMonth: '', date: entryDefaultDate(), note: 'Manual account balance correction', createdAt: new Date().toISOString()
    };
    state.transactions.push(transaction);
    await saveOperation({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) }, { message: 'Balance corrected ✓' });
    ensureTodaySnapshot();
  };
}

function currentCheckup() { return state.checkups.find(checkup => checkup.month === monthStart()); }

function monthlyCheckupHtml() {
  const checkup = currentCheckup();
  if (checkup?.balancesCheckedAt) return `<div class="checkupTop"><div class="checkupIcon">✓</div><div><h3>${formatDate(checkup.month, { month: 'long', year: 'numeric' })} checked</h3><p>${checkup.accountCount} account${checkup.accountCount === 1 ? '' : 's'} confirmed${Math.abs(checkup.adjustmentUSD) > .005 ? ` · ${baseMoney(Math.abs(checkup.adjustmentUSD))} corrected` : ' · balances matched'}</p></div><button class="secondary compact" onclick="openMonthlyCheckup()">Check again</button></div>`;
  return `<div class="checkupTop"><div class="checkupIcon">◎</div><div><h3>Monthly money check</h3><p>Confirm the real balances together and finish the month with clean numbers.</p></div><button class="primary compact" onclick="openMonthlyCheckup()">Start</button></div>`;
}

function openMonthlyCheckup() {
  const accounts = activeAccounts();
  if (!accounts.length) {
    openModal('Monthly money check', '<div class="form"><div class="friendlyNote">Add your bank, cash or wallet account first. The check-up compares the app with the real balance.</div><button class="primary" onclick="closeModal();openAccountForm()">Add account</button></div>');
    return;
  }
  const existing = currentCheckup();
  openModal('Monthly money check', `<form id="monthlyCheckupForm" class="form">
    <div class="friendlyNote">Open each bank or wallet and enter the balance you see now. Any difference becomes a visible balance adjustment—nothing is silently changed.</div>
    <div class="checkupInputs">${accounts.map((account, index) => `<label class="checkupAccount"><div><b>${esc(account.name)}</b><span>App shows ${money(accountBalanceNative(account), account.currency)}</span></div><input id="checkupBalance${index}" type="number" step="0.01" required value="${accountBalanceNative(account).toFixed(2)}" aria-label="Actual balance for ${esc(account.name)}"></label>`).join('')}</div>
    <label>One note for this month<textarea id="checkupNote" maxlength="300" placeholder="What went well or needs attention?">${esc(existing?.note || '')}</textarea></label>
    <button class="primary" type="submit">Finish monthly check</button>
  </form>`);
  $('monthlyCheckupForm').onsubmit = async event => {
    event.preventDefault();
    const operations = [];
    let adjustmentUSD = 0;
    accounts.forEach((account, index) => {
      const current = accountBalanceNative(account);
      const actual = +$(`checkupBalance${index}`).value;
      const difference = actual - current;
      if (Math.abs(difference) < .005) return;
      adjustmentUSD += Math.abs(usd(difference, account.currency));
      const transaction = {
        id: crypto.randomUUID(), type: difference > 0 ? 'income' : 'expense', amount: Math.abs(difference),
        currency: account.currency, category: 'Balance adjustment', paidBy: defaultPerson(), accountId: account.id,
        account: account.name, toAccountId: '', toAmount: null, debtId: '', debtPrincipal: null, debtInterest: 0,
        recurringItemId: '', recurringMonth: '', date: entryDefaultDate(), note: `Monthly check · ${monthKey(entryDefaultDate())}`, createdAt: new Date().toISOString()
      };
      state.transactions.push(transaction);
      operations.push({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) });
    });
    const checkup = {
      id: existing?.id || crypto.randomUUID(), month: monthStart(), accountCount: accounts.length,
      adjustmentUSD, note: $('checkupNote').value.trim(), completedBy: currentUser.id,
      focus: existing?.focus || '', closedAt: existing?.closedAt || '', balancesCheckedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    const index = state.checkups.findIndex(item => item.id === checkup.id);
    if (index >= 0) state.checkups[index] = checkup;
    else state.checkups.push(checkup);
    operations.push({ action: 'checkup', row: {
      id: checkup.id, household_id: householdId, month: checkup.month, completed_by: currentUser.id,
      account_count: checkup.accountCount, adjustment_total_usd: checkup.adjustmentUSD,
      note: checkup.note || null, focus: checkup.focus || null, closed_at: checkup.closedAt || null, balances_checked_at: checkup.balancesCheckedAt,
      completed_at: checkup.completedAt, updated_at: checkup.updatedAt
    } });
    await saveOperations(operations, { message: 'Monthly check complete ✓', celebrate: true });
    ensureTodaySnapshot();
  };
}

async function archiveAccount(id) {
  const account = state.accounts.find(item => item.id === id);
  if (!account) return;
  if (Math.abs(accountBalanceNative(account)) >= .005) {
    toast('Transfer or correct this account to zero before archiving.');
    return;
  }
  if (!confirm(`Archive ${account.name}? Its history will stay available in Timeline.`)) return;
  account.active = false;
  await saveOperation({ action: 'upsert', table: 'accounts', row: { id: account.id, household_id: householdId, name: account.name, account_type: account.type, currency: account.currency, opening_balance: account.openingBalance, opening_date: account.openingDate, notes: account.notes || null, active: false, updated_at: new Date().toISOString() } }, { close: false, message: 'Account archived' });
  ensureTodaySnapshot();
}

function openAssetForm(id = null) {
  const asset = id ? state.assets.find(item => item.id === id) : null;
  openModal(asset ? 'Edit asset' : 'Add other asset', `<form class="form" id="assetForm">
    <div class="friendlyNote">Use this for gold, investments, crypto or property. Bank and cash balances belong in Accounts so they are never counted twice.</div>
    <label>Name<input id="assetName" required maxlength="100" value="${esc(asset?.name || '')}" placeholder="Gold jewellery / Investment / Property"></label>
    <label>Type<select id="assetType">${asset?.type === 'cash' ? '<option value="cash">Legacy cash balance</option>' : ''}<option value="manual">Other asset / investment</option><option value="metal">Precious metal</option><option value="crypto">Crypto</option></select></label>
    <div id="assetSymbolWrap" class="hidden"><label>Asset<select id="assetSymbol"></select></label></div>
    <label id="assetQuantityLabel">Amount / quantity<input id="assetQuantity" type="number" step="0.00000001" min="0" value="${asset?.quantity ?? ''}"></label>
    <label id="assetCurrencyWrap">Currency<select id="assetCurrency">${currencyOptions(asset?.currency || state.settings.lastCurrency)}</select></label>
    <label id="assetManualWrap" class="hidden">Current total value<input id="assetManualValue" type="number" step="0.01" min="0" value="${asset?.manualValue ?? ''}"></label>
    <div class="assetPurchaseFields">
      <div class="fieldRow"><label>Total amount paid<input id="assetCostBasis" type="number" step="0.01" min="0" required value="${asset?.costBasis ?? ''}" placeholder="0 if it was a gift"></label><label>Paid in<select id="assetCostCurrency">${currencyOptions(asset?.costCurrency || (asset && !['metal', 'crypto'].includes(asset.type) ? asset.currency : state.settings.lastCurrency))}</select></label></div>
      <label>Purchased on <span class="optionalLabel">optional</span><input id="assetAcquiredDate" type="date" max="${today()}" value="${asset?.acquiredDate || ''}"></label>
      <div class="friendlyNote compactNote">This purchase cost stays fixed. Current value changes with your update or the live market rate, so the app can show appreciation or depreciation.</div>
    </div>
    <label>Notes<input id="assetNotes" maxlength="200" value="${esc(asset?.notes || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">Save asset</button>
  </form>`);
  $('assetType').value = asset?.type || 'manual';
  $('assetType').onchange = () => configureAssetForm();
  configureAssetForm(asset?.symbol || '');
  $('assetForm').onsubmit = async event => {
    event.preventDefault();
    const type = $('assetType').value;
    const item = {
      id: asset?.id || crypto.randomUUID(), name: $('assetName').value.trim(), type,
      symbol: ['metal', 'crypto'].includes(type) ? $('assetSymbol').value : '',
      quantity: +$('assetQuantity').value || 0, currency: ['metal', 'crypto'].includes(type) ? 'USD' : $('assetCurrency').value,
      manualValue: type === 'manual' ? +$('assetManualValue').value : null,
      costBasis: +$('assetCostBasis').value,
      costCurrency: $('assetCostCurrency').value,
      acquiredDate: $('assetAcquiredDate').value,
      notes: $('assetNotes').value.trim(), createdAt: asset?.createdAt || new Date().toISOString()
    };
    if (type !== 'manual' && !(item.quantity > 0)) { toast('Enter an amount or quantity greater than zero.'); return; }
    if (type === 'manual' && !(item.manualValue >= 0)) { toast('Enter the current value.'); return; }
    rememberCurrency(item.costCurrency);
    const index = state.assets.findIndex(a => a.id === item.id);
    if (index >= 0) state.assets[index] = item;
    else state.assets.push(item);
    await saveOperation({ action: 'upsert', table: 'assets', row: { id: item.id, household_id: householdId, user_id: currentUser.id, name: item.name, asset_type: item.type, symbol: item.symbol || null, quantity: item.quantity, currency: item.currency, manual_value: item.manualValue, cost_basis: item.costBasis, cost_currency: item.costCurrency, acquired_date: item.acquiredDate || null, notes: item.notes || null, updated_at: new Date().toISOString() } }, { message: 'Asset saved ✓' });
    await refreshPrices(true);
    ensureTodaySnapshot();
  };
}

function configureAssetForm(selected = '') {
  const type = $('assetType').value;
  const market = ['metal', 'crypto'].includes(type);
  $('assetSymbolWrap').classList.toggle('hidden', !market);
  $('assetCurrencyWrap').classList.toggle('hidden', market);
  $('assetManualWrap').classList.toggle('hidden', type !== 'manual');
  const quantityLabel = $('assetQuantityLabel');
  if (type === 'metal') {
    $('assetSymbol').innerHTML = METALS.map(([symbol, name]) => `<option value="${symbol}">${name} (${symbol})</option>`).join('');
    quantityLabel.childNodes[0].nodeValue = 'Weight in grams';
  } else if (type === 'crypto') {
    $('assetSymbol').innerHTML = CRYPTO.map(([symbol, name]) => `<option value="${symbol}">${name} (${symbol})</option>`).join('');
    quantityLabel.childNodes[0].nodeValue = 'Coin quantity';
  } else if (type === 'cash') quantityLabel.childNodes[0].nodeValue = 'Balance';
  else quantityLabel.childNodes[0].nodeValue = 'Quantity (optional reference)';
  if (selected && market) $('assetSymbol').value = selected;
}

async function deleteAsset(id) {
  const asset = state.assets.find(item => item.id === id);
  if (!asset || !confirm(`Delete ${asset.name}?`)) return;
  state.assets = state.assets.filter(item => item.id !== id);
  await saveOperation({ action: 'delete', table: 'assets', id }, { close: false, message: 'Asset deleted' });
  ensureTodaySnapshot();
}

function openDebtForm(id = null) {
  const debt = id ? state.debts.find(item => item.id === id) : null;
  openModal(debt ? 'Edit debt' : 'Add debt', `<form class="form" id="debtForm">
    <label>Name<input id="debtName" required maxlength="100" value="${esc(debt?.name || '')}" placeholder="Credit card / Loan"></label>
    <div class="fieldRow"><label>Original amount<input id="debtOriginal" type="number" min="0" step="0.01" required value="${debt?.original ?? ''}"></label><label>Remaining now<input id="debtRemaining" type="number" min="0" step="0.01" required value="${debt?.remaining ?? ''}"></label></div>
    <label>Currency<select id="debtCurrency"${debt ? ' disabled' : ''}>${currencyOptions(debt?.currency || state.settings.lastCurrency)}</select></label>
    <div class="fieldRow"><label>Annual interest %<input id="debtApr" type="number" min="0" max="100" step="0.001" value="${debt?.apr ?? 0}"></label><label>Minimum monthly payment<input id="debtMinimum" type="number" min="0" step="0.01" value="${debt?.minimum ?? 0}"></label></div>
    <div class="fieldRow"><label>Usual payment day<input id="debtPaymentDay" type="number" min="1" max="31" value="${debt?.paymentDay || ''}" placeholder="Optional"></label><label>Target payoff date<input id="debtDue" type="date" value="${debt?.due || ''}"></label></div>
    <div class="warningNote">Use “Make payment” after this is saved. A linked payment reduces the remaining balance automatically and keeps the history accurate.${debt ? ' Currency stays fixed to protect payment history.' : ''}</div>
    <button class="primary" type="submit">Save debt</button>
  </form>`);
  $('debtForm').onsubmit = async event => {
    event.preventDefault();
    const original = +$('debtOriginal').value;
    const remaining = +$('debtRemaining').value;
    if (remaining > original) { toast('Remaining balance cannot exceed the original amount.'); return; }
    const item = {
      id: debt?.id || crypto.randomUUID(), name: $('debtName').value.trim(), original, remaining,
      currency: $('debtCurrency').value, due: $('debtDue').value, apr: +$('debtApr').value || 0,
      minimum: +$('debtMinimum').value || 0, paymentDay: +$('debtPaymentDay').value || null,
      active: true, createdAt: debt?.createdAt || new Date().toISOString()
    };
    rememberCurrency(item.currency);
    const index = state.debts.findIndex(d => d.id === item.id);
    if (index >= 0) state.debts[index] = item;
    else state.debts.push(item);
    await saveOperation({ action: 'upsert', table: 'debts', row: { id: item.id, household_id: householdId, name: item.name, original_amount: item.original, remaining_amount: item.remaining, currency: item.currency, due_date: item.due || null, annual_interest_rate: item.apr, minimum_payment: item.minimum, payment_day: item.paymentDay, active: true } }, { message: 'Debt plan saved ✓' });
    ensureTodaySnapshot();
  };
}

function openDebtPayment(debtId, transactionId = null, preset = {}) {
  const existing = transactionId ? state.transactions.find(t => t.id === transactionId) : null;
  const debt = state.debts.find(item => item.id === (existing?.debtId || debtId));
  const accounts = activeAccounts();
  if (!debt) return;
  if (!accounts.length) {
    openModal('Make debt payment', `<div class="form"><div class="friendlyNote">Add the bank or cash account the payment leaves from first. That keeps both your debt and account balance correct.</div><button class="primary" onclick="closeModal();openAccountForm()">Add account</button></div>`);
    return;
  }
  const selectedAccount = existing?.accountId || accounts.find(a => a.currency === debt.currency)?.id || accounts[0].id;
  const maxPrincipal = debt.remaining + Number(existing?.debtPrincipal || 0);
  const suggestedPaymentUSD = Number(preset.paymentUSD || 0);
  const suggestedInterestUSD = Math.min(suggestedPaymentUSD, usd(debt.remaining, debt.currency) * Number(debt.apr || 0) / 1200);
  const suggestedPrincipal = Math.min(maxPrincipal, fromUSD(Math.max(0, suggestedPaymentUSD - suggestedInterestUSD), debt.currency));
  const suggestedInterest = fromUSD(suggestedInterestUSD, debt.currency);
  const suggestedAccountTotal = fromUSD(suggestedPaymentUSD, accounts.find(account => account.id === selectedAccount)?.currency || debt.currency);
  openModal(existing ? 'Edit debt payment' : `Pay ${debt.name}`, `<form class="form" id="debtPaymentForm">
    <div class="friendlyNote">Principal reduces the debt. Interest is recorded but does not reduce it. The total leaving the selected account updates its balance.</div>
    <label>Pay from<select id="debtPaymentAccount">${accountSelectOptions(selectedAccount, false)}</select></label>
    <label>Total leaving account <span id="debtAccountCurrency"></span><input id="debtPaymentTotal" type="number" min="0.01" step="0.01" required value="${existing?.amount ?? (suggestedPaymentUSD > 0 ? suggestedAccountTotal.toFixed(2) : '')}"></label>
    <div class="fieldRow"><label>Principal <span>${debt.currency}</span><input id="debtPaymentPrincipal" type="number" min="0.01" max="${maxPrincipal}" step="0.01" required value="${existing?.debtPrincipal ?? (suggestedPaymentUSD > 0 ? suggestedPrincipal.toFixed(2) : '')}"></label><label>Interest / fees <span>${debt.currency}</span><input id="debtPaymentInterest" type="number" min="0" step="0.01" value="${existing?.debtInterest ?? (suggestedPaymentUSD > 0 ? suggestedInterest.toFixed(2) : 0)}"></label></div>
    <div id="debtPaymentHint" class="friendlyNote"></div>
    <label>Date<input id="debtPaymentDate" type="date" min="${trackingStartDate()}" required value="${existing?.date || entryDefaultDate()}"></label>
    <label>Note<input id="debtPaymentNote" maxlength="200" value="${esc(existing?.note || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">Save payment</button>
  </form>`);
  $('debtPaymentAccount').value = selectedAccount;
  const syncDebtPayment = source => {
    const account = state.accounts.find(a => a.id === $('debtPaymentAccount').value);
    $('debtAccountCurrency').textContent = account?.currency || '';
    const sameCurrency = account?.currency === debt.currency;
    $('debtPaymentHint').textContent = sameCurrency
      ? 'Same currency: principal + interest must equal the total leaving the account.'
      : `Cross-currency payment: enter the exact ${account?.currency || ''} debited and the exact ${debt.currency} principal shown by the lender.`;
    if (sameCurrency && source === 'total') {
      $('debtPaymentPrincipal').value = Math.max(0, +$('debtPaymentTotal').value - (+$('debtPaymentInterest').value || 0)).toFixed(2);
    }
  };
  $('debtPaymentAccount').onchange = () => syncDebtPayment('account');
  $('debtPaymentTotal').oninput = () => syncDebtPayment('total');
  $('debtPaymentInterest').oninput = () => syncDebtPayment('total');
  syncDebtPayment('account');
  $('debtPaymentForm').onsubmit = async event => {
    event.preventDefault();
    const account = state.accounts.find(a => a.id === $('debtPaymentAccount').value);
    const total = +$('debtPaymentTotal').value;
    const principal = +$('debtPaymentPrincipal').value;
    const interest = +$('debtPaymentInterest').value || 0;
    if (!account) return;
    if (principal > maxPrincipal + .005) { toast(`Principal cannot exceed ${money(maxPrincipal, debt.currency)}.`); return; }
    if (account.currency === debt.currency && Math.abs(total - principal - interest) > .01) {
      toast('For the same currency, total must equal principal plus interest.');
      return;
    }
    const date = $('debtPaymentDate').value;
    if (date < account.openingDate) { toast(`Choose ${account.openingDate} or later for this account.`); return; }
    if (existing?.debtId && existing.debtPrincipal) {
      const oldDebt = state.debts.find(item => item.id === existing.debtId);
      if (oldDebt) oldDebt.remaining = Math.min(oldDebt.original, oldDebt.remaining + existing.debtPrincipal);
    }
    debt.remaining = Math.max(0, debt.remaining - principal);
    const transaction = {
      id: existing?.id || crypto.randomUUID(), type: 'expense', amount: total, currency: account.currency,
      category: 'Debt', paidBy: defaultPerson(),
      accountId: account.id, account: account.name, toAccountId: '', toAmount: null, debtId: debt.id,
      debtPrincipal: principal, debtInterest: interest, recurringItemId: '', recurringMonth: '', date,
      note: $('debtPaymentNote').value.trim(), createdAt: existing?.createdAt || new Date().toISOString()
    };
    const index = state.transactions.findIndex(t => t.id === transaction.id);
    if (index >= 0) state.transactions[index] = transaction;
    else state.transactions.push(transaction);
    await saveOperation({ action: 'upsert', table: 'transactions', row: transactionRow(transaction) }, { message: `${money(principal, debt.currency)} knocked off debt ✓`, celebrate: true });
    ensureTodaySnapshot();
  };
}

async function archiveDebt(id) {
  const debt = state.debts.find(item => item.id === id);
  if (!debt) return;
  if (debt.remaining > .005) { toast('Only a cleared debt can be archived.'); return; }
  if (!confirm(`Archive ${debt.name}? Its payment history will remain.`)) return;
  debt.active = false;
  await saveOperation({ action: 'upsert', table: 'debts', row: { id: debt.id, household_id: householdId, name: debt.name, original_amount: debt.original, remaining_amount: debt.remaining, currency: debt.currency, due_date: debt.due || null, annual_interest_rate: debt.apr, minimum_payment: debt.minimum, payment_day: debt.paymentDay, active: false } }, { close: false, message: 'Debt archived · well done!' });
}

function openGoalForm(id = null, preset = {}) {
  const goal = id ? state.goals.find(item => item.id === id) : null;
  openModal(goal ? 'Edit goal' : 'Add savings goal', `<form class="form" id="goalForm">
    <label>Name<input id="goalName" required maxlength="100" value="${esc(goal?.name || preset.name || '')}" placeholder="Emergency fund / Vacation"></label>
    <div class="fieldRow"><label>Target amount<input id="goalTarget" type="number" min="0.01" step="0.01" required value="${goal?.target ?? preset.target ?? ''}"></label><label>Currency<select id="goalCurrency"${goal ? ' disabled' : ''}>${currencyOptions(goal?.currency || preset.currency || state.settings.lastCurrency)}</select></label></div>
    ${goal ? `<div class="friendlyNote">Already reserved: <b>${money(goal.saved, goal.currency)}</b>. Use “Add saving” on the goal card so every change has a date and history. Currency stays fixed to protect that history.</div>` : `<label>Already saved (optional)<input id="goalStarting" type="number" min="0" step="0.01" value="${preset.saved || 0}"></label>`}
    <label>Target date<input id="goalDue" type="date" value="${goal?.due || preset.due || ''}"></label>
    <button class="primary" type="submit">Save goal</button>
  </form>`);
  $('goalForm').onsubmit = async event => {
    event.preventDefault();
    const item = {
      id: goal?.id || crypto.randomUUID(), name: $('goalName').value.trim(), target: +$('goalTarget').value,
      saved: goal ? goal.saved : +$('goalStarting').value || 0, currency: $('goalCurrency').value,
      due: $('goalDue').value, active: true, createdAt: goal?.createdAt || new Date().toISOString()
    };
    const metrics = moneyMetrics();
    if (!goal && usd(item.saved, item.currency) > Math.max(0, metrics.cashUSD - metrics.goalSavedUSD) + .005) {
      toast('Add or correct the account holding this saving first.');
      return;
    }
    if (item.saved > item.target && !confirm('Saved is above the target. Keep it anyway?')) return;
    rememberCurrency(item.currency);
    const index = state.goals.findIndex(g => g.id === item.id);
    if (index >= 0) state.goals[index] = item;
    else state.goals.push(item);
    await saveOperation({ action: 'upsert', table: 'goals', row: { id: item.id, household_id: householdId, name: item.name, target: item.target, saved: item.saved, currency: item.currency, due_date: item.due || null, active: true } }, { message: 'Goal saved ✓', celebrate: !goal });
  };
}

function createEmergencyGoal() {
  const essentialsUSD = Object.entries(state.budgets).filter(([category]) => ESSENTIAL_CATEGORIES.includes(category)).reduce((sum, [, budget]) => sum + usd(budget.amount, budget.currency), 0);
  openGoalForm(null, { name: 'Emergency Fund', target: Math.round(fromUSD(essentialsUSD * 3, state.settings.base) * 100) / 100, currency: state.settings.base });
}

function openGoalContribution(goalId, contributionId = null, preset = {}) {
  const goal = state.goals.find(item => item.id === goalId);
  const existing = contributionId ? state.contributions.find(item => item.id === contributionId) : null;
  if (!goal) return;
  const suggestedAmount = Math.min(Math.max(0, goal.target - goal.saved), fromUSD(Number(preset.amountUSD || 0), goal.currency));
  const suggestedAccount = activeAccounts().find(account => account.currency === goal.currency)?.id || '';
  openModal(existing ? 'Edit goal saving' : `Add to ${goal.name}`, `<form class="form" id="goalContributionForm">
    <div class="friendlyNote">This reserves money already held in an account. It does not create extra cash or double-count net worth.</div>
    <label>Amount ${goal.currency}<input id="goalContributionAmount" type="number" min="0.01" step="0.01" required value="${existing?.amount ?? (suggestedAmount > 0 ? suggestedAmount.toFixed(2) : '')}"></label>
    <label>Where is it held? <select id="goalContributionAccount"><option value="">Not assigned to one account</option>${activeAccounts().map(account => `<option value="${account.id}">${esc(account.name)} · ${account.currency}</option>`).join('')}</select></label>
    <label>Date<input id="goalContributionDate" type="date" min="${trackingStartDate()}" required value="${existing?.date || entryDefaultDate()}"></label>
    <label>Note<input id="goalContributionNote" maxlength="200" value="${esc(existing?.note || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">Save contribution</button>
  </form>`);
  $('goalContributionAccount').value = existing?.accountId || suggestedAccount;
  $('goalContributionForm').onsubmit = async event => {
    event.preventDefault();
    const amount = +$('goalContributionAmount').value;
    const metrics = moneyMetrics();
    const existingUSD = existing ? usd(existing.amount, existing.currency) : 0;
    const availableToReserveUSD = Math.max(0, metrics.cashUSD - (metrics.goalSavedUSD - existingUSD));
    if (usd(amount, goal.currency) > availableToReserveUSD + .005) {
      toast(`Only ${baseMoney(availableToReserveUSD)} is currently free to reserve.`);
      return;
    }
    if (existing) goal.saved = Math.max(0, goal.saved - existing.amount);
    goal.saved += amount;
    const item = {
      id: existing?.id || crypto.randomUUID(), goalId: goal.id,
      accountId: $('goalContributionAccount').value, amount, currency: goal.currency,
      date: $('goalContributionDate').value, note: $('goalContributionNote').value.trim(),
      createdAt: existing?.createdAt || new Date().toISOString()
    };
    const index = state.contributions.findIndex(c => c.id === item.id);
    if (index >= 0) state.contributions[index] = item;
    else state.contributions.push(item);
    await saveOperation({ action: 'upsert', table: 'goal_contributions', row: { id: item.id, household_id: householdId, goal_id: item.goalId, account_id: item.accountId || null, user_id: currentUser.id, amount: item.amount, currency: item.currency, date: item.date, note: item.note || null } }, { message: `${money(amount, goal.currency)} closer to ${goal.name} ✓`, celebrate: true });
  };
}

function openGoalHistory(goalId) {
  const goal = state.goals.find(item => item.id === goalId);
  if (!goal) return;
  const contributions = state.contributions.filter(item => item.goalId === goalId).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  openModal(`${goal.name} history`, `<div class="friendlyNote">Current reserved total: <b>${money(goal.saved, goal.currency)}</b>. Starting savings are included in the total even if they predate this history.</div>${contributions.length ? `<div class="statement">${contributions.map(item => `<div class="statementRow"><time>${esc(item.date)}</time><div><b>${esc(item.note || 'Goal saving')}</b><div class="meta">${esc(accountName(item.accountId) || 'No account assigned')}</div><div class="cardActions"><button class="linkBtn" onclick="openGoalContribution('${goal.id}','${item.id}')">Edit</button><button class="dangerLink" onclick="deleteGoalContribution('${item.id}')">Delete</button></div></div><div class="statementValue"><strong>+ ${money(item.amount, item.currency)}</strong><span>reserved</span></div></div>`).join('')}</div>` : '<div class="card hint" style="margin-top:12px">No dated contributions yet.</div>'}<button class="primary wide" style="margin-top:12px" onclick="openGoalContribution('${goal.id}')">＋ Add saving</button>`);
}

async function deleteGoalContribution(id) {
  const contribution = state.contributions.find(item => item.id === id);
  if (!contribution || !confirm('Delete this goal contribution?')) return;
  const goal = state.goals.find(item => item.id === contribution.goalId);
  if (goal) goal.saved = Math.max(0, goal.saved - contribution.amount);
  state.contributions = state.contributions.filter(item => item.id !== id);
  await saveOperation({ action: 'delete', table: 'goal_contributions', id }, { close: false, message: 'Contribution deleted' });
}

async function archiveGoal(id) {
  const goal = state.goals.find(item => item.id === id);
  if (!goal || !confirm(`Archive ${goal.name}? Reserved money will return to spendable cash, while its history remains.`)) return;
  goal.active = false;
  await saveOperation({ action: 'upsert', table: 'goals', row: { id: goal.id, household_id: householdId, name: goal.name, target: goal.target, saved: goal.saved, currency: goal.currency, due_date: goal.due || null, active: false } }, { close: false, message: 'Goal archived' });
}

function openRecurringForm(id = null) {
  const item = id ? state.recurring.find(entry => entry.id === id) : null;
  const kind = item?.kind || 'expense';
  openModal(item ? 'Edit regular item' : 'Add regular item', `<form class="form" id="recurringForm">
    <div class="friendlyNote">Set this up once. Each month, tap Confirm on Today to create the real dated entry.</div>
    <label>Name<input id="recurringName" required maxlength="80" value="${esc(item?.name || '')}" placeholder="Salary / Rent / Internet"></label>
    <div class="fieldRow"><label>Type<select id="recurringKind"><option value="income">Income</option><option value="expense">Expense</option></select></label><label>Day each month<input id="recurringDay" type="number" min="1" max="31" required value="${item?.day || 1}"></label></div>
    <div class="fieldRow"><label>Amount<input id="recurringAmount" type="number" min="0.01" step="0.01" required value="${item?.amount ?? ''}"></label><label>Currency<select id="recurringCurrency">${currencyOptions(item?.currency || state.settings.lastCurrency)}</select></label></div>
    <label>Category<select id="recurringCategory"></select></label>
    <label>Account<select id="recurringAccount">${accountSelectOptions(item?.accountId || '')}</select></label>
    <label>Paid / received by<select id="recurringPaidBy">${peopleOptions(item?.paidBy || 'Shared')}</select></label>
    <label>Note<input id="recurringNote" maxlength="200" value="${esc(item?.note || '')}" placeholder="Optional"></label>
    <button class="primary" type="submit">Save monthly item</button>
  </form>`);
  $('recurringKind').value = kind;
  $('recurringPaidBy').value = item?.paidBy || 'Shared';
  $('recurringAccount').value = item?.accountId || '';
  const configureRecurring = () => {
    const currentKind = $('recurringKind').value;
    const categories = currentKind === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES.map(([category]) => category);
    const selected = item?.category && (item.kind === currentKind) ? item.category : currentKind === 'income' ? 'Salary' : 'Bills';
    $('recurringCategory').innerHTML = categories.map(category => `<option>${esc(category)}</option>`).join('');
    $('recurringCategory').value = selected;
  };
  const syncRecurringCurrency = () => {
    const account = state.accounts.find(a => a.id === $('recurringAccount').value);
    $('recurringCurrency').disabled = !!account;
    if (account) $('recurringCurrency').value = account.currency;
  };
  $('recurringKind').onchange = configureRecurring;
  $('recurringAccount').onchange = syncRecurringCurrency;
  configureRecurring();
  syncRecurringCurrency();
  $('recurringForm').onsubmit = async event => {
    event.preventDefault();
    const account = state.accounts.find(a => a.id === $('recurringAccount').value);
    const recurringItem = {
      id: item?.id || crypto.randomUUID(), name: $('recurringName').value.trim(), kind: $('recurringKind').value,
      amount: +$('recurringAmount').value, currency: account?.currency || $('recurringCurrency').value,
      category: $('recurringCategory').value, paidBy: $('recurringPaidBy').value, accountId: account?.id || '',
      day: +$('recurringDay').value, note: $('recurringNote').value.trim(), active: true,
      createdAt: item?.createdAt || new Date().toISOString()
    };
    rememberCurrency(recurringItem.currency);
    const index = state.recurring.findIndex(entry => entry.id === recurringItem.id);
    if (index >= 0) state.recurring[index] = recurringItem;
    else state.recurring.push(recurringItem);
    await saveOperation({ action: 'upsert', table: 'recurring_items', row: { id: recurringItem.id, household_id: householdId, created_by: currentUser.id, name: recurringItem.name, kind: recurringItem.kind, amount: recurringItem.amount, currency: recurringItem.currency, category: recurringItem.category, paid_by: recurringItem.paidBy, account_id: recurringItem.accountId || null, day_of_month: recurringItem.day, note: recurringItem.note || null, active: true } }, { message: 'Monthly checklist updated ✓' });
  };
}

function confirmRecurring(id) {
  const item = state.recurring.find(entry => entry.id === id);
  if (!item) return;
  const lastDay = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const date = `${monthKey()}-${String(Math.min(item.day, lastDay)).padStart(2, '0')}`;
  openTransaction(item.kind, null, { amount: item.amount, currency: item.currency, category: item.category, paidBy: item.paidBy, accountId: item.accountId, date, note: item.note, recurringItemId: item.id, recurringMonth: monthStart() });
}

async function archiveRecurring(id) {
  const item = state.recurring.find(entry => entry.id === id);
  if (!item || !confirm(`Archive ${item.name}? Past confirmations remain.`)) return;
  item.active = false;
  await saveOperation({ action: 'upsert', table: 'recurring_items', row: { id: item.id, household_id: householdId, created_by: currentUser.id, name: item.name, kind: item.kind, amount: item.amount, currency: item.currency, category: item.category, paid_by: item.paidBy, account_id: item.accountId || null, day_of_month: item.day, note: item.note || null, active: false } }, { close: false, message: 'Regular item archived' });
}

function openBudget() {
  const defaultCategories = ['Housing', 'Food', 'Transport', 'Bills', 'Health', 'Shopping', 'Entertainment', 'Travel', 'Other'];
  const categories = [...new Set([...defaultCategories, ...Object.keys(state.budgets)])];
  openModal('Monthly category budget', `<form class="form" id="budgetForm"><div class="friendlyNote">These limits guide the 40% essentials and 10% wants buckets. Debt and goal targets come directly from income.</div>${categories.map((category, index) => {
    const budget = state.budgets[category] || { amount: 0, currency: state.settings.base };
    return `<div class="fieldRow"><label>${esc(category)}<input id="budgetAmount${index}" type="number" min="0" step="0.01" value="${budget.amount}" required></label><label>Currency<select id="budgetCurrency${index}">${currencyOptions(budget.currency)}</select></label></div>`;
  }).join('')}<button class="primary" type="submit">Save category budget</button></form>`);
  $('budgetForm').onsubmit = async event => {
    event.preventDefault();
    categories.forEach((category, index) => { state.budgets[category] = { amount: +$(`budgetAmount${index}`).value || 0, currency: $(`budgetCurrency${index}`).value }; });
    const rows = Object.entries(state.budgets).map(([category, budget]) => ({ household_id: householdId, category, amount: budget.amount, currency: budget.currency }));
    await saveOperation({ action: 'budget', rows }, { message: 'Budget updated ✓' });
  };
}

function settingsRow() {
  const row = {
    household_id: householdId, base_currency: state.settings.base, payday_day: state.settings.paydayDay,
    fun_mode: state.settings.funMode, debt_strategy: state.settings.debtStrategy,
    usd_to_aed: state.settings.rates.AED, usd_to_mvr: state.settings.rates.MVR, usd_to_inr: state.settings.rates.INR,
    last_portable_backup_at: state.settings.lastBackupAt || null,
    last_portable_backup_sha256: state.settings.lastBackupHash || null
  };
  if (state.member.role === 'owner') {
    row.email_statements_enabled = state.settings.emailStatements === true;
    row.statement_recipient_user_id = state.settings.statementRecipientUserId || null;
  }
  return row;
}

function pushSupport() {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  return { ios, standalone, supported };
}

function deviceReminderName() {
  if (/iPhone/i.test(navigator.userAgent)) return 'iPhone';
  if (/iPad/i.test(navigator.userAgent)) return 'iPad';
  if (/Android/i.test(navigator.userAgent)) return /SamsungBrowser/i.test(navigator.userAgent) ? 'Samsung phone' : 'Android phone';
  return 'This device';
}

function urlBase64ToUint8Array(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
}

async function reminderServiceWorker() {
  await navigator.serviceWorker.register('sw.js');
  return navigator.serviceWorker.ready;
}

async function invokePushReminder(body) {
  const { data, error } = await db.functions.invoke('push-reminders', { body });
  if (error || data?.error) throw new Error(data?.error || error?.message || 'Reminder service unavailable');
  return data;
}

async function registerPushSubscription(subscription) {
  return invokePushReminder({
    action: 'register',
    subscription: subscription.toJSON(),
    deviceName: deviceReminderName()
  });
}

async function refreshPushReminderStatus() {
  const support = pushSupport();
  if (!support.supported) {
    pushReminderState = { supported: false, enabled: false, busy: false, message: support.ios && !support.standalone ? 'Add Our DHAN to the iPhone Home Screen first.' : 'App notifications are not supported in this browser.' };
    renderPushReminderSettings();
    return;
  }
  if (support.ios && !support.standalone) {
    pushReminderState = { supported: false, enabled: false, busy: false, message: 'Add Our DHAN to the iPhone Home Screen first.' };
    renderPushReminderSettings();
    return;
  }
  if (Notification.permission === 'denied') {
    pushReminderState = { supported: true, enabled: false, busy: false, message: 'Notifications are blocked in this phone’s settings.' };
    renderPushReminderSettings();
    return;
  }
  try {
    const registration = await reminderServiceWorker();
    const subscription = await registration.pushManager.getSubscription();
    if (subscription && currentUser && navigator.onLine) await registerPushSubscription(subscription);
    pushReminderState = {
      supported: true,
      enabled: !!subscription,
      busy: false,
      message: subscription ? '3:00 PM and 9:00 PM daily · Maldives time' : 'Off on this phone'
    };
  } catch (_error) {
    pushReminderState = { supported: true, enabled: false, busy: false, message: 'Could not connect reminders. Tap Retry.' };
  }
  renderPushReminderSettings();
}

function renderPushReminderSettings() {
  const card = $('reminderCard');
  const copy = $('reminderCopy');
  const button = $('reminderAction');
  if (!card || !copy || !button) return;
  const support = pushSupport();
  const enabled = pushReminderState.enabled === true;
  card.classList.toggle('isOn', enabled);
  const heading = enabled ? 'Daily reminders are on' : 'Daily transaction reminders';
  const message = pushReminderState.message || (support.ios && !support.standalone
    ? 'Add Our DHAN to the iPhone Home Screen first.'
    : '3:00 PM and 9:00 PM Maldives time on this phone.');
  const notificationPermission = 'Notification' in window ? Notification.permission : 'default';
  copy.innerHTML = `<h3>${heading}</h3><p>${esc(message)}</p>`;
  button.disabled = pushReminderState.busy === true || notificationPermission === 'denied';
  button.textContent = pushReminderState.busy ? 'Working…' : enabled ? 'Turn off' : pushReminderState.supported === false ? 'How' : pushReminderState.message.includes('Could not') ? 'Retry' : 'Set up';
  if (pushReminderState.supported === false) button.disabled = false;
}

async function enableDailyReminders() {
  const support = pushSupport();
  if (support.ios && !support.standalone) { openReminderInfo(); return; }
  if (!support.supported) { openReminderInfo(); return; }
  pushReminderState.busy = true;
  renderPushReminderSettings();
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      pushReminderState = { supported: true, enabled: false, busy: false, message: permission === 'denied' ? 'Notifications are blocked in this phone’s settings.' : 'Permission was not granted.' };
      renderPushReminderSettings();
      return;
    }
    const registration = await reminderServiceWorker();
    const config = await invokePushReminder({ action: 'config' });
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.publicKey)
    });
    await registerPushSubscription(subscription);
    pushReminderState = { supported: true, enabled: true, busy: false, message: '3:00 PM and 9:00 PM daily · Maldives time' };
    toast('Daily reminders are on for this phone ✓');
  } catch (_error) {
    pushReminderState = { supported: true, enabled: false, busy: false, message: 'Setup did not finish. Check the connection and retry.' };
    toast('Reminder setup did not finish.');
  }
  renderPushReminderSettings();
}

async function disableDailyReminders() {
  pushReminderState.busy = true;
  renderPushReminderSettings();
  try {
    const registration = await reminderServiceWorker();
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      try { await invokePushReminder({ action: 'unregister', endpoint: subscription.endpoint }); }
      finally { await subscription.unsubscribe(); }
    }
    pushReminderState = { supported: true, enabled: false, busy: false, message: 'Off on this phone' };
    toast('Daily reminders turned off on this phone');
  } catch (_error) {
    pushReminderState = { supported: true, enabled: true, busy: false, message: 'Could not turn reminders off. Retry.' };
  }
  renderPushReminderSettings();
}

async function toggleDailyReminders() {
  if (pushReminderState.supported === false) { openReminderInfo(); return; }
  if (pushReminderState.enabled) await disableDailyReminders();
  else await enableDailyReminders();
}

function openReminderInfo() {
  openModal('Daily reminders', `<div class="emailInfo">
    <div class="emailInfoHero"><span>TWICE DAILY</span><b>3:00 PM and 9:00 PM</b><small>Private, generic reminders · Maldives time</small></div>
    <div class="emailInfoSteps">
      <div><i>1</i><span><b>Your iPhone</b><small>Open Our DHAN in Safari → Share → Add to Home Screen. Open the new icon, sign in, then tap Set up and Allow.</small></span></div>
      <div><i>2</i><span><b>Sakhi’s Samsung</b><small>Open Our DHAN in Chrome → Install app. Open it, sign in as Sakhi, then tap Set up and Allow.</small></span></div>
      <div><i>3</i><span><b>Do this once on each phone</b><small>Each phone has its own permission and can turn reminders off independently.</small></span></div>
    </div>
    <div class="friendlyNote">The lock-screen message contains no balance, account or transaction amount. Focus, Do Not Disturb and battery settings can delay delivery.</div>
    <div class="buttonRow"><button class="primary" onclick="closeModal();enableDailyReminders()">Set up this phone</button><button class="secondary" onclick="closeModal()">Later</button></div>
  </div>`);
}

function renderStatementEmailSettings() {
  const root = $('emailStatementCopy');
  const button = $('emailStatementAction');
  if (!root || !button) return;
  const ready = latestPreparedStatement(false);
  const latest = ready || latestPreparedStatement(true);
  const label = latest ? formatDate(statementItemRange(latest).from, { month: 'long', year: 'numeric' }) : '';
  root.innerHTML = ready
    ? `<h3>Monthly money story ready</h3><p>${esc(label)} · easy picture, daily graph and optional detailed records.</p>`
    : latest
      ? `<h3>Monthly statement</h3><p>${esc(label)} prepared ✓ · open or regenerate it anytime.</p>`
      : '<h3>Monthly statement</h3><p>Prepared automatically after Salary is recorded.</p>';
  button.textContent = ready ? 'Open' : 'Preview';
  button.disabled = false;
  if ($('moneyStatementStatus')) $('moneyStatementStatus').textContent = ready ? `${label} ready` : 'Choose a period';
}

function renderDataSafetyStatus() {
  const root = $('dataSafetyCopy');
  if (!root) return;
  const bytes = new Blob([JSON.stringify(state)]).size;
  const lastBackup = state.settings.lastBackupAt ? formatDate(state.settings.lastBackupAt.slice(0, 10)) : '';
  const ageDays = lastBackup ? Math.floor((Date.now() - new Date(`${state.settings.lastBackupAt.slice(0, 10)}T12:00:00`).getTime()) / 86_400_000) : Infinity;
  const status = ageDays <= 35 ? `Protected copy made ${esc(lastBackup)} ✓` : 'Private backup is due';
  root.innerHTML = `<h3>Own your data</h3><p>${state.transactions.length.toLocaleString('en-US')} records · about ${humanBytes(bytes)} on this phone · ${status}</p>`;
  if ($('moneyBackupStatus')) $('moneyBackupStatus').textContent = ageDays <= 35 ? `Protected ${lastBackup} ✓` : 'Private backup due';
}

async function toggleStatementEmails() {
  if (state.member.role !== 'owner') { toast('Only the household owner can change email delivery.'); return; }
  state.settings.emailStatements = !state.settings.emailStatements;
  if (state.settings.emailStatements) state.settings.statementRecipientUserId = currentUser.id;
  await saveOperation({ action: 'settings', row: settingsRow() }, {
    close: false,
    message: state.settings.emailStatements ? 'Monthly statement email turned on' : 'Monthly statement email paused'
  });
  if (state.settings.emailStatements) {
    await refreshStatementEmailStatus();
    await flushStatementEmailQueue(true);
  } else {
    savePendingStatementEmails([]);
    statementEmailLastStatus = '';
    renderStatementEmailSettings();
  }
}

function openStatementEmailInfo() {
  openModal('Monthly statement sharing', `<div class="emailInfo">
    <div class="emailInfoHero"><span>FREE &amp; PRIVATE</span><b>Prepared on this phone</b><small>No separate statement file is kept online</small></div>
    <div class="emailInfoSteps">
      <div><i>1</i><span><b>Record Salary</b><small>Saving an income entry with the Salary category is the trigger.</small></span></div>
      <div><i>2</i><span><b>Previous month becomes a story</b><small>See money received, money spent, the daily graph, spending areas and the 40–30–20–10 guide.</small></span></div>
      <div><i>3</i><span><b>Share the easy picture</b><small>Your phone opens Mail, Gmail or another app with the simple summary picture attached when supported.</small></span></div>
    </div>
    <div class="friendlyNote">The statement is built only when needed from the records already in Our DHAN. Sharing is never sent silently—you choose the app and recipient.</div>
    <div class="buttonRow"><button class="primary" onclick="closeModal();openPreparedMonthlyStatement()">Preview statement</button><button class="secondary" onclick="closeModal()">Done</button></div>
  </div>`);
}

async function saveSettings() {
  const rates = { USD: 1, AED: +$('rateAED').value, MVR: +$('rateMVR').value, INR: +$('rateINR').value };
  const paydayDay = +$('paydayDay').value || null;
  if (!rates.AED || !rates.MVR || !rates.INR) { toast('Every exchange rate must be greater than zero.'); return; }
  if (paydayDay && (paydayDay < 1 || paydayDay > 31)) { toast('Salary day must be from 1 to 31.'); return; }
  state.settings.base = $('baseCurrency').value;
  state.settings.paydayDay = paydayDay;
  state.settings.rates = rates;
  await saveOperation({ action: 'settings', row: settingsRow() }, { close: false, message: 'Settings synced ✓' });
  ensureTodaySnapshot();
}

const quickExpenseUrl = () => `${location.origin}${location.pathname}?quick=expense`;

function shortcutPanel(platform) {
  if (platform === 'android') {
    return `<div class="steps">
      <div class="step"><span>1</span><div><b>Install Our DHAN</b><p>Open this site in Chrome, use the browser menu and choose Install app or Add to Home screen.</p></div></div>
      <div class="step"><span>2</span><div><b>Long-press its app icon</b><p>Choose “Add spend” for a direct expense form. You can drag that shortcut onto the home screen.</p></div></div>
      <div class="step"><span>3</span><div><b>Pixel option: Quick Tap</b><p>Settings → System → Gestures → Quick Tap → Open app → Our DHAN. The direct home-screen shortcut is still the fastest route to Add Spend.</p></div></div>
    </div>`;
  }
  return `<div class="steps">
    <div class="step"><span>1</span><div><b>Create an Apple Shortcut</b><p>In Shortcuts, create “Log Spend,” add the Open URLs action, and paste the quick link below.</p></div></div>
    <div class="step"><span>2</span><div><b>Choose Back Tap</b><p>Settings → Accessibility → Touch → Back Tap → Double Tap → Log Spend.</p></div></div>
    <div class="step"><span>3</span><div><b>Stay signed in</b><p>A double tap will open the private Add Spend form. The first visit may ask you to sign in.</p></div></div>
  </div>`;
}

function openShortcutHelp(platform = /Android/i.test(navigator.userAgent) ? 'android' : 'iphone') {
  openModal('Fast expense shortcut', `<div class="shortcutTabs"><button id="shortcutIphone" class="${platform === 'iphone' ? 'active' : ''}" onclick="switchShortcutTab('iphone')">iPhone Back Tap</button><button id="shortcutAndroid" class="${platform === 'android' ? 'active' : ''}" onclick="switchShortcutTab('android')">Android</button></div><div id="shortcutPanel">${shortcutPanel(platform)}</div><div class="form" style="margin-top:15px"><label>Direct Add Spend link<input id="quickExpenseLink" readonly value="${esc(quickExpenseUrl())}"></label><div class="buttonRow"><button class="secondary compact" onclick="copyQuickLink()">Copy link</button><button class="primary compact" onclick="shareQuickLink()">Share</button></div><div class="friendlyNote">This uses only the website and your phone’s built-in shortcut features. It stays free and does not use ChatGPT.</div></div>`);
}

function switchShortcutTab(platform) {
  $('shortcutPanel').innerHTML = shortcutPanel(platform);
  $('shortcutIphone').classList.toggle('active', platform === 'iphone');
  $('shortcutAndroid').classList.toggle('active', platform === 'android');
}

async function copyQuickLink() {
  try { await navigator.clipboard.writeText(quickExpenseUrl()); toast('Quick link copied ✓'); }
  catch (_error) { $('quickExpenseLink')?.select(); document.execCommand('copy'); toast('Quick link copied ✓'); }
}

async function shareQuickLink() {
  if (navigator.share) {
    try { await navigator.share({ title: 'Our DHAN · Add Spend', text: 'Quick expense entry for Our DHAN', url: quickExpenseUrl() }); }
    catch (_error) { /* User cancelled. */ }
  } else copyQuickLink();
}

function downloadFile(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function humanBytes(bytes) {
  const value = Number(bytes || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 ** 2).toFixed(1)} MB`;
}

function backupRecordCounts() {
  return Object.fromEntries(['transactions', 'accounts', 'assets', 'debts', 'goals', 'contributions', 'recurring', 'snapshots', 'checkups', 'sinkingFunds', 'weeklyReviews']
    .map(key => [key, state[key]?.length || 0]));
}

function backupBody() {
  return {
    format: 'our-dhan-portable-backup', formatVersion: 1, appVersion: VERSION,
    exportedAt: new Date().toISOString(), household: 'Our DHAN',
    recovery: 'Open Our DHAN and choose Restore backup. The data is plain JSON so it can also be read without this app.',
    recordCounts: backupRecordCounts(), data: state
  };
}

function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(item => item === undefined ? 'null' : canonicalJson(item)).join(',')}]`;
  return `{${Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

async function sha256Hex(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function compressBackupBytes(bytes) {
  if (!('CompressionStream' in window)) return { bytes, compression: 'none' };
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return { bytes: new Uint8Array(await new Response(stream).arrayBuffer()), compression: 'gzip' };
}

async function streamBytesWithLimit(stream, limit = 100 * 1024 * 1024) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel(); throw new Error('The expanded backup is unexpectedly large.'); }
    chunks.push(value);
  }
  const output = new Uint8Array(total);
  let offset = 0;
  chunks.forEach(chunk => { output.set(chunk, offset); offset += chunk.byteLength; });
  return output;
}

async function decompressBackupBytes(bytes, compression) {
  if (compression === 'none') {
    if (bytes.byteLength > 100 * 1024 * 1024) throw new Error('The backup is unexpectedly large.');
    return bytes;
  }
  if (compression !== 'gzip' || !('DecompressionStream' in window)) throw new Error('This browser cannot open the compressed backup.');
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return streamBytesWithLimit(stream);
}

async function backupEncryptionKey(passphrase, salt, iterations, usages) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    usages
  );
}

function recordBackupCreated(checksum, createdAt) {
  state.settings.lastBackupAt = createdAt;
  state.settings.lastBackupHash = checksum;
  cache();
  if (db && householdId) {
    enqueue({ action: 'settings', row: settingsRow() });
    flushPending().then(ok => { if (ok) loadRemote(); });
  }
}

async function exportBackup(label = '', quiet = false) {
  const body = backupBody();
  const canonical = canonicalJson(body);
  const checksum = await sha256Hex(canonical);
  const backup = { ...body, integrity: { algorithm: 'SHA-256', value: checksum } };
  downloadFile(`our-dhan-${label ? `${label}-` : 'backup-'}${today()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  recordBackupCreated(checksum, body.exportedAt);
  if (!quiet) toast('Readable backup downloaded ✓');
}

function openPrivateBackupForm() {
  openModal('Create private backup', `<form id="privateBackupForm" class="form">
    <section class="flowStep">
      <div class="friendlyNote">Recommended. Your complete backup is compressed, then locked with a passphrase before it leaves this phone.</div>
      <label>Backup passphrase<input id="backupPassphrase" type="password" minlength="10" maxlength="128" autocomplete="new-password" required><small class="fieldHint">Use at least 10 characters. It is never stored or sent anywhere.</small></label>
      <label>Repeat passphrase<input id="backupPassphraseAgain" type="password" minlength="10" maxlength="128" autocomplete="new-password" required></label>
      <div class="warningNote">If this passphrase is lost, nobody can recover the backup. Keep it in your password manager.</div>
      <button class="primary" type="submit">Lock and download</button>
    </section>
  </form>`);
  $('privateBackupForm').onsubmit = async event => {
    event.preventDefault();
    const passphrase = $('backupPassphrase').value;
    if (passphrase !== $('backupPassphraseAgain').value) { toast('The passphrases do not match.'); return; }
    const button = event.submitter;
    if (button) { button.disabled = true; button.textContent = 'Protecting…'; }
    try {
      const body = backupBody();
      const plain = new TextEncoder().encode(JSON.stringify(body));
      const checksum = await sha256Hex(canonicalJson(body));
      const compressed = await compressBackupBytes(plain);
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const iterations = 310000;
      const key = await backupEncryptionKey(passphrase, salt, iterations, ['encrypt']);
      const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, compressed.bytes));
      const envelope = {
        format: 'our-dhan-private-backup', formatVersion: 1, appVersion: VERSION, createdAt: body.exportedAt,
        encryption: { cipher: 'AES-256-GCM', kdf: 'PBKDF2-HMAC-SHA-256', iterations, salt: bytesToBase64(salt), iv: bytesToBase64(iv) },
        compression: compressed.compression, ciphertext: bytesToBase64(ciphertext)
      };
      downloadFile(`our-dhan-private-${today()}.odhan`, JSON.stringify(envelope), 'application/vnd.our-dhan.backup+json');
      recordBackupCreated(checksum, body.exportedAt);
      closeModal();
      toast(`Private backup downloaded · ${humanBytes(new Blob([JSON.stringify(envelope)]).size)} ✓`);
    } catch (_error) {
      if (button) { button.disabled = false; button.textContent = 'Lock and download'; }
      toast('This phone could not create the private backup.');
    }
  };
}

function openBackupCenter() {
  const bytes = new Blob([JSON.stringify(state)]).size;
  const last = state.settings.lastBackupAt ? formatDate(state.settings.lastBackupAt.slice(0, 10)) : 'No verified backup yet';
  openModal('Backup & data safety', `<div class="backupCenter">
    <div class="backupHealth"><div><span>Current data</span><b>${humanBytes(bytes)}</b><small>${state.transactions.length.toLocaleString('en-US')} transaction records</small></div><div><span>Last backup</span><b>${esc(last)}</b><small>${state.settings.lastBackupHash ? 'Integrity recorded ✓' : 'Make two copies'}</small></div></div>
    <div class="backupChoice recommended"><div><i>🔒</i><span><b>Private backup</b><small>Compressed and encrypted on this phone</small></span></div><button class="primary compact" onclick="openPrivateBackupForm()">Download</button></div>
    <div class="backupChoice"><div><i>⌘</i><span><b>Readable JSON</b><small>Most future-proof; anyone with the file can read it</small></span></div><button class="secondary compact" onclick="exportBackup()">Download</button></div>
    <div class="backupChoice"><div><i>↥</i><span><b>Restore a copy</b><small>Supports .odhan and older Our DHAN JSON files</small></span></div><button class="secondary compact" onclick="chooseBackupFile()">Choose file</button></div>
    <div class="friendlyNote">Keep one private backup in each of two places you control, such as your phone and a personal drive. Our DHAN never uploads these backup files.</div>
    <a class="recoveryLink" href="recovery.html" target="_blank" rel="noopener">Open the independent recovery tool <span>›</span></a>
    <button type="button" class="secondary wide" onclick="closeModal()">Done</button>
  </div>`);
}

function chooseBackupFile() {
  const input = $('backupFile');
  input.value = '';
  input.click();
}

function validateBackupData(data, version) {
  if (!data || typeof data !== 'object') return 'This file has no budget data.';
  if (!(version >= 7 && version <= VERSION)) return `Only Our Budget v7–v8 or Our DHAN v${VERSION} backups can be restored safely.`;
  const arrayKeys = ['transactions', 'goals', 'debts', 'assets', 'accounts', 'recurring', 'contributions', 'snapshots'];
  for (const key of arrayKeys) {
    if (!Array.isArray(data[key])) return `The ${key} section is missing.`;
    if (data[key].length > 250000) return `The ${key} section is unexpectedly large.`;
  }
  for (const key of ['checkups', 'sinkingFunds', 'weeklyReviews']) {
    if (data[key] != null && !Array.isArray(data[key])) return `The ${key} section is invalid.`;
    if ((data[key]?.length || 0) > 250000) return `The ${key} section is unexpectedly large.`;
    if (data[key] == null) data[key] = [];
  }
  const allRecords = [...arrayKeys, 'checkups', 'sinkingFunds', 'weeklyReviews'].flatMap(key => data[key]);
  if (allRecords.some(item => !item || typeof item !== 'object' || ('id' in item && typeof item.id !== 'string'))) return 'One or more records are invalid.';
  const accountIds = new Set([...state.accounts, ...data.accounts].map(item => item.id));
  const debtIds = new Set([...state.debts, ...data.debts].map(item => item.id));
  const goalIds = new Set([...state.goals, ...data.goals].map(item => item.id));
  const recurringIds = new Set([...state.recurring, ...data.recurring].map(item => item.id));
  const brokenLink = data.transactions.some(item =>
    (item.accountId && !accountIds.has(item.accountId)) || (item.toAccountId && !accountIds.has(item.toAccountId)) ||
    (item.debtId && !debtIds.has(item.debtId)) || (item.recurringItemId && !recurringIds.has(item.recurringItemId))
  ) || data.contributions.some(item => !goalIds.has(item.goalId) || (item.accountId && !accountIds.has(item.accountId)));
  if (brokenLink) return 'This backup contains a link to a missing account, debt, goal or regular item.';
  return '';
}

async function verifyReadableBackup(payload) {
  if (!payload?.integrity) return 'Older backup · no checksum';
  if (payload.integrity.algorithm !== 'SHA-256' || !/^[0-9a-f]{64}$/.test(payload.integrity.value || '')) throw new Error('Invalid backup checksum.');
  const { integrity, ...body } = payload;
  const actual = await sha256Hex(canonicalJson(body));
  if (actual !== integrity.value) throw new Error('The backup changed or is damaged.');
  return 'Integrity verified ✓';
}

function prepareBackupRestore(payload, verification) {
  const version = Number(payload?.appVersion || payload?.data?.version || 0);
  const error = validateBackupData(payload?.data, version);
  if (error) { toast(error); return; }
  pendingRestoreData = normalizeState(payload.data);
  const data = pendingRestoreData;
  openModal('Restore backup', `<div class="form">
    <div class="friendlyNote">${esc(verification)}. A safety copy of today’s data downloads first. Restore merges this file into the household and keeps newer records.</div>
    <div class="restorePreview">
      <div><span>Transactions</span><b>${data.transactions.length.toLocaleString('en-US')}</b></div>
      <div><span>Accounts</span><b>${data.accounts.length}</b></div>
      <div><span>Plans</span><b>${data.goals.length + data.debts.length}</b></div>
      <div><span>Regular items</span><b>${data.recurring.length}</b></div>
      <div><span>Assets</span><b>${data.assets.length}</b></div>
      <div><span>Snapshots</span><b>${data.snapshots.length.toLocaleString('en-US')}</b></div>
    </div>
    <div class="warningNote">Keep this page open until the restore finishes. Nothing is restored while offline.</div>
    <button id="restoreConfirm" class="primary" onclick="confirmBackupRestore()">Download safety copy and restore</button>
    <button class="secondary" onclick="pendingRestoreData=null;closeModal()">Cancel</button>
  </div>`);
}

async function decryptSelectedBackup() {
  const envelope = pendingEncryptedBackup;
  if (!envelope) return;
  const passphrase = $('restorePassphrase').value;
  const button = $('decryptBackupButton');
  if (button) { button.disabled = true; button.textContent = 'Unlocking…'; }
  try {
    const encryption = envelope.encryption || {};
    const iterations = Number(encryption.iterations);
    if (encryption.cipher !== 'AES-256-GCM' || encryption.kdf !== 'PBKDF2-HMAC-SHA-256' || iterations < 100000 || iterations > 2000000) throw new Error('Unsupported encryption settings.');
    const salt = base64ToBytes(encryption.salt || '');
    const iv = base64ToBytes(encryption.iv || '');
    const key = await backupEncryptionKey(passphrase, salt, iterations, ['decrypt']);
    const decrypted = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, base64ToBytes(envelope.ciphertext || '')));
    const plain = await decompressBackupBytes(decrypted, envelope.compression || 'none');
    const payload = safeParse(new TextDecoder().decode(plain));
    if (!payload) throw new Error('Invalid backup payload.');
    pendingEncryptedBackup = null;
    prepareBackupRestore(payload, 'Private backup unlocked and authenticated');
  } catch (_error) {
    if (button) { button.disabled = false; button.textContent = 'Unlock backup'; }
    toast('Wrong passphrase or damaged backup.');
  }
}

async function handleBackupFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) { toast('Backup files must be under 50 MB.'); return; }
  try {
    const payload = safeParse(await file.text());
    if (!payload) throw new Error('Invalid JSON.');
    if (payload.format === 'our-dhan-private-backup') {
      pendingEncryptedBackup = payload;
      openModal('Unlock private backup', `<form class="form" onsubmit="event.preventDefault();decryptSelectedBackup()"><section class="flowStep"><div class="friendlyNote">This file is encrypted. Enter the passphrase used when it was created.</div><label>Backup passphrase<input id="restorePassphrase" type="password" minlength="10" maxlength="128" autocomplete="current-password" required autofocus></label><button id="decryptBackupButton" class="primary" type="submit">Unlock backup</button><button class="secondary" type="button" onclick="pendingEncryptedBackup=null;closeModal()">Cancel</button></section></form>`);
      return;
    }
    prepareBackupRestore(payload, await verifyReadableBackup(payload));
  } catch (error) { toast(error?.message || 'This backup could not be read.'); }
}

function accountRestoreRow(account) {
  return { id: account.id, household_id: householdId, name: String(account.name || '').trim(), account_type: account.type, currency: cleanCurrency(account.currency), opening_balance: Number(account.openingBalance || 0), opening_date: account.openingDate, notes: account.notes || null, active: account.active !== false, updated_at: new Date().toISOString() };
}
function goalRestoreRow(goal, saved = goal.saved) {
  return { id: goal.id, household_id: householdId, name: String(goal.name || '').trim(), target: Number(goal.target || 0), saved: Number(saved || 0), currency: cleanCurrency(goal.currency), due_date: goal.due || null, active: goal.active !== false, updated_at: new Date().toISOString() };
}
function debtRestoreRow(debt, remaining = debt.remaining) {
  return { id: debt.id, household_id: householdId, name: String(debt.name || '').trim(), original_amount: Number(debt.original || 0), remaining_amount: Number(remaining || 0), currency: cleanCurrency(debt.currency), due_date: debt.due || null, annual_interest_rate: Number(debt.apr || 0), minimum_payment: Number(debt.minimum || 0), payment_day: debt.paymentDay || null, active: debt.active !== false, updated_at: new Date().toISOString() };
}

function addRestoreBatches(operations, table, rows, onConflict = '') {
  const size = 500;
  for (let index = 0; index < rows.length; index += size) {
    operations.push({ action: 'bulkUpsert', table, rows: rows.slice(index, index + size), onConflict });
  }
}

async function confirmBackupRestore() {
  const data = pendingRestoreData;
  if (!data || !db || !householdId) return;
  if (!navigator.onLine) { toast('Reconnect before restoring a backup.'); return; }
  if (pending().length && !(await flushPending())) { toast('Waiting changes must sync before restore.'); return; }
  const button = $('restoreConfirm');
  if (button) { button.disabled = true; button.textContent = 'Restoring…'; }
  await exportBackup('before-restore', true);
  const operations = [];
  operations.push({ action: 'settings', row: {
    household_id: householdId, base_currency: data.settings.base, payday_day: data.settings.paydayDay,
    fun_mode: data.settings.funMode !== false, debt_strategy: data.settings.debtStrategy,
    usd_to_aed: data.settings.rates.AED, usd_to_mvr: data.settings.rates.MVR, usd_to_inr: data.settings.rates.INR
  } });
  const budgetRows = Object.entries(data.budgets).map(([category, budget]) => ({ household_id: householdId, category, amount: Number(budget.amount || 0), currency: cleanCurrency(budget.currency) }));
  if (budgetRows.length) operations.push({ action: 'budget', rows: budgetRows });
  addRestoreBatches(operations, 'accounts', data.accounts.map(accountRestoreRow));
  addRestoreBatches(operations, 'goals', data.goals.map(goal => goalRestoreRow(goal, 0)));
  addRestoreBatches(operations, 'debts', data.debts.map(debt => debtRestoreRow(debt, debt.original)));
  addRestoreBatches(operations, 'recurring_items', data.recurring.map(item => ({
    id: item.id, household_id: householdId, created_by: currentUser.id, name: item.name, kind: item.kind,
    amount: Number(item.amount), currency: cleanCurrency(item.currency), category: item.category, paid_by: item.paidBy || 'Shared',
    account_id: item.accountId || null, day_of_month: Number(item.day), note: item.note || null, active: item.active !== false, updated_at: new Date().toISOString()
  })));
  addRestoreBatches(operations, 'transactions', data.transactions.map(item => transactionRow({
    id: item.id, type: item.type, amount: Number(item.amount), currency: cleanCurrency(item.currency), category: item.category,
    paidBy: item.paidBy || 'Shared', accountId: item.accountId || '', account: item.account || '', toAccountId: item.toAccountId || '',
    toAmount: item.toAmount == null ? null : Number(item.toAmount), debtId: item.debtId || '', debtPrincipal: item.debtPrincipal == null ? null : Number(item.debtPrincipal),
    debtInterest: Number(item.debtInterest || 0), recurringItemId: item.recurringItemId || '', recurringMonth: item.recurringMonth || '',
    date: item.date, note: item.note || '', createdAt: item.createdAt || new Date().toISOString()
  })));
  addRestoreBatches(operations, 'goal_contributions', data.contributions.map(item => ({
    id: item.id, household_id: householdId, goal_id: item.goalId, account_id: item.accountId || null, user_id: currentUser.id,
    amount: Number(item.amount), currency: cleanCurrency(item.currency), date: item.date, note: item.note || null, updated_at: new Date().toISOString()
  })));
  addRestoreBatches(operations, 'debts', data.debts.map(debt => debtRestoreRow(debt)));
  addRestoreBatches(operations, 'goals', data.goals.map(goal => goalRestoreRow(goal)));
  addRestoreBatches(operations, 'assets', data.assets.map(item => ({
    id: item.id, household_id: householdId, user_id: currentUser.id, name: item.name, asset_type: item.type,
    symbol: item.symbol || null, quantity: Number(item.quantity || 0), currency: cleanCurrency(item.currency),
    manual_value: item.manualValue == null ? null : Number(item.manualValue),
    cost_basis: item.costBasis == null ? null : Number(item.costBasis),
    cost_currency: cleanCurrency(item.costCurrency) || cleanCurrency(item.currency) || state.settings.base,
    acquired_date: item.acquiredDate || null, notes: item.notes || null, updated_at: new Date().toISOString()
  })));
  const snapshotRows = data.snapshots.map(item => {
    const existing = state.snapshots.find(snapshot => snapshot.date === item.date);
    return { id: existing?.id || item.id, household_id: householdId, snapshot_date: item.date, cash_usd: Number(item.cashUSD), assets_usd: Number(item.assetsUSD), debt_usd: Number(item.debtUSD), net_worth_usd: Number(item.netWorthUSD) };
  });
  addRestoreBatches(operations, 'net_worth_snapshots', snapshotRows, 'household_id,snapshot_date');
  const checkupRows = data.checkups.map(item => {
    const existing = state.checkups.find(checkup => checkup.month === item.month);
    return { id: existing?.id || item.id, household_id: householdId, month: item.month, completed_by: currentUser.id, account_count: Number(item.accountCount || 0), adjustment_total_usd: Number(item.adjustmentUSD || 0), note: item.note || null, focus: item.focus || null, closed_at: item.closedAt || null, balances_checked_at: item.balancesCheckedAt || null, completed_at: item.completedAt || new Date().toISOString(), updated_at: new Date().toISOString() };
  });
  addRestoreBatches(operations, 'monthly_checkups', checkupRows, 'household_id,month');
  addRestoreBatches(operations, 'sinking_funds', data.sinkingFunds.map(item => ({ id: item.id, household_id: householdId, created_by: currentUser.id, name: item.name, target_amount: Number(item.target), saved_amount: Number(item.saved || 0), currency: cleanCurrency(item.currency), due_date: item.due || null, last_reserved_month: item.lastReservedMonth || null, note: item.note || null, active: item.active !== false, updated_at: new Date().toISOString() })));
  addRestoreBatches(operations, 'weekly_money_dates', data.weeklyReviews.map(item => ({ id: item.id, household_id: householdId, week_start: item.weekStart, reviewed_by: currentUser.id, win: item.win || null, next_action: item.nextAction || null, completed_at: item.completedAt || new Date().toISOString(), updated_at: new Date().toISOString() })), 'household_id,week_start');
  try {
    for (let index = 0; index < operations.length; index += 1) {
      const operation = operations[index];
      if (button) button.textContent = `Restoring ${Math.round(index / Math.max(1, operations.length) * 100)}%…`;
      const { error } = await runOperation(operation);
      if (error) throw error;
    }
    pendingRestoreData = null;
    state.settings.lastCurrency = data.settings.lastCurrency;
    state.prices = data.prices;
    cache();
    await loadRemote();
    closeModal();
    toast('Backup restored safely ✓');
    celebrate();
    await ensureTodaySnapshot();
  } catch (error) {
    if (button) { button.disabled = false; button.textContent = 'Retry restore'; }
    toast(`Restore stopped: ${error?.message || 'unknown error'}`);
    await loadRemote();
  }
}

function csvCell(value) {
  const text = String(value ?? '');
  const numeric = /^\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*$/.test(text);
  const safe = !numeric && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}
function exportTransactionsCsv() {
  const headers = ['Date', 'Type', 'Category', 'Amount', 'Currency', 'Paid by', 'From account', 'To account', 'Amount received', 'Debt principal', 'Note'];
  const lines = [headers, ...[...state.transactions].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.type, t.category, t.amount, t.currency, t.paidBy, accountName(t.accountId) || t.account, accountName(t.toAccountId), t.toAmount ?? '', t.debtPrincipal ?? '', t.note])];
  downloadFile(`our-dhan-transactions-${today()}.csv`, lines.map(row => row.map(csvCell).join(',')).join('\n'), 'text/csv;charset=utf-8');
  toast('Transaction CSV downloaded ✓');
}

async function signOut() {
  if (db) await db.auth.signOut();
  showAuth();
}

$('modal').addEventListener('click', event => { if (event.target === $('modal')) closeModal(); });
$('sakhiTourModal').addEventListener('click', event => { if (event.target === $('sakhiTourModal')) closeSakhiTour(); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !$('sakhiTourModal').classList.contains('hidden')) { closeSakhiTour(); return; }
  if (event.key === 'Escape' && !$('modal').classList.contains('hidden')) { closeModal(); return; }
});
const wheelObserver = new MutationObserver(mutations => mutations.forEach(mutation => mutation.addedNodes.forEach(node => {
  if (node.nodeType === Node.ELEMENT_NODE) prepareInlineControls(node);
})));
wheelObserver.observe(document.body, { childList: true, subtree: true });
prepareInlineControls();
setupFormFlow($('settingsFlow'));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
render();
showPage('today');
boot();
