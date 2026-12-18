'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(__dirname, '..'),
  a = require(path.join(root, 'docs/assets/services.js'));
const html = fs.readFileSync(path.join(root, 'docs/chat.html'), 'utf8');
const services = fs.readFileSync(path.join(root, 'docs/assets/services.js'), 'utf8');

test('calculator honors precedence, parentheses, unary operators and implicit multiplication', () => {
  const cases = {
    '2+3*4': 14,
    '(2+3)*4': 20,
    '-2*3': -6,
    '2*-3': -6,
    '2--3': 5,
    '2(3+4)': 14,
    '(2+3)(4+1)': 25,
    '2√9': 6,
    'sqrt(16)': 4,
    '-(2+3)': -5,
    '0.1+0.2': 0.30000000000000004,
    '1e3+2': 1002
  };
  for (const [expr, value] of Object.entries(cases)) assert.equal(a.evaluate(expr), value, expr);
});

test('calculator understands Persian and Arabic digits and localized operators', () => {
  assert.equal(a.normalize('۲×۳ ÷ ۴ − ۱'), '2*3/4-1');
  assert.equal(a.normalize('٢+٣٫٥'), '2+3.5');
  assert.equal(a.normalize('۱٬۲۳۴'), '1234');
  assert.equal(a.normalize('1,5'), '1.5');
  assert.equal(a.evaluate('۲۰۰+۱۰٪'), 220);
  assert.equal(a.evaluate('۲۰۰-۱۰٪'), 180);
  assert.equal(a.evaluate('۱۰۰×۱۰٪'), 10);
  assert.equal(a.evaluate('√۹'), 3);
  assert.equal(a.display('12.5*-3'), '۱۲٫۵×−۳');
});

test('percent is contextual for addition/subtraction and literal for multiplication', () => {
  assert.equal(a.evaluate('200+10%'), 220);
  assert.equal(a.evaluate('200-10%'), 180);
  assert.equal(a.evaluate('200+10%+5%'), 231);
  assert.equal(a.evaluate('100*10%'), 10);
  assert.equal(a.evaluate('100/10%'), 1000);
  assert.equal(a.evaluate('50%'), 0.5);
  assert.equal(a.evaluate('50%%'), 0.005);
  assert.equal(a.evaluate('200+10%*2'), 200.2);
});

test('calculator rejects incomplete, unsafe and undefined expressions without eval', () => {
  for (const value of [
    '',
    '2+',
    '(2+3',
    '1/0',
    '0/0',
    '√(-1)',
    '2..3',
    'alert(1)',
    'Math.random()',
    '2;3',
    '1e309',
    '9'.repeat(121)
  ])
    assert.throws(() => a.evaluate(value), undefined, value);
  assert.equal(a.format(0.1 + 0.2), '0.3');
  assert.equal(a.format(-0), '0');
  assert.equal(a.format(1e21), '1e+21');
  assert.throws(() => a.format(Infinity));
  assert.equal(a.evaluate(a.format(1e21)), 1e21);
});

test('keypad appends decimals, implicit multiplication and operators safely', () => {
  assert.equal(a.append('0', '5'), '5');
  assert.equal(a.append('2+0', '5'), '2+5');
  assert.equal(a.append('2', '.'), '2.');
  assert.equal(a.append('2.5', '.'), '2.5');
  assert.equal(a.append('', '.'), '0.');
  assert.equal(a.append('2', '('), '2*(');
  assert.equal(a.append('(2', ')'), '(2)');
  assert.equal(a.append('2', ')'), '2');
  assert.equal(a.append('2+', '*'), '2*');
  assert.equal(a.append('2*', '-'), '2*-');
  assert.equal(a.append('2*-', '+'), '2+');
  assert.equal(a.append('2', '%'), '2%');
  assert.equal(a.append('2%', '3'), '2%*3');
  assert.equal(a.append('9', '√'), '√(9)');
  assert.equal(a.append('', '√'), '√(');
});

test('sign toggles a number or an entire expression without double wrapping', () => {
  assert.equal(a.sign(''), '-');
  assert.equal(a.sign('-'), '');
  assert.equal(a.sign('12'), '-12');
  assert.equal(a.sign('-12'), '12');
  assert.equal(a.sign('2+3'), '-(2+3)');
  assert.equal(a.sign('-(2+3)'), '2+3');
  assert.equal(a.evaluate(a.sign('-(2+3)*(4+1)')), 25);
  assert.equal(a.sign('1e+21'), '-1e+21');
  assert.equal(a.sign('-1e+21'), '1e+21');
});

test('history validates data, preserves order and deduplicates safely', () => {
  const data = [
    { expr: '2+3', result: '5' },
    { expr: '2+3', result: '5' },
    { expr: 'bad', result: 'NaN' },
    { expr: 'x', result: '' },
    { expr: '3*4', result: '12' },
    null
  ];
  assert.deepEqual(a.history(data), [
    { expr: '2+3', result: '5' },
    { expr: '3*4', result: '12' }
  ]);
  assert.deepEqual(a.history({}), []);
  assert.equal(
    a.history(Array.from({ length: 25 }, (_, i) => ({ expr: String(i), result: String(i) }))).length,
    15
  );
});

