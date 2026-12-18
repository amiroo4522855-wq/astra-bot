'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..'), m = require('../docs/assets/mine-souls.js'), ui = require('../docs/assets/mine-souls-ui.js');
const now = 1770000000000;
const state = () => m.newState(now);
const memory = () => { const data = new Map(); return { getItem: k => data.get(k) || null, setItem: (k,v) => data.set(k,v) }; };

test('Mine Souls starts with one daily chance, fresh energy and a persistent referral code', () => {
  const s = state(), storage = memory();
  assert.equal(s.souls, 0); assert.equal(s.energy, m.ENERGY_MAX); assert.equal(s.spinTickets, 1); assert.equal(s.referralCode.startsWith('MS-'), true);
  assert.equal(m.load(storage, now).spinTickets, 1); assert.equal(m.ensureDaily(m.load(storage, now), now), false);
  assert.equal(m.save(storage, s), true); assert.equal(m.load(storage, now).referralCode, s.referralCode);
  assert.equal(m.load({ getItem: () => '{bad' }, now).energy, m.ENERGY_MAX);
  assert.equal(m.sanitize({ spinTickets: -3, souls: -8, energy: 900, referrals: [null, {}, {id:'foo'}, {id:'FOO'}] }, now).referrals.length, 1);
});

test('mining enforces cooldown and energy, and restores offline energy', () => {
  const s = state();
  assert.deepEqual(m.tap(s, now), { ok:true, amount:2, energy:98 });
  assert.deepEqual(m.tap(s, now + 200), { ok:false, reason:'cooldown', remaining:500 });
  assert.equal(s.souls, 2); assert.equal(s.totalSouls, 2); assert.equal(s.taps, 1);
  assert.equal(m.tap(s, now + 700).ok, true); assert.equal(s.energy, 96); assert.equal(s.souls, 4);
  const t = now + 700 + m.BASE_REGEN * 5; assert.equal(m.regenerate(s, t), true); assert.equal(s.energy, 100); assert.equal(s.energyAt, t);
  s.energy = 0; s.energyAt = t; assert.equal(m.tap(s, t + 1000).reason, 'energy');
  assert.equal(m.regenerate(s, t + m.BASE_REGEN * 2), true); assert.equal(s.energy, 2); assert.equal(m.tap(s, t + m.BASE_REGEN * 2).ok, true);
  const atZero = m.newState(0); assert.equal(m.tap(atZero, 0).ok, true); assert.equal(m.tap(atZero, 1).reason, 'cooldown');
});

test('daily reward is once per day and a new day grants a wheel ticket', () => {
  const s = state(); assert.equal(m.claimDaily(s, now).amount, m.DAILY_REWARD); assert.equal(s.souls, m.DAILY_REWARD);
  assert.equal(m.claimDaily(s, now + 10).reason, 'claimed'); assert.equal(s.souls, m.DAILY_REWARD);
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(12,0,0,0);
  assert.equal(m.ensureDaily(s, tomorrow.getTime()), true); assert.equal(s.spinTickets, 2); assert.equal(m.ensureDaily(s, tomorrow.getTime()), false);
  assert.equal(m.claimDaily(s, tomorrow.getTime()).ok, true); assert.equal(s.souls, m.DAILY_REWARD * 2);
});

test('referrals reward once, boost power and speed, add tickets and unlock milestones', () => {
  const s = state(); assert.equal(m.addReferral(s, s.referralCode, now).reason, 'self'); assert.equal(m.addReferral(s, 'x', now).reason, 'invalid');
  assert.equal(m.addReferral(s, '@friend', now).ok, true); assert.equal(m.addReferral(s, 'FRIEND', now).reason, 'duplicate');
  assert.equal(m.addReferral(s, 'کاربر', now).ok, true); assert.equal(m.addReferral(s, 'third', now).ok, true);
  assert.equal(s.souls, m.REFERRAL_REWARD * 3); assert.equal(s.spinTickets, 2); assert.deepEqual(m.stats(s), {count:3,power:5,cooldown:655,regen:8000,chance:58});
  assert.equal(m.claimMilestone(s, 3, now).amount, 150); assert.equal(m.claimMilestone(s, 3, now).reason, 'claimed'); assert.equal(m.claimMilestone(s, 10, now).reason, 'locked');
  for (let i = 4; i <= 30; i++) m.addReferral(s, 'user' + i, now);
  assert.equal(m.stats(s).power, 10); assert.equal(m.stats(s).cooldown, 280); assert.equal(m.stats(s).regen, 2000); assert.equal(m.stats(s).chance, 72);
  assert.equal(m.claimMilestone(s, 10, now).amount, 500); assert.equal(m.claimMilestone(s, 25, now).amount, 1500);
});

test('a sponsor is accepted once and grants a welcome reward', () => {
  const s = state(); assert.equal(m.acceptReferral(s, s.referralCode, now).reason, 'self'); assert.equal(m.acceptReferral(s, 'bad!', now).reason, 'invalid');
  assert.equal(m.acceptReferral(s, 'MS-ABCD23', now).amount, m.REFERRAL_WELCOME); assert.equal(s.sponsor, 'MS-ABCD23'); assert.equal(s.souls, m.REFERRAL_WELCOME);
  assert.equal(m.acceptReferral(s, 'ms-abcd23', now).reason, 'already'); assert.equal(m.acceptReferral(s, 'MS-OTHER', now).reason, 'sponsor');
  assert.equal(m.addReferral(s, 'MS-ABCD23', now).reason, 'sponsor');
});

