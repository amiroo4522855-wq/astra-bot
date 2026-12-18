/* Mine Souls: deterministic, local economy and game rules for Astra Services. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AstraMineSouls = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const VERSION = 1, STORAGE_KEY = 'ax_mine_souls_v1', UNIT = 1000000;
  const MAX_SOULS = 1000000000, MAX_MONEY = 1000000000000, MAX_HISTORY = 60, MAX_REFERRALS = 500;
  const ENERGY_MAX = 100, ENERGY_COST = 2, BASE_POWER = 2, BASE_COOLDOWN = 700, BASE_REGEN = 8000;
  const DAILY_REWARD = 100, REFERRAL_REWARD = 50, REFERRAL_WELCOME = 100;
  const RATES = Object.freeze({ TON: 10, USDT: 50 }); // micro-units per soul; 100 souls = 0.001 TON / 0.005 USDT
  const MILESTONES = Object.freeze([
    Object.freeze({ count: 3, reward: 150 }),
    Object.freeze({ count: 10, reward: 500 }),
    Object.freeze({ count: 25, reward: 1500 })
  ]);
  const WHEEL = Object.freeze([
    Object.freeze({ id: 'empty', label: 'پوچ', kind: 'empty', weight: 26, color: '#28354d', ink: '#d8e4ff' }),
    Object.freeze({ id: 'ton005', label: '0.05 TON', kind: 'prize', currency: 'TON', amount: 50000, weight: 22, color: '#58d9ff', ink: '#082337' }),
    Object.freeze({ id: 'ton5', label: '5 TON', kind: 'prize', currency: 'TON', amount: 5000000, weight: 1, color: '#f8cf75', ink: '#35200a' }),
    Object.freeze({ id: 'usdt5', label: '5 USDT', kind: 'prize', currency: 'USDT', amount: 5000000, weight: 3, color: '#46d8a0', ink: '#062b22' }),
    Object.freeze({ id: 'retry', label: 'شانس دوباره', kind: 'retry', weight: 22, color: '#8b91ff', ink: '#111638' }),
    Object.freeze({ id: 'ton0855', label: '0.855 TON', kind: 'prize', currency: 'TON', amount: 855000, weight: 8, color: '#f29bc8', ink: '#35102b' }),
    Object.freeze({ id: 'ton01', label: '0.1 TON', kind: 'prize', currency: 'TON', amount: 100000, weight: 12, color: '#9ce8ee', ink: '#082b31' }),
    Object.freeze({ id: 'usdt1', label: '1 USDT', kind: 'prize', currency: 'USDT', amount: 1000000, weight: 6, color: '#a78bfa', ink: '#20123f' })
  ]);
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const integer = (n, fallback = 0, max = MAX_SOULS) => Number.isFinite(Number(n)) ? clamp(Math.floor(Number(n)), 0, max) : fallback;
  const timestamp = (n, fallback = 0) => Number.isFinite(Number(n)) ? clamp(Math.floor(Number(n)), 0, 8640000000000000) : fallback;
  function dayKey(now) {
    const d = new Date(now);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function random(rng) {
    if (typeof rng === 'function') { const n = rng(); if (Number.isFinite(n)) return clamp(n, 0, .999999999); }
    if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
      try { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) {}
    }
    return Math.random();
  }
  function code() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let value = '';
    for (let i = 0; i < 6; i++) value += alphabet[Math.floor(random() * alphabet.length)];
    return 'MS-' + value;
  }
  function normalizeCode(value) {
    return String(value == null ? '' : value).trim().replace(/^@/, '').replace(/[\s\u200c\u200d]+/g, '').toUpperCase().slice(0, 32);
  }
  function validCode(value) { return /^[\p{L}\p{N}_-]{3,32}$/u.test(value); }
  function newState(now = Date.now()) {
    return { version: VERSION, referralCode: code(), sponsor: '', souls: 0, totalSouls: 0, taps: 0, energy: ENERGY_MAX, energyAt: now, lastTap: 0, balances: { TON: 0, USDT: 0 }, income: { TON: 0, USDT: 0 }, referrals: [], claimedMilestones: [], spinTickets: 1, lastDailySpin: dayKey(now), dailyClaimed: '', lastWheel: null, history: [], withdrawals: [], seq: 0 };
  }
  function sanitize(value, now = Date.now()) {
    const base = newState(now), s = value && typeof value === 'object' ? value : {};
    if (!value || typeof value !== 'object') return base;
    const own = normalizeCode(s.referralCode);
    const out = Object.assign({}, base, {
      referralCode: validCode(own) ? own : base.referralCode,
      sponsor: validCode(normalizeCode(s.sponsor)) ? normalizeCode(s.sponsor) : '', souls: integer(s.souls), totalSouls: integer(s.totalSouls), taps: integer(s.taps),
      energy: integer(s.energy, ENERGY_MAX, ENERGY_MAX), energyAt: timestamp(s.energyAt, now), lastTap: timestamp(s.lastTap),
      balances: { TON: integer(s.balances && s.balances.TON, 0, MAX_MONEY), USDT: integer(s.balances && s.balances.USDT, 0, MAX_MONEY) },
      income: { TON: integer(s.income && s.income.TON, 0, MAX_MONEY), USDT: integer(s.income && s.income.USDT, 0, MAX_MONEY) },
      spinTickets: integer(s.spinTickets, 1, 99), lastDailySpin: typeof s.lastDailySpin === 'string' ? s.lastDailySpin.slice(0, 10) : base.lastDailySpin,
      dailyClaimed: typeof s.dailyClaimed === 'string' ? s.dailyClaimed.slice(0, 10) : '', seq: integer(s.seq, 0, 1000000000)
    });
    if (s.energy == null) out.energy = ENERGY_MAX;
    if (s.spinTickets == null) out.spinTickets = 1;
    if (out.totalSouls < out.souls) out.totalSouls = out.souls;
    const seen = new Set();
    out.referrals = (Array.isArray(s.referrals) ? s.referrals : []).filter(r => r && typeof r === 'object').map(r => ({ id: normalizeCode(r.id), name: String(r.name || r.id || '').trim().slice(0, 32), at: timestamp(r.at, now) })).filter(r => r.id && validCode(r.id) && !seen.has(r.id) && (seen.add(r.id), true)).slice(0, MAX_REFERRALS);
    out.claimedMilestones = Array.isArray(s.claimedMilestones) ? [...new Set(s.claimedMilestones.map(n => Number(n)).filter(n => MILESTONES.some(m => m.count === n)))] : [];
    out.history = (Array.isArray(s.history) ? s.history : []).filter(h => h && typeof h === 'object' && typeof h.type === 'string').map(h => ({ id: String(h.id || '').slice(0, 64), type: String(h.type).slice(0, 24), amount: integer(h.amount, 0, MAX_MONEY), currency: h.currency === 'USDT' ? 'USDT' : h.currency === 'TON' ? 'TON' : 'SOUL', at: timestamp(h.at, now), text: String(h.text || '').slice(0, 120) })).slice(0, MAX_HISTORY);
    out.withdrawals = (Array.isArray(s.withdrawals) ? s.withdrawals : []).filter(w => w && typeof w === 'object').map(w => ({ id: String(w.id || '').slice(0, 64), amount: integer(w.amount, 0, MAX_MONEY), currency: w.currency === 'USDT' ? 'USDT' : 'TON', address: String(w.address || '').slice(0, 128), network: w.currency === 'USDT' ? (w.network === 'ERC20' ? 'ERC20' : 'TRC20') : 'TON', memo: String(w.memo || '').slice(0, 64), at: timestamp(w.at, now), status: 'pending' })).filter(w => w.id && w.amount > 0 && w.address).slice(0, MAX_HISTORY);
    if (s.lastWheel && typeof s.lastWheel === 'object' && WHEEL.some(w => w.id === s.lastWheel.id)) out.lastWheel = { id: s.lastWheel.id, at: timestamp(s.lastWheel.at, now) };
    return out;
  }
  function load(storage, now = Date.now()) {
    try { const raw = storage && storage.getItem(STORAGE_KEY); return sanitize(raw ? JSON.parse(raw) : null, now); } catch (e) { return newState(now); }
  }
  function save(storage, state) {
    try { if (!storage) return false; storage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
  }
  function stats(state) {
    const count = Array.isArray(state.referrals) ? state.referrals.length : 0;
    return { count, power: BASE_POWER + Math.min(8, count), cooldown: Math.max(280, BASE_COOLDOWN - count * 15), regen: Math.max(2000, BASE_REGEN - Math.floor(count / 5) * 1000), chance: 52 + Math.min(20, count * 2) };
  }
  function addHistory(state, entry, now) {
    state.seq = (state.seq || 0) + 1;
    state.history.unshift(Object.assign({ id: now.toString(36) + '-' + state.seq.toString(36), at: now }, entry));
    state.history = state.history.slice(0, MAX_HISTORY);
  }
  function ensureDaily(state, now = Date.now()) {
    const today = dayKey(now);
    if (state.lastDailySpin !== today) { state.spinTickets = Math.min(99, state.spinTickets + 1); state.lastDailySpin = today; return true; }
    return false;
  }
  function regenerate(state, now = Date.now()) {
    const speed = stats(state).regen;
    if (state.energy >= ENERGY_MAX) { state.energyAt = now; return false; }
    const elapsed = Math.max(0, now - state.energyAt), gained = Math.floor(elapsed / speed);
    if (!gained) return false;
    state.energy = Math.min(ENERGY_MAX, state.energy + gained);
    state.energyAt = state.energy === ENERGY_MAX ? now : state.energyAt + gained * speed;
    return true;
  }
  function tap(state, now = Date.now()) {
    regenerate(state, now);
    const s = stats(state), remaining = Math.max(0, s.cooldown - (now - state.lastTap));
    if (remaining && state.taps) return { ok: false, reason: 'cooldown', remaining };
    if (state.energy < ENERGY_COST) return { ok: false, reason: 'energy', remaining: Math.max(0, s.regen - (now - state.energyAt)) };
    state.energy -= ENERGY_COST; state.lastTap = now; state.taps++; state.souls = Math.min(MAX_SOULS, state.souls + s.power); state.totalSouls = Math.min(MAX_SOULS, state.totalSouls + s.power);
    return { ok: true, amount: s.power, energy: state.energy };
  }
  function claimDaily(state, now = Date.now()) {
    const today = dayKey(now);
    if (state.dailyClaimed === today) return { ok: false, reason: 'claimed' };
    state.dailyClaimed = today; state.souls = Math.min(MAX_SOULS, state.souls + DAILY_REWARD); state.totalSouls = Math.min(MAX_SOULS, state.totalSouls + DAILY_REWARD);
    addHistory(state, { type: 'daily', amount: DAILY_REWARD, currency: 'SOUL', text: 'پاداش روزانه' }, now);
    return { ok: true, amount: DAILY_REWARD };
  }
  function addReferral(state, identifier, now = Date.now()) {
    const id = normalizeCode(identifier);
    if (!validCode(id)) return { ok: false, reason: 'invalid' };
    if (id === state.referralCode) return { ok: false, reason: 'self' };
    if (id === state.sponsor) return { ok: false, reason: 'sponsor' };
    if (state.referrals.some(r => r.id === id)) return { ok: false, reason: 'duplicate' };
    if (state.referrals.length >= MAX_REFERRALS) return { ok: false, reason: 'limit' };
    state.referrals.unshift({ id, name: String(identifier).trim().replace(/^@/, '').slice(0, 32), at: now });
    state.souls = Math.min(MAX_SOULS, state.souls + REFERRAL_REWARD); state.totalSouls = Math.min(MAX_SOULS, state.totalSouls + REFERRAL_REWARD);
    if (state.referrals.length % 3 === 0) state.spinTickets = Math.min(99, state.spinTickets + 1);
    addHistory(state, { type: 'referral', amount: REFERRAL_REWARD, currency: 'SOUL', text: 'پاداش دعوت' }, now);
    return { ok: true, amount: REFERRAL_REWARD, count: state.referrals.length };
  }
  function acceptReferral(state, identifier, now = Date.now()) {
    const id = normalizeCode(identifier);
    if (!validCode(id)) return { ok: false, reason: 'invalid' };
    if (id === state.referralCode) return { ok: false, reason: 'self' };
    if (state.sponsor) return { ok: false, reason: state.sponsor === id ? 'already' : 'sponsor' };
    state.sponsor = id; state.souls = Math.min(MAX_SOULS, state.souls + REFERRAL_WELCOME); state.totalSouls = Math.min(MAX_SOULS, state.totalSouls + REFERRAL_WELCOME);
    addHistory(state, { type: 'welcome', amount: REFERRAL_WELCOME, currency: 'SOUL', text: 'پاداش ورود با دعوت' }, now);
    return { ok: true, amount: REFERRAL_WELCOME };
  }
  function claimMilestone(state, count, now = Date.now()) {
    const milestone = MILESTONES.find(m => m.count === Number(count));
    if (!milestone) return { ok: false, reason: 'invalid' };
    if (state.referrals.length < milestone.count) return { ok: false, reason: 'locked' };
    if (state.claimedMilestones.includes(milestone.count)) return { ok: false, reason: 'claimed' };
    state.claimedMilestones.push(milestone.count); state.souls = Math.min(MAX_SOULS, state.souls + milestone.reward); state.totalSouls = Math.min(MAX_SOULS, state.totalSouls + milestone.reward);
    addHistory(state, { type: 'milestone', amount: milestone.reward, currency: 'SOUL', text: 'جایزهٔ ' + milestone.count + ' زیرمجموعه' }, now);
    return { ok: true, amount: milestone.reward };
  }
  function wheelWeights(state) {
    const boost = stats(state).chance - 52, miss = WHEEL.filter(w => w.kind !== 'prize'), prizes = WHEEL.filter(w => w.kind === 'prize');
    const totalMiss = miss.reduce((n, w) => n + w.weight, 0), totalPrize = prizes.reduce((n, w) => n + w.weight, 0);
    return WHEEL.map(w => ({ id: w.id, weight: w.kind === 'prize' ? w.weight + boost * w.weight / totalPrize : w.weight - boost * w.weight / totalMiss }));
  }
  function pickWheel(state, rng) {
    const weights = wheelWeights(state), total = weights.reduce((n, w) => n + w.weight, 0);
    let pick = random(rng) * total;
    for (const weight of weights) { pick -= weight.weight; if (pick < 0) return WHEEL.find(w => w.id === weight.id); }
    return WHEEL[WHEEL.length - 1];
  }
  function spin(state, rng, now = Date.now()) {
    if (state.spinTickets < 1) return { ok: false, reason: 'tickets' };
    const outcome = pickWheel(state, rng);
    state.spinTickets--;
    if (outcome.kind === 'retry') state.spinTickets++;
    if (outcome.kind === 'prize') {
      state.balances[outcome.currency] = Math.min(MAX_MONEY, state.balances[outcome.currency] + outcome.amount);
      state.income[outcome.currency] = Math.min(MAX_MONEY, state.income[outcome.currency] + outcome.amount);
      addHistory(state, { type: 'wheel', amount: outcome.amount, currency: outcome.currency, text: 'جایزهٔ گردونه' }, now);
    } else addHistory(state, { type: 'wheel', amount: 0, currency: 'SOUL', text: outcome.kind === 'retry' ? 'شانس دوباره در گردونه' : 'گردونه: پوچ' }, now);
    state.lastWheel = { id: outcome.id, at: now };
    return { ok: true, outcome };
  }
  function convert(state, currency, souls, now = Date.now()) {
    if (!Object.prototype.hasOwnProperty.call(RATES, currency)) return { ok: false, reason: 'currency' };
    const amount = Number(souls);
    if (!Number.isInteger(amount) || amount < 100) return { ok: false, reason: 'amount' };
    if (amount > state.souls) return { ok: false, reason: 'balance' };
    const money = amount * RATES[currency];
    state.souls -= amount; state.balances[currency] = Math.min(MAX_MONEY, state.balances[currency] + money); state.income[currency] = Math.min(MAX_MONEY, state.income[currency] + money);
    addHistory(state, { type: 'convert', amount: money, currency, text: 'تبدیل سول' }, now);
    return { ok: true, amount: money, currency };
  }
  function parseAmount(value) {
    const digits = String(value == null ? '' : value).trim().replace(/[۰-۹٠-٩]/g, d => { const f='۰۱۲۳۴۵۶۷۸۹'.indexOf(d); return String(f >= 0 ? f : '٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
    if (/^[1-9]\d*,\d{3}$/.test(digits)) return null;
    const raw = digits.replace(/[٫,]/g, '.');
    if (!/^\d+(?:\.\d{1,6})?$/.test(raw)) return null;
    const [whole, part = ''] = raw.split('.');
    const n = Number(whole) * UNIT + Number(part.padEnd(6, '0'));
    return Number.isSafeInteger(n) && n > 0 && n <= MAX_MONEY ? n : null;
  }
  function formatAmount(value) {
    const n = integer(value, 0, MAX_MONEY), whole = Math.floor(n / UNIT), fraction = String(n % UNIT).padStart(6, '0').replace(/0+$/, '');
    return String(whole) + (fraction ? '.' + fraction : '');
  }
  function validAddress(address) {
    const value = String(address || '').trim();
    return value.length >= 8 && value.length <= 128 && /^[A-Za-z0-9:_-]+$/.test(value);
  }
  function withdraw(state, options, now = Date.now()) {
    const o = options || {}, currency = o.currency === 'USDT' ? 'USDT' : o.currency === 'TON' ? 'TON' : '', amount = parseAmount(o.amount), address = String(o.address || '').trim();
    if (!currency) return { ok: false, reason: 'currency' };
    if (!amount) return { ok: false, reason: 'amount' };
    if (!validAddress(address)) return { ok: false, reason: 'address' };
    if (amount > state.balances[currency]) return { ok: false, reason: 'balance' };
    if (state.withdrawals.length >= MAX_HISTORY) return { ok: false, reason: 'limit' };
    state.balances[currency] -= amount; state.seq = (state.seq || 0) + 1;
    const id = 'MS-' + now.toString(36).toUpperCase() + '-' + state.seq.toString(36).toUpperCase();
    state.withdrawals.unshift({ id, amount, currency, address, network: currency === 'USDT' && o.network === 'ERC20' ? 'ERC20' : currency === 'USDT' ? 'TRC20' : 'TON', memo: String(o.memo || '').trim().slice(0, 64), at: now, status: 'pending' });
    addHistory(state, { type: 'withdraw', amount, currency, text: 'درخواست تسویه' }, now);
    return { ok: true, id, status: 'pending' };
  }
  return { VERSION, STORAGE_KEY, UNIT, ENERGY_MAX, ENERGY_COST, BASE_POWER, BASE_COOLDOWN, BASE_REGEN, DAILY_REWARD, REFERRAL_REWARD, REFERRAL_WELCOME, RATES, MILESTONES, WHEEL, newState, sanitize, load, save, dayKey, code, normalizeCode, validCode, stats, ensureDaily, regenerate, tap, claimDaily, addReferral, acceptReferral, claimMilestone, wheelWeights, pickWheel, spin, convert, parseAmount, formatAmount, validAddress, withdraw };
});