test('notes validate, sanitize and preserve distinct IDs and supported colors', () => {
  const data = [
    { id: 'a', title: 'عنوان', body: 'متن', color: 'violet', pinned: true, created: 10, updated: 20 },
    { id: 'a', title: 'تکراری' },
    {
      id: 'b',
      title: 'x'.repeat(100),
      body: 'y'.repeat(9000),
      color: 'bad',
      pinned: 'true',
      created: 'bad',
      updated: 15
    },
    null,
    {}
  ];
  const result = a.notes(data);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    id: 'a',
    title: 'عنوان',
    body: 'متن',
    color: 'violet',
    pinned: true,
    created: 10,
    updated: 20
  });
  assert.equal(result[1].title.length, 80);
  assert.equal(result[1].body.length, 8000);
  assert.equal(result[1].color, 'cyan');
  assert.equal(result[1].pinned, false);
  assert.equal(result[1].created, 0);
  assert.deepEqual(a.notes(null), []);
});

test('notes sort pinned first then newest and search Persian variants', () => {
  const list = [
    { id: 'a', title: 'اول', body: 'یادداشت', pinned: false, updated: 3 },
    { id: 'b', title: 'دوم', body: 'كِتاب', pinned: false, updated: 8 },
    { id: 'c', title: 'سوم', body: 'می‌خوانم', pinned: true, updated: 1 }
  ];
  assert.deepEqual(
    a.sortNotes(list).map((x) => x.id),
    ['c', 'b', 'a']
  );
  assert.deepEqual(
    a.filterNotes(list, 'کتاب').map((x) => x.id),
    ['b']
  );
  assert.deepEqual(
    a.filterNotes(list, 'می خوانم').map((x) => x.id),
    ['c']
  );
  assert.deepEqual(
    a.filterNotes(list, 'یادداشت').map((x) => x.id),
    ['a']
  );
  assert.deepEqual(a.filterNotes(list, 'ناموجود'), []);
  assert.equal(a.noteSearch('کد ۱۲۳'), a.noteSearch('كد 123'));
  assert.deepEqual(
    list.map((x) => x.id),
    ['a', 'b', 'c']
  );
});

test('notes create, update and enforce capacity without mutating existing state', () => {
  const n = a.newNote('id', 123);
  assert.deepEqual(n, {
    id: 'id',
    title: '',
    body: '',
    color: 'cyan',
    pinned: false,
    created: 123,
    updated: 123
  });
  const first = a.upsert([], n);
  const updated = a.upsert(first, { ...n, title: 'تازه' });
  assert.equal(first[0].title, '');
  assert.equal(updated[0].title, 'تازه');
  assert.equal(updated.length, 1);
  const full = Array.from({ length: a.NOTE_LIMIT }, (_, i) => ({ id: String(i) }));
  assert.equal(a.upsert(full, { id: 'new' }), null);
  assert.equal(a.upsert(full, { id: '0', title: 'update' }).length, a.NOTE_LIMIT);
});

test('services are wired as accessible static entry points and direct routes', () => {
  for (const bit of [
    'id="servicesHome"',
    'id="servicesTool"',
    'data-service="calculator"',
    'data-service="notes"',
    'data-service="username"',
    'data-service="distance"',
    'data-service="password"',
    'data-service="ai"',
    'data-service="mine"',
    '۶ ابزارِ آماده',
    'خدمات هوش مصنوعی',
    'رمز ساز حرفه‌ای',
    'در حال ساخت',
    'assets/service-tools.js',
    'assets/mine-souls.js',
    'assets/mine-souls-ui.js',
    'assets/mine-souls.css',
    'data-place-base="./assets/iran-places/"',
    'id="servicesConfirm"',
    'aria-modal="true"',
    'assets/services.js',
    'assets/services.css',
    'serviceUI.back()',
    'serviceUI.open(tool)'
  ])
    assert.ok(html.includes(bit), bit);
  assert.ok(html.indexOf('assets/services.js') < html.indexOf('function buildServices()'));
  assert.equal((html.match(/data-service="(?:calculator|notes|username|distance|password|ai|mine)"/g) || []).length, 7);
  assert.match(html, /id="serviceAI" data-service="ai"[^>]*>.*?<em>در حال ساخت<\/em>/);
  assert.ok(html.includes("['calculator','notes','username','distance','password','ai','mine'].includes(tool)"));
  assert.ok(html.indexOf('assets/mine-souls.js') < html.indexOf('assets/mine-souls-ui.js'));
  assert.ok(html.indexOf('assets/mine-souls-ui.js') < html.indexOf('assets/services.js'));
});

test('password controls and AI construction state have accessible, local wiring', () => {
  for (const bit of [
    "'password', 'ai'", "view === 'password'", "view === 'ai'", 'function aiMarkup()', 'function passwordMarkup()',
    'id="passwordValue"', 'id="passwordMasked"', 'id="passwordVisibility"', 'id="passwordGenerate"', 'id="passwordCopy"',
    'id="passwordLength"', 'id="passwordLengthNumber"', 'data-password-preset', 'data-password-group', 'id="passwordExclude"',
    'role="meter"', 'role="status" aria-live="polite"', 'id="aiStatus"', 'در حال ساخت', 'این بخش هنوز فعال نیست',
    'tools.generatePassword(passwordOptions, passwordCrypto)', 'passwordClear()', 'navigator', 'writeText(value)', 'execCommand', 'passwordLegacyCopy'
  ]) assert.ok(services.includes(bit), bit);
  const password = services.slice(services.indexOf('function passwordMarkup()'), services.indexOf('function usernameMarkup()'));
  assert.ok(!/Math\.random|localStorage|fetch\(/.test(password));
});