test('wheel exposes every requested prize and referral odds are weighted and bounded', () => {
  const s = state(), weights = m.wheelWeights(s);
  assert.deepEqual(m.WHEEL.map(w => w.label), ['پوچ','0.05 TON','5 TON','5 USDT','شانس دوباره','0.855 TON','0.1 TON','1 USDT']);
  assert.equal(weights.reduce((n,w) => n + w.weight, 0), 100); assert.equal(weights.filter(w => m.WHEEL.find(x => x.id === w.id).kind === 'prize').reduce((n,w) => n + w.weight,0), 52);
  for (let i=0;i<20;i++) m.addReferral(s,'user'+i,now);
  assert.equal(m.wheelWeights(s).filter(w => m.WHEEL.find(x => x.id === w.id).kind === 'prize').reduce((n,w) => n + w.weight,0), 72);
  assert.equal(m.pickWheel(s, () => 0).id, 'empty'); assert.equal(m.pickWheel(s, () => .99999).id, 'usdt1');
});

test('wheel credits prize once, retry refunds a ticket and empty does not credit balances', () => {
  const s = state(); assert.equal(m.spin(s, () => .30, now).outcome.id, 'ton005'); assert.equal(s.balances.TON, 50000); assert.equal(s.income.TON, 50000); assert.equal(s.spinTickets, 0);
  assert.equal(m.spin(s, () => 0, now).reason, 'tickets'); s.spinTickets = 1;
  assert.equal(m.spin(s, () => .6, now).outcome.id, 'retry'); assert.equal(s.spinTickets, 1);
  assert.equal(m.spin(s, () => 0, now).outcome.id, 'empty'); assert.equal(s.balances.TON, 50000); assert.equal(s.spinTickets, 0);
  s.spinTickets = 1; assert.equal(m.spin(s, () => .999, now).outcome.id, 'usdt1'); assert.equal(s.balances.USDT, 1000000);
});

test('conversion uses exact integer micro-units and never spends unavailable souls', () => {
  const s = state(); s.souls = 1000; s.totalSouls = 1000;
  assert.equal(m.convert(s,'TON',99,now).reason,'amount'); assert.equal(m.convert(s,'TON',1000.5,now).reason,'amount'); assert.equal(m.convert(s,'BTC',100,now).reason,'currency'); assert.equal(m.convert(s,'TON',1001,now).reason,'balance');
  assert.equal(m.convert(s,'TON',100,now).amount,1000); assert.equal(s.souls,900); assert.equal(s.balances.TON,1000); assert.equal(s.income.TON,1000);
  assert.equal(m.convert(s,'USDT',100,now).amount,5000); assert.equal(s.souls,800); assert.equal(s.balances.USDT,5000); assert.equal(s.totalSouls,1000);
});

test('wallet parsing accepts Persian decimals and rejects invalid or unsafe amounts', () => {
  assert.equal(m.parseAmount('۰٫۰۰۱'),1000); assert.equal(m.parseAmount('٠,٠٥'),50000); assert.equal(m.parseAmount('5'),5000000); assert.equal(m.parseAmount('0.855'),855000); assert.equal(m.parseAmount('0.000001'),1);
  for (const x of ['', '0', '-1', '1e3', '1.0000000', '1,000', 'NaN', '9007199254740991']) assert.equal(m.parseAmount(x), null, x);
  assert.equal(m.formatAmount(855000),'0.855'); assert.equal(m.formatAmount(5000000),'5'); assert.equal(m.formatAmount(1),'0.000001');
});

test('wallet requests debit once, retain address/network and remain pending after reload', () => {
  const s = state(), storage = memory(); s.balances.TON = 50000; s.balances.USDT = 5000000;
  assert.equal(m.withdraw(s,{currency:'TON',amount:'0.05',address:'bad'},now).reason,'address'); assert.equal(m.withdraw(s,{currency:'TON',amount:'0.051',address:'EQtestwallet123'},now).reason,'balance');
  const r = m.withdraw(s,{currency:'TON',amount:'۰٫۰۵',address:' EQtestwallet123 ',memo:'42'},now);
  assert.equal(r.ok,true); assert.equal(r.status,'pending'); assert.equal(s.balances.TON,0); assert.equal(s.withdrawals[0].address,'EQtestwallet123'); assert.equal(s.withdrawals[0].network,'TON'); assert.equal(s.withdrawals[0].memo,'42');
  assert.equal(m.withdraw(s,{currency:'TON',amount:'0.01',address:'EQtestwallet123'},now).reason,'balance');
  const usdt = m.withdraw(s,{currency:'USDT',amount:'5',address:'0x1234567890abcdef1234567890abcdef12345678',network:'ERC20'},now+10); assert.equal(usdt.ok,true); assert.equal(s.withdrawals[0].network,'ERC20');
  assert.equal(m.save(storage,s),true); const restored=m.load(storage,now+100); assert.deepEqual(restored.withdrawals.map(w=>w.status),['pending','pending']); assert.equal(restored.balances.USDT,0);
});

test('UI assets and SVG expose all prizes and stable settlement markup', () => {
  const source=fs.readFileSync(path.join(root,'docs/assets/mine-souls-ui.js'),'utf8'), css=fs.readFileSync(path.join(root,'docs/assets/mine-souls.css'),'utf8');
  const svg=ui.wheelSvg(m); assert.equal((svg.match(/<path d="M150 150/g)||[]).length,8); assert.equal(svg.includes('0.855'),true); assert.equal(svg.includes('پوچ'),true);
  for (const x of ['mine-panel-mine','mine-panel-wheel','mine-panel-referrals','mine-panel-income','mine-panel-payments','mineSettlementStatus','درحال تسویه','قوانین ماین سولز']) assert.ok(source.includes(x),x);
  for (const x of ['.mine-nav','position:sticky','prefers-reduced-motion','max-width:360px']) assert.ok(css.includes(x),x);
  assert.ok(fs.statSync(path.join(root,'docs/assets/mine-souls-coin.webp')).size < 200000);
});
