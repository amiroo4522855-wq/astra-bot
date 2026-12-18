(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AstraServices = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FA = '۰۱۲۳۴۵۶۷۸۹',
    AR = '٠١٢٣٤٥٦٧٨٩';
  const COLORS = ['cyan', 'violet', 'amber', 'green'];
  const NOTE_LIMIT = 200,
    TITLE_LIMIT = 80,
    BODY_LIMIT = 8000,
    HISTORY_LIMIT = 15,
    EXPR_LIMIT = 120;
  const NOTES_KEY = 'ax_services_notes',
    HISTORY_KEY = 'ax_services_calc_history';
  const icon = (name, cls = '') =>
    '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  const escape = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const persian = (s) => String(s).replace(/[0-9]/g, (d) => FA[Number(d)]);
  function normalize(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹٠-٩]/g, (d) => {
        const i = FA.indexOf(d);
        return String(i >= 0 ? i : AR.indexOf(d));
      })
      .replace(/[×✕]/g, '*')
      .replace(/[÷]/g, '/')
      .replace(/[−–]/g, '-')
      .replace(/[٪]/g, '%')
      .replace(/[٫,]/g, '.')
      .replace(/[٬\s]/g, '')
      .replace(/sqrt/gi, '√')
      .replace(/[^0-9eE+\-*/().%√]/g, '');
  }
  function display(s) {
    return persian(
      String(s)
        .replace(/\*/g, '×')
        .replace(/\//g, '÷')
        .replace(/-/g, '−')
        .replace(/\./g, '٫')
        .replace(/%/g, '٪')
    );
  }
  function format(value) {
    if (!Number.isFinite(value)) throw new Error('finite');
    if (Object.is(value, -0) || value === 0) return '0';
    const n = Number(value.toPrecision(12));
    return String(n);
  }
  function tokenize(source) {
    const s = normalize(source);
    if (s.length > EXPR_LIMIT) throw new Error('length');
    const tokens = [];
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (/[0-9.]/.test(c)) {
        const m = s.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/);
        if (!m) throw new Error('number');
        tokens.push({ t: 'n', v: Number(m[0]) });
        i += m[0].length;
        continue;
      }
      if ('+−-*/()%√'.includes(c)) {
        tokens.push({ t: c });
        i++;
        continue;
      }
      throw new Error('invalid');
    }
    const out = [];
    for (let j = 0; j < tokens.length; j++) {
      const prev = out[out.length - 1],
        next = tokens[j];
      if (
        prev &&
        ((['n', ')', '%'].includes(prev.t) && ['(', '√'].includes(next.t)) ||
          ([')', '%'].includes(prev.t) && next.t === 'n'))
      )
        out.push({ t: '*' });
      out.push(next);
    }
    return out;
  }
  function evaluate(source) {
    const raw = String(source == null ? '' : source).replace(/sqrt/gi, '√');
    if (/[^0-9۰-۹٠-٩eE+\-−–*/×✕÷().%٪٫٬,√\s]/.test(raw)) throw new Error('invalid');
    const tokens = tokenize(source);
    if (!tokens.length) throw new Error('empty');
    let pos = 0;
    const peek = () => tokens[pos] && tokens[pos].t;
    const take = (t) => {
      if (peek() === t) {
        pos++;
        return true;
      }
      return false;
    };
    const finite = (v) => {
      if (!Number.isFinite(v)) throw new Error('finite');
      return v;
    };
    function factor() {
      if (take('+')) return factor();
      if (take('-')) {
        const x = factor();
        return { v: -x.v, p: x.p };
      }
      if (take('√')) {
        const x = factor();
        if (x.v < 0) throw new Error('root');
        return { v: finite(Math.sqrt(x.v)), p: false };
      }
      let x;
      if (take('(')) {
        x = expression();
        if (!take(')')) throw new Error('parenthesis');
      } else if (peek() === 'n') {
        x = { v: tokens[pos++].v, p: false };
      } else throw new Error('number');
      let p = false;
      while (take('%')) {
        x.v /= 100;
        p = true;
      }
      return { v: finite(x.v), p: p || x.p };
    }
    function term() {
      let x = factor();
      while (peek() === '*' || peek() === '/') {
        const op = tokens[pos++].t,
          y = factor();
        if (op === '/' && y.v === 0) throw new Error('zero');
        x = { v: finite(op === '*' ? x.v * y.v : x.v / y.v), p: false };
      }
      return x;
    }
    function expression() {
      let x = term();
      while (peek() === '+' || peek() === '-') {
        const op = tokens[pos++].t,
          y = term();
        const n = y.p ? x.v * y.v : y.v;
        x = { v: finite(op === '+' ? x.v + n : x.v - n), p: false };
      }
      return x;
    }
    const value = expression();
    if (pos !== tokens.length) throw new Error('invalid');
    return finite(value.v);
  }
  function errorMessage(code) {
    return (
      {
        zero: 'تقسیم بر صفر ممکن نیست.',
        root: 'جذرِ عدد منفی تعریف نشده است.',
        finite: 'نتیجه خارج از محدوده است.',
        length: 'عبارت بیش از حد طولانی است.',
        empty: 'ابتدا یک عدد وارد کن.',
        number: 'عبارت ریاضی کامل نیست.',
        parenthesis: 'پرانتزها را کامل کن.',
        invalid: 'عبارت ریاضی معتبر نیست.'
      }[code] || 'عبارت ریاضی معتبر نیست.'
    );
  }
  function sign(expression) {
    const s = String(expression);
    if (!s || s === '-') return s ? '' : '-';
    if (/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s))
      return s[0] === '-' ? s.slice(1) : s[0] === '+' ? '-' + s.slice(1) : '-' + s;
    if (s.startsWith('-(') && s.endsWith(')')) {
      let depth = 0;
      for (let i = 1; i < s.length; i++) {
        if (s[i] === '(') depth++;
        if (s[i] === ')') depth--;
        if (depth === 0 && i < s.length - 1) break;
        if (depth === 0 && i === s.length - 1) return s.slice(2, -1);
      }
    }
    return '-(' + s + ')';
  }
  function append(expression, key) {
    let s = String(expression);
    if (/^[0-9]$/.test(key)) {
      if (/[)%]$/.test(s)) s += '*';
      if (/(^|[+\-*/(√])0$/.test(s)) s = s.slice(0, -1);
      return s + key;
    }
    if (key === '.') {
      if (/[eE][+-]?\d*$/.test(s)) return s;
      const match = s.match(/(?:\d*\.?\d*)$/);
      if (match && match[0].includes('.')) return s;
      if (!s || /[+\-*/(√]$/.test(s)) return s + '0.';
      if (/[)%]$/.test(s)) return s + '*0.';
      return s + '.';
    }
    if (['+', '-', '*', '/'].includes(key)) {
      if (/[+\-*/]$/.test(s)) {
        if (key === '-' && /[*/]$/.test(s)) return s + '-';
        if (/[*/]-$/.test(s)) s = s.slice(0, -2);
        else s = s.slice(0, -1);
        if (!s && key === '-') return '-';
        if (!s && key !== '+') return s;
        return s + key;
      }
      if (!s) return key === '-' ? '-' : '';
      return s + key;
    }
    if (key === '(') {
      if (/[0-9)%]$/.test(s)) s += '*';
      return s + '(';
    }
    if (key === ')') {
      const open = (s.match(/\(/g) || []).length,
        close = (s.match(/\)/g) || []).length;
      return open > close && !/[+\-*/(√]$/.test(s) ? s + ')' : s;
    }
    if (key === '%') {
      return s && !/[+\-*/(.√]$/.test(s) && !s.endsWith('%') ? s + '%' : s;
    }
    if (key === '√') {
      return s ? '√(' + s + ')' : '√(';
    }
    if (key === 'sign') return sign(s);
    return s;
  }
  function history(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value
      .filter(
        (x) =>
          x &&
          typeof x.expr === 'string' &&
          x.expr.length > 0 &&
          typeof x.result === 'string' &&
          x.result.length > 0 &&
          x.expr.length <= EXPR_LIMIT &&
          x.result.length <= 40 &&
          Number.isFinite(Number(x.result)) &&
          !seen.has(x.expr + '=' + x.result) &&
          (seen.add(x.expr + '=' + x.result), true)
      )
      .slice(0, HISTORY_LIMIT)
      .map((x) => ({ expr: x.expr, result: x.result }));
  }
  function noteSearch(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[يى]/g, 'ی')
      .replace(/[ك]/g, 'ک')
      .replace(/[۰-۹٠-٩]/g, (d) => {
        const i = FA.indexOf(d);
        return String(i >= 0 ? i : AR.indexOf(d));
      })
      .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed]/g, '')
      .replace(/[\u200c\u200d]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function notes(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value
      .filter(
        (x) => x && typeof x.id === 'string' && x.id.length <= 80 && !seen.has(x.id) && (seen.add(x.id), true)
      )
      .slice(0, NOTE_LIMIT)
      .map((x) => ({
        id: x.id,
        title: String(x.title || '').slice(0, TITLE_LIMIT),
        body: String(x.body || '').slice(0, BODY_LIMIT),
        color: COLORS.includes(x.color) ? x.color : 'cyan',
        pinned: x.pinned === true,
        created: Number.isFinite(Number(x.created)) ? Number(x.created) : 0,
        updated: Number.isFinite(Number(x.updated)) ? Number(x.updated) : 0
      }));
  }
  function sortNotes(list) {
    return list
      .slice()
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated - a.updated || b.created - a.created);
  }
  function filterNotes(list, query) {
    const q = noteSearch(query);
    return sortNotes(list).filter((x) => !q || noteSearch(x.title + ' ' + x.body).includes(q));
  }
  function newNote(id, now = Date.now()) {
    return { id: String(id), title: '', body: '', color: 'cyan', pinned: false, created: now, updated: now };
  }
  function upsert(list, note) {
    const all = Array.isArray(list) ? list.slice() : [],
      i = all.findIndex((x) => x.id === note.id);
    if (i >= 0) all[i] = note;
    else if (all.length < NOTE_LIMIT) all.unshift(note);
    else return null;
    return all;
  }
  function date(ts) {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ts));
    } catch (e) {
      return '';
    }
  }
  function mount(options) {
    const opt = options || {},
      doc = opt.document || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    const home = opt.home || doc.querySelector('#servicesHome'),
      tool = opt.tool || doc.querySelector('#servicesTool'),
      scroller = opt.scroller || doc.querySelector('#servicesBody'),
      dialog = opt.dialog || doc.querySelector('#servicesConfirm');
    if (!home || !tool) return null;
    const esc = opt.esc || escape,
      fa = opt.fa || persian,
      toast = opt.toast || (() => {}),
      buzz = opt.buzz || (() => {}),
      copy = opt.copy || (() => {}),
      storage =
        opt.storage ||
        (() => {
          try {
            return typeof window !== 'undefined' ? window.localStorage : null;
          } catch (e) {
            return null;
          }
        })();
    let storageWarned = false;
    const read = (k, d) => {
      try {
        const v = storage && storage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    };
    const write = (k, v) => {
      try {
        if (!storage) throw new Error('storage');
        storage.setItem(k, JSON.stringify(v));
        storageWarned = false;
        return true;
      } catch (e) {
        if (!storageWarned) {
          storageWarned = true;
          toast('ذخیره‌سازی دستگاه در دسترس نیست؛ اطلاعات فقط تا بستن صفحه می‌مانند.');
        }
        return false;
      }
    };
    let view = 'home',
      expression = '',
      last = '',
      error = '',
      evaluated = false,
      historyItems = history(read(HISTORY_KEY, [])),
      noteItems = notes(read(NOTES_KEY, [])),
      query = '',
      editing = null,
      editingDirty = false,
      confirmId = null,
      focusBefore = null,
      noteTimer = null,
      serviceFocus = null;
    const saveNotes = (immediate = false) => {
      if (noteTimer) {
        clearTimeout(noteTimer);
        noteTimer = null;
      }
      const save = () => {
        noteTimer = null;
        const ok = write(NOTES_KEY, noteItems);
        if (view === 'editor') editorStatus(ok ? 'ذخیره شد' : 'فقط در این نشست', ok ? 'check' : 'alert');
        return ok;
      };
      if (immediate) return save();
      if (view === 'editor') editorStatus('در حال ذخیره…', 'clock');
      noteTimer = setTimeout(save, 180);
      return true;
    };
    const flushNotes = () => (noteTimer ? saveNotes(true) : !storageWarned);
    const count = () => {
      const el = home.querySelector('#servicesNoteCount');
      if (el) el.textContent = fa(noteItems.length) + ' یادداشت';
    };
    const scroll = () => {
      if (scroller) scroller.scrollTop = 0;
    };
    const focus = (selector) => {
      const el = tool.querySelector(selector);
      if (el && typeof el.focus === 'function')
        try {
          el.focus({ preventScroll: true });
        } catch (e) {
          el.focus();
        }
    };
    const closeConfirm = () => {
      if (dialog) dialog.hidden = true;
      confirmId = null;
      if (focusBefore && focusBefore.isConnected && typeof focusBefore.focus === 'function')
        try {
          focusBefore.focus({ preventScroll: true });
        } catch (e) {}
      focusBefore = null;
    };
    const askDelete = (id) => {
      if (!dialog) return;
      confirmId = id;
      focusBefore = doc.activeElement;
      dialog.hidden = false;
      const cancel = dialog.querySelector('[data-service-cancel]');
      if (cancel) cancel.focus();
    };
    if (dialog) {
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog || e.target.closest('[data-service-cancel]')) {
          closeConfirm();
          return;
        }
        if (e.target.closest('[data-service-delete]')) {
          const id = confirmId;
          closeConfirm();
          if (id) {
            noteItems = noteItems.filter((n) => n.id !== id);
            saveNotes(true);
            if (editing && editing.id === id) editing = null;
            count();
            show('notes');
            toast('یادداشت حذف شد');
          }
        }
      });
      dialog.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          closeConfirm();
        }
        if (e.key === 'Tab') {
          const buttons = Array.from(dialog.querySelectorAll('button'));
          if (
            buttons.length === 2 &&
            ((e.shiftKey && doc.activeElement === buttons[0]) ||
              (!e.shiftKey && doc.activeElement === buttons[1]))
          ) {
            e.preventDefault();
            buttons[e.shiftKey ? 1 : 0].focus();
          }
        }
      });
    }
    function head(title, subtitle, name) {
      return (
        '<div class="svc-tool-head"><button type="button" class="svc-back" data-svc-back aria-label="بازگشت">' +
        icon('back') +
        '</button><div class="svc-tool-copy"><h2 id="servicesToolTitle">' +
        esc(title) +
        '</h2><p>' +
        esc(subtitle) +
        '</p></div><span class="svc-tool-icon ' +
        name +
        '" aria-hidden="true">' +
        icon(name === 'calculator' ? 'calculator' : name === 'username' ? 'user' : name === 'distance' ? 'route' : name === 'password' ? 'key' : name === 'ai' || name === 'mine' ? 'spark' : 'note') +
        '</span></div>'
      );
    }
    function key(label, value, cls = '', labelText = '') {
      return (
        '<button type="button" class="svc-key ' +
        cls +
        '" data-calc-key="' +
        esc(value) +
        '"' +
        (labelText ? ' aria-label="' + esc(labelText) + '"' : '') +
        '>' +
        label +
        '</button>'
      );
    }
    function calcMarkup() {
      const digit = (n) => key(fa(n), String(n));
      return (
        head('ماشین‌حساب', 'حساب‌وکتابِ روزمره، بدون دردسر.', 'calculator') +
        '<section class="svc-calculator" aria-label="ماشین‌حساب"><div class="svc-display"><div class="svc-display-top"><span>عبارت ریاضی</span><button type="button" class="svc-mini" id="calcCopy" aria-label="کپی نتیجه" title="کپی نتیجه">' +
        icon('copy') +
        '</button></div><input id="calcExpression" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" maxlength="120" placeholder="۰" aria-label="عبارت ریاضی" aria-describedby="calcStatus"><div class="svc-display-bottom"><span id="calcPrevious"></span><output id="calcPreview" aria-label="نتیجه"></output></div><div id="calcStatus" class="svc-calc-status" role="status" aria-live="polite"></div></div><div class="svc-keypad" dir="ltr" aria-label="کلیدهای ماشین‌حساب">' +
        key('AC', 'clear', 'function', 'پاک کردن همه') +
        key(icon('backspace'), 'back', 'function', 'حذف آخرین رقم') +
        key('٪', '%', 'function', 'درصد') +
        key('÷', '/', 'operator', 'تقسیم') +
        key('(', '(', 'function', 'پرانتز باز') +
        key(')', ')', 'function', 'پرانتز بسته') +
        key('√', '√', 'function', 'جذر') +
        key('×', '*', 'operator', 'ضرب') +
        digit(7) +
        digit(8) +
        digit(9) +
        key('−', '-', 'operator', 'تفریق') +
        digit(4) +
        digit(5) +
        digit(6) +
        key('+', '+', 'operator', 'جمع') +
        digit(1) +
        digit(2) +
        digit(3) +
        key('=', '=', 'equals', 'محاسبه') +
        key('±', 'sign', 'function', 'تغییر علامت') +
        digit(0) +
        key('٫', '.', 'decimal', 'ممیز') +
        '</div><p class="svc-key-hint">' +
        icon('info') +
        ' عددها و عملگرها را از صفحه‌کلید هم می‌توانی وارد کنی.</p></section><section class="svc-history" aria-label="تاریخچهٔ محاسبات"><div class="svc-section-title"><h3>' +
        icon('clock') +
        ' تاریخچهٔ محاسبات</h3><button type="button" id="calcClearHistory" class="svc-text-button" hidden>پاک کردن</button></div><div id="calcHistory"></div></section>'
      );
    }
    function calcRead() {
      try {
        return evaluate(expression);
      } catch (e) {
        return null;
      }
    }
    function updateCalc(resetSelection = false) {
      const input = tool.querySelector('#calcExpression'),
        preview = tool.querySelector('#calcPreview'),
        previous = tool.querySelector('#calcPrevious'),
        status = tool.querySelector('#calcStatus');
      if (!input) return;
      const shown = display(expression);
      if (input.value !== shown) {
        const start = input.selectionStart,
          end = input.selectionEnd;
        input.value = shown;
        if (!resetSelection && doc.activeElement === input && start != null) {
          const p = Math.min(start, shown.length),
            q = Math.min(end == null ? p : end, shown.length);
          try {
            input.setSelectionRange(p, q);
          } catch (e) {}
        }
      }
      if (previous) previous.textContent = last ? display(last) + ' =' : '';
      if (preview) {
        const value = calcRead();
        preview.textContent = expression && value !== null ? '= ' + display(format(value)) : '';
        preview.classList.toggle('is-result', evaluated);
      }
      if (status) status.textContent = error;
      if (error) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      const copyButton = tool.querySelector('#calcCopy');
      if (copyButton) copyButton.disabled = !expression || calcRead() === null;
    }
    function renderHistory() {
      const host = tool.querySelector('#calcHistory'),
        clear = tool.querySelector('#calcClearHistory');
      if (!host) return;
      if (clear) clear.hidden = !historyItems.length;
      host.innerHTML = historyItems.length
        ? historyItems
            .map(
              (h, i) =>
                '<button type="button" class="svc-history-item" data-history="' +
                i +
                '" aria-label="استفاده از نتیجه"><span>' +
                esc(display(h.expr)) +
                '</span><b dir="ltr">' +
                esc(display(h.result)) +
                '</b>' +
                icon('chev') +
                '</button>'
            )
            .join('')
        : '<p class="svc-history-empty">هنوز محاسبه‌ای انجام نداده‌ای.</p>';
      host.querySelectorAll('[data-history]').forEach(
        (b) =>
          (b.onclick = () => {
            const h = historyItems[Number(b.dataset.history)];
            if (!h) return;
            expression = h.result;
            evaluated = true;
            last = h.expr;
            error = '';
            updateCalc(true);
            buzz();
            focus('#calcExpression');
          })
      );
    }
    function setExpression(value) {
      expression = normalize(value).slice(0, EXPR_LIMIT);
      evaluated = false;
      error = '';
      updateCalc();
    }
    function calcAction(k) {
      buzz();
      if (k === 'clear') {
        expression = '';
        last = '';
        error = '';
        evaluated = false;
        updateCalc(true);
        return;
      }
      if (k === 'back') {
        expression = expression.slice(0, -1);
        last = '';
        evaluated = false;
        error = '';
        updateCalc(true);
        return;
      }
      if (k === '=') {
        if (!expression) {
          error = errorMessage('empty');
          updateCalc(true);
          return;
        }
        try {
          const n = evaluate(expression),
            r = format(n);
          last = expression;
          const item = { expr: expression, result: r };
          if (
            !historyItems.length ||
            historyItems[0].expr !== item.expr ||
            historyItems[0].result !== item.result
          ) {
            historyItems = history([item].concat(historyItems));
            write(HISTORY_KEY, historyItems);
          }
          expression = r;
          evaluated = true;
          error = '';
          renderHistory();
        } catch (e) {
          error = errorMessage(e.message);
        }
        updateCalc(true);
        return;
      }
      if (evaluated) {
        if (/^[0-9.]$/.test(k) || k === '(' || k === '√') {
          expression = '';
          last = '';
        }
        evaluated = false;
      }
      setExpression(append(expression, k));
    }
    function wireCalc() {
      tool
        .querySelectorAll('[data-calc-key]')
        .forEach((b) => (b.onclick = () => calcAction(b.dataset.calcKey)));
      const input = tool.querySelector('#calcExpression');
      input.addEventListener('input', () => {
        last = '';
        setExpression(input.value);
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === '=') {
          e.preventDefault();
          calcAction('=');
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (expression) calcAction('clear');
          else back();
        }
      });
      tool.querySelector('#calcCopy').onclick = () => {
        const n = calcRead();
        if (n !== null) {
          buzz();
          copy(display(format(n)));
        }
      };
      tool.querySelector('#calcClearHistory').onclick = () => {
        historyItems = [];
        write(HISTORY_KEY, historyItems);
        renderHistory();
        buzz();
        toast('تاریخچه پاک شد');
      };
      renderHistory();
      updateCalc(true);
    }
    function notesMarkup() {
      return (
        head('یادداشت‌ها', 'ایده‌ها، کارها و هر چیزی که باید به یاد بماند.', 'notes') +
        '<div class="svc-notes-actions"><label class="svc-search">' +
        icon('search') +
        '<input id="notesSearch" type="search" placeholder="جستجو در یادداشت‌ها…" aria-label="جستجو در یادداشت‌ها" maxlength="120"></label><button type="button" class="svc-primary" id="notesNew">' +
        icon('plus') +
        ' یادداشت تازه</button></div><div class="svc-section-title"><h3>' +
        icon('note') +
        ' یادداشت‌های من</h3><span id="notesCount" class="svc-count"></span></div><div id="notesList" class="svc-notes-list"></div><p class="svc-key-hint">' +
        icon('lock') +
        ' یادداشت‌ها فقط روی همین دستگاه ذخیره می‌شوند.</p>'
      );
    }
    function renderNotes() {
      const host = tool.querySelector('#notesList'),
        search = tool.querySelector('#notesSearch'),
        counter = tool.querySelector('#notesCount');
      if (!host) return;
      if (search && search.value !== query) search.value = query;
      const list = filterNotes(noteItems, query);
      if (counter) counter.textContent = fa(list.length) + ' یادداشت';
      if (!list.length) {
        host.innerHTML =
          '<div class="svc-empty"><span class="svc-empty-icon">' +
          icon(query ? 'search' : 'note') +
          '</span><h3>' +
          (query ? 'یادداشتی پیدا نشد' : 'هنوز یادداشتی نداری') +
          '</h3><p>' +
          (query ? 'عبارت دیگری را جستجو کن.' : 'اولین ایده‌ات را بنویس؛ اینجا برایت می‌ماند.') +
          '</p>' +
          (query
            ? ''
            : '<button type="button" class="svc-secondary" data-note-new>' +
              icon('plus') +
              ' نوشتنِ اولین یادداشت</button>') +
          '</div>';
        const n = host.querySelector('[data-note-new]');
        if (n) n.onclick = () => newEditor();
        return;
      }
      host.innerHTML = list
        .map(
          (n) =>
            '<div class="svc-note ' +
            n.color +
            '"><button type="button" class="svc-note-open" data-note-open="' +
            esc(n.id) +
            '"><span class="svc-note-title">' +
            esc(n.title || 'یادداشت بدون عنوان') +
            '</span><span class="svc-note-preview">' +
            esc(n.body || 'بدون متن') +
            '</span><span class="svc-note-date">' +
            icon('clock') +
            ' ' +
            esc(date(n.updated || n.created)) +
            '</span></button><button type="button" class="svc-note-pin ' +
            (n.pinned ? 'on' : '') +
            '" data-note-pin="' +
            esc(n.id) +
            '" aria-label="' +
            (n.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن یادداشت') +
            '" aria-pressed="' +
            n.pinned +
            '">' +
            icon('pushpin') +
            '</button></div>'
        )
        .join('');
      host
        .querySelectorAll('[data-note-open]')
        .forEach((b) => (b.onclick = () => editNote(b.dataset.noteOpen)));
      host.querySelectorAll('[data-note-pin]').forEach(
        (b) =>
          (b.onclick = () => {
            const n = noteItems.find((x) => x.id === b.dataset.notePin);
            if (!n) return;
            n.pinned = !n.pinned;
            n.updated = Date.now();
            write(NOTES_KEY, noteItems);
            renderNotes();
            buzz();
          })
      );
    }
    function wireNotes() {
      const search = tool.querySelector('#notesSearch');
      search.oninput = () => {
        query = search.value;
        renderNotes();
      };
      tool.querySelector('#notesNew').onclick = () => newEditor();
      renderNotes();
    }
    function editorMarkup(n) {
      const colors = { cyan: 'فیروزه‌ای', violet: 'بنفش', amber: 'کهربایی', green: 'سبز' };
      return (
        head('یادداشت', 'یک جای کوچک برای چیزهای مهم.', 'notes') +
        '<section class="svc-editor ' +
        n.color +
        '" aria-label="ویرایش یادداشت"><div class="svc-editor-top"><span id="noteStatus" class="svc-save-status" role="status" aria-live="polite">' +
        icon('check') +
        ' آمادهٔ نوشتن</span><div><button type="button" class="svc-mini" id="notePin" aria-label="سنجاق کردن یادداشت" aria-pressed="' +
        n.pinned +
        '">' +
        icon('pushpin') +
        '</button><button type="button" class="svc-mini danger" id="noteDelete" aria-label="حذف یادداشت" title="حذف یادداشت">' +
        icon('trash') +
        '</button></div></div><label class="svc-field"><span>عنوان</span><input id="noteTitle" type="text" maxlength="80" placeholder="عنوان یادداشت…" value="' +
        esc(n.title) +
        '" autocomplete="off"></label><label class="svc-field"><span>متن یادداشت</span><textarea id="noteBody" rows="7" maxlength="8000" placeholder="هر چیزی که می‌خواهی به یاد داشته باشی…">' +
        esc(n.body) +
        '</textarea></label><div class="svc-editor-bottom"><div class="svc-colors" aria-label="رنگ یادداشت">' +
        COLORS.map(
          (c) =>
            '<button type="button" class="svc-color ' +
            c +
            (n.color === c ? ' selected' : '') +
            '" data-note-color="' +
            c +
            '" aria-label="' +
            colors[c] +
            '" aria-pressed="' +
            (n.color === c) +
            '">' +
            icon('check') +
            '</button>'
        ).join('') +
        '</div><span id="noteLength" class="svc-count"></span></div><button type="button" class="svc-primary svc-save" id="noteSave">' +
        icon('check') +
        ' ذخیرهٔ یادداشت</button></section>'
      );
    }
    function editorStatus(text, name = 'check') {
      const el = tool.querySelector('#noteStatus');
      if (el) el.innerHTML = icon(name) + ' ' + esc(text);
    }
    function editorCount() {
      const el = tool.querySelector('#noteLength');
      if (el) el.textContent = fa(editing ? editing.body.length : 0) + ' / ' + fa(BODY_LIMIT);
    }
    function persistNote(immediate = false) {
      if (!editing) return false;
      const has = editing.title.trim() || editing.body.trim();
      if (!has && !noteItems.some((n) => n.id === editing.id)) return false;
      editing.updated = Date.now();
      const updated = upsert(noteItems, Object.assign({}, editing));
      if (!updated) {
        toast('ظرفیت یادداشت‌ها پر است.');
        return false;
      }
      noteItems = updated;
      saveNotes(immediate);
      count();
      editingDirty = false;
      return true;
    }
    function wireEditor() {
      const title = tool.querySelector('#noteTitle'),
        body = tool.querySelector('#noteBody');
      const changed = () => {
        if (!editing) return;
        editing.title = title.value.slice(0, TITLE_LIMIT);
        editing.body = body.value.slice(0, BODY_LIMIT);
        editingDirty = true;
        editorCount();
        persistNote();
      };
      title.oninput = changed;
      body.oninput = changed;
      tool.querySelector('#notePin').onclick = () => {
        if (!editing) return;
        editing.pinned = !editing.pinned;
        const b = tool.querySelector('#notePin');
        b.setAttribute('aria-pressed', String(editing.pinned));
        b.setAttribute('aria-label', editing.pinned ? 'برداشتن سنجاق' : 'سنجاق کردن یادداشت');
        editingDirty = true;
        persistNote(true);
        buzz();
      };
      tool.querySelector('#noteDelete').onclick = () => {
        if (!editing) return;
        if (!noteItems.some((n) => n.id === editing.id)) {
          editing = null;
          show('notes');
          return;
        }
        askDelete(editing.id);
      };
      tool.querySelectorAll('[data-note-color]').forEach(
        (b) =>
          (b.onclick = () => {
            if (!editing) return;
            editing.color = b.dataset.noteColor;
            tool.querySelector('.svc-editor').className = 'svc-editor ' + editing.color;
            tool.querySelectorAll('[data-note-color]').forEach((x) => {
              const selected = x === b;
              x.classList.toggle('selected', selected);
              x.setAttribute('aria-pressed', String(selected));
            });
            editingDirty = true;
            persistNote(true);
            buzz();
          })
      );
      tool.querySelector('#noteSave').onclick = () => {
        if (!editing) return;
        if (!editing.title.trim() && !editing.body.trim() && !noteItems.some((n) => n.id === editing.id)) {
          toast('یک عنوان یا متن بنویس.');
          focus('#noteTitle');
          return;
        }
        persistNote(true);
        show('notes');
        toast(storageWarned ? 'یادداشت فقط در این نشست نگه داشته شد' : 'یادداشت ذخیره شد');
        buzz();
      };
      editorCount();
      if (noteItems.some((n) => n.id === editing.id))
        editorStatus(storageWarned ? 'فقط در این نشست' : 'ذخیره شد', storageWarned ? 'alert' : 'check');
    }
    function newEditor() {
      if (noteItems.length >= NOTE_LIMIT) {
        toast('ظرفیت یادداشت‌ها پر است.');
        return;
      }
      editing = newNote(Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8));
      editingDirty = false;
      show('editor');
      focus('#noteTitle');
    }
    function editNote(id) {
      const n = noteItems.find((x) => x.id === id);
      if (!n) return;
      editing = Object.assign({}, n);
      editingDirty = false;
      show('editor');
    }
    function wireBack() {
      tool.querySelectorAll('[data-svc-back]').forEach(b => {
        b.onclick = () => { buzz(); back(); };
      });
    }
    const tools = opt.tools || (typeof window !== 'undefined' && window.AstraServiceTools) || (typeof module === 'object' && module.exports ? require('./service-tools.js') : null);
    const mineUI = opt.mineUI || (typeof window !== 'undefined' && window.AstraMineSoulsUI) || (typeof module === 'object' && module.exports ? require('./mine-souls-ui.js') : null);
    let mineInstance = null;
    const placeBase = opt.placeBase || (tool.getAttribute && tool.getAttribute('data-place-base')) || './assets/iran-places/';
    const fetcher = opt.fetch || (typeof fetch === 'function' ? fetch.bind(typeof window !== 'undefined' ? window : globalThis) : null);
    const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    let usernameOptions = Object.assign({}, tools && tools.DEFAULT_USERNAME), usernameResults = [], usernameTimer = null;
    let passwordOptions = tools && tools.passwordOptions ? tools.passwordOptions() : { length: 16, uppercase: true, lowercase: true, numbers: true, symbols: true, excludeAmbiguous: true }, passwordValue = '', passwordVisible = true, passwordVersion = 0, passwordCopyBusy = false, passwordCopyTimer = null, passwordResizeTimer = null;
    const passwordCrypto = Object.prototype.hasOwnProperty.call(opt, 'crypto') ? opt.crypto : (win && win.crypto) || undefined;
    let distanceMeta = null, globalIndex = null, indexPromise = null, placeTimer = null, picker = null, pickerFocus = null, pickerVersion = 0;
    let origin = null, destination = null, routeRequest = 0, routeBusy = false, distanceValue = null, distanceRoad = null, distanceRoadError = '', distanceMode = 'straight';
    const provinceCache = new Map();
    const kindNames = ['استان','شهر','روستا / آبادی'];
    const placeName = (p) => p ? p.name : '';
    const provinceName = (p) => distanceMeta && distanceMeta.provinces[p] ? distanceMeta.provinces[p].name : '';
    const placeContext = (p) => {
      if (!p) return '';
      const parts = [provinceName(p.province), p.context].filter(Boolean);
      if (p.kind === 0) return 'مرکز استان: ' + (distanceMeta && distanceMeta.provinces[p.province] ? distanceMeta.provinces[p.province].capital : '');
      return parts.join(' / ');
    };
    function aiMarkup() {
      return head('خدمات هوش مصنوعی', 'آیندهٔ هوشمندِ خدمات آسترا.', 'ai') +
        '<section class="svc-panel ai-panel" aria-labelledby="aiTitle" aria-describedby="aiDescription"><div class="svc-ai-art" aria-hidden="true"><span class="svc-ai-orbit"></span><span class="svc-ai-orbit second"></span><span class="svc-ai-core">' + icon('spark') + '</span><span class="svc-ai-dot one"></span><span class="svc-ai-dot two"></span></div><span class="svc-ai-status" id="aiStatus" role="status"><i aria-hidden="true"></i>در حال ساخت</span><h3 id="aiTitle">به‌زودی در آسترا</h3><p id="aiDescription">در حال آماده‌سازی تجربه‌ای حرفه‌ای برای ابزارهای هوش مصنوعی هستیم. این بخش هنوز فعال نیست؛ فعلاً می‌توانی از ابزارهای آمادهٔ خدمات استفاده کنی.</p><button type="button" class="svc-secondary svc-wide" id="aiBack" data-svc-back>' + icon('back') + ' بازگشت به خدمات</button></section>';
    }
    function passwordMarkup() {
      const o = passwordOptions, groups = [ ['uppercase', 'حروف بزرگ', 'A–Z'], ['lowercase', 'حروف کوچک', 'a–z'], ['numbers', 'اعداد', '0–9'], ['symbols', 'نمادها', '!@#'] ];
      return head('رمز ساز حرفه‌ای', 'رمزهای قوی و تصادفی، فقط روی دستگاه تو.', 'password') +
        '<section class="svc-panel password-panel" aria-label="رمز ساز حرفه‌ای"><div class="svc-panel-intro"><span class="svc-panel-badge">' + icon('lock') + ' امن و محلی</span><p>برای هر حساب یک رمز مستقل بساز؛ هیچ رمزی ذخیره یا ارسال نمی‌شود.</p></div><div class="svc-password-output"><div class="svc-password-output-head"><span id="passwordOutputLabel">رمز عبور</span><span id="passwordCharCount"></span></div><div class="svc-password-field"><textarea id="passwordValue" rows="2" cols="64" readonly dir="ltr" aria-labelledby="passwordOutputLabel" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore></textarea><input id="passwordMasked" type="password" readonly dir="ltr" aria-labelledby="passwordOutputLabel" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore hidden><button type="button" id="passwordVisibility" aria-label="پنهان کردن رمز" title="پنهان کردن رمز">' + icon('eye-off') + '</button></div><div class="svc-password-strength" id="passwordStrength" role="meter" aria-label="قدرت رمز عبور" aria-valuemin="0" aria-valuemax="4" aria-valuenow="0"><div class="svc-password-strength-top"><span id="passwordStrengthText">قدرت نامشخص</span><span id="passwordEntropy"></span></div><div class="svc-password-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><p class="svc-password-advice" id="passwordAdvice"></p></div><div class="svc-password-actions"><button type="button" class="svc-primary" id="passwordGenerate">' + icon('reload') + ' ساخت رمز تازه</button><button type="button" class="svc-secondary" id="passwordCopy" aria-label="کپی رمز عبور" title="کپی رمز عبور">' + icon('copy') + ' کپی رمز</button></div><div class="svc-password-status" id="passwordStatus" role="status" aria-live="polite"></div></section>' +
        '<section class="svc-panel password-settings" aria-labelledby="passwordSettingsTitle"><div class="svc-section-title"><h3 id="passwordSettingsTitle">' + icon('gear') + ' تنظیمات رمز</h3><span>۸ تا ۶۴ کاراکتر</span></div><div class="svc-password-length"><label for="passwordLength">طول رمز</label><div><input id="passwordLengthNumber" type="text" inputmode="numeric" maxlength="3" value="' + o.length + '" aria-label="طول رمز به عدد" aria-describedby="passwordLengthHint" autocomplete="off" spellcheck="false"><span>کاراکتر</span></div></div><input id="passwordLength" type="range" min="8" max="64" step="1" value="' + o.length + '" aria-label="طول رمز عبور" aria-describedby="passwordLengthHint"><div class="svc-password-presets"><span>سریع:</span><div role="group" aria-label="طول‌های پیشنهادی">' + [12, 16, 24, 32].map(n => '<button type="button" data-password-preset="' + n + '" aria-label="طول ' + fa(n) + ' کاراکتر" aria-pressed="' + (o.length === n) + '">' + fa(n) + '</button>').join('') + '</div></div><p id="passwordLengthHint" class="svc-password-hint">برای حساب‌های مهم، ۱۶ کاراکتر یا بیشتر پیشنهاد می‌شود.</p><fieldset class="svc-password-groups"><legend>گروه‌های کاراکتر</legend><div>' + groups.map(([key, label, example]) => '<label class="svc-password-option' + (o[key] ? ' is-on' : '') + '"><input type="checkbox" data-password-group="' + key + '" id="password' + key[0].toUpperCase() + key.slice(1) + '"' + (o[key] ? ' checked' : '') + '><span>' + label + '<small dir="ltr">' + esc(example) + '</small></span></label>').join('') + '</div></fieldset><label class="svc-password-exclude"><input id="passwordExclude" type="checkbox"' + (o.excludeAmbiguous ? ' checked' : '') + '><span>حذف کاراکترهای شبیه‌به‌هم<small dir="ltr">I, l, 1, O, 0, o, |</small></span></label><p class="svc-helper">' + icon('info') + ' هیچ رمزی در تاریخچه یا حافظهٔ دستگاه ذخیره نمی‌شود.</p></section>';
    }
    function passwordStatus(text, kind) {
      if (view !== 'password') return;
      const el = tool.querySelector('#passwordStatus');
      if (!el) return;
      if (el.textContent !== text) el.textContent = text;
      el.className = 'svc-password-status' + (kind ? ' ' + kind : '');
    }
    function passwordCopyFeedback(copied) {
      const button = tool.querySelector('#passwordCopy');
      if (!button) return;
      button.innerHTML = icon(copied ? 'check' : 'copy') + ' ' + (copied ? 'کپی شد' : 'کپی رمز');
      button.classList.toggle('is-copied', !!copied);
      button.disabled = !passwordValue || passwordCopyBusy;
    }
    function passwordFit() {
      const field = tool.querySelector('#passwordValue');
      if (!field || field.hidden || !passwordValue) return;
      field.style.height = 'auto';
      field.style.height = Math.max(64, field.scrollHeight + 2) + 'px';
    }
    function passwordVisibilityRender() {
      const text = tool.querySelector('#passwordValue'), masked = tool.querySelector('#passwordMasked'), button = tool.querySelector('#passwordVisibility');
      if (!text || !masked || !button) return;
      text.hidden = !passwordVisible; masked.hidden = passwordVisible;
      text.value = passwordVisible ? passwordValue : ''; masked.value = passwordVisible ? '' : passwordValue;
      button.disabled = !passwordValue;
      button.innerHTML = icon(passwordVisible ? 'eye-off' : 'eye');
      const label = passwordVisible ? 'پنهان کردن رمز' : 'نمایش رمز';
      button.setAttribute('aria-label', label); button.title = label;
      passwordFit();
    }
    function passwordStrengthRender() {
      const meter = tool.querySelector('#passwordStrength'), label = tool.querySelector('#passwordStrengthText'), bits = tool.querySelector('#passwordEntropy'), advice = tool.querySelector('#passwordAdvice');
      if (!meter || !label || !bits || !advice) return;
      const strength = passwordValue && tools && tools.passwordStrength ? tools.passwordStrength(passwordOptions) : { level: 'none', score: 0, bits: 0 };
      const names = { none: 'قدرت نامشخص', weak: 'ضعیف', medium: 'متوسط', strong: 'قوی', excellent: 'بسیار قوی' };
      meter.dataset.level = strength.level; meter.setAttribute('aria-valuenow', String(strength.score)); meter.setAttribute('aria-valuetext', names[strength.level] + (strength.bits ? '؛ حدود ' + fa(strength.bits) + ' بیت' : ''));
      meter.querySelectorAll('.svc-password-bars i').forEach((bar, i) => bar.classList.toggle('on', i < strength.score));
      label.textContent = names[strength.level]; bits.textContent = strength.bits ? 'حدود ' + fa(strength.bits) + ' بیت' : '';
      const groupCount = Object.keys({ uppercase: 1, lowercase: 1, numbers: 1, symbols: 1 }).filter(key => passwordOptions[key]).length;
      advice.textContent = !passwordValue ? 'قدرت پس از ساخت موفق رمز نمایش داده می‌شود.' : passwordOptions.length < 12 ? 'طول بیشتر، امنیت بیشتری می‌دهد؛ ۱۶ کاراکتر یا بیشتر پیشنهاد می‌شود.' : groupCount < 2 ? 'برای امنیت بیشتر، علاوه بر این گروه، یک گروه دیگر هم فعال کن.' : passwordOptions.length < 16 ? 'برای حساب‌های مهم، ۱۶ کاراکتر یا بیشتر پیشنهاد می‌شود.' : 'برای هر حساب رمز جدا بساز و آن را در مدیر رمز عبور نگه دار.';
    }
    function passwordControls(syncNumber) {
      if (view !== 'password') return;
      const range = tool.querySelector('#passwordLength'), number = tool.querySelector('#passwordLengthNumber'), exclude = tool.querySelector('#passwordExclude');
      if (!range || !number || !exclude) return;
      range.value = String(passwordOptions.length); range.setAttribute('aria-valuetext', fa(passwordOptions.length) + ' کاراکتر');
      if (syncNumber) { number.value = String(passwordOptions.length); number.removeAttribute('aria-invalid'); }
      tool.querySelectorAll('[data-password-preset]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.passwordPreset) === passwordOptions.length)));
      tool.querySelectorAll('[data-password-group]').forEach(input => { const key = input.dataset.passwordGroup; input.checked = !!passwordOptions[key]; input.closest('label').classList.toggle('is-on', input.checked); });
      exclude.checked = passwordOptions.excludeAmbiguous;
    }
    function passwordGenerate(announce) {
      if (view !== 'password') return;
      passwordVersion++; passwordValue = ''; passwordCopyBusy = false;
      if (passwordCopyTimer) { clearTimeout(passwordCopyTimer); passwordCopyTimer = null; }
      try {
        if (!tools || typeof tools.generatePassword !== 'function') throw new Error('password-tools');
        passwordValue = tools.generatePassword(passwordOptions, passwordCrypto);
        passwordStatus(announce ? 'رمز تازه ساخته شد.' : '', '');
        if (announce) buzz();
      } catch (e) {
        passwordStatus(e.message === 'password-groups' ? 'حداقل یک گروه باید فعال باشد.' : e.message === 'password-tools' ? 'ابزار در دسترس نیست؛ صفحه را دوباره بارگذاری کن.' : 'تولید امن در این مرورگر در دسترس نیست؛ مرورگر را به‌روز کن یا دوباره تلاش کن.', 'error');
      }
      const count = tool.querySelector('#passwordCharCount'); if (count) count.textContent = passwordValue ? fa(passwordValue.length) + ' کاراکتر' : '';
      passwordVisibilityRender(); passwordStrengthRender(); passwordCopyFeedback(false);
    }
    function passwordChangeLength(value, syncNumber) {
      const n = Number(value);
      if (!Number.isFinite(n)) return;
      const length = Math.min(64, Math.max(8, Math.round(n)));
      if (length !== passwordOptions.length) { passwordOptions.length = length; passwordGenerate(false); }
      passwordControls(syncNumber);
    }
    function passwordNumber(value) {
      return String(value).replace(/[۰-۹٠-٩]/g, d => { const i = FA.indexOf(d); return String(i >= 0 ? i : AR.indexOf(d)); });
    }
    function passwordNumberCommit() {
      const number = tool.querySelector('#passwordLengthNumber'); if (!number) return;
      const raw = passwordNumber(number.value).trim(), n = Number(raw);
      if (!/^\d+$/.test(raw)) { passwordControls(true); passwordStatus('طول باید عددی بین ۸ تا ۶۴ باشد.', 'error'); return; }
      if (n < 8 || n > 64) { passwordChangeLength(n, true); passwordStatus('طول باید بین ۸ تا ۶۴ باشد؛ به ' + fa(passwordOptions.length) + ' تنظیم شد.', 'error'); return; }
      passwordChangeLength(n, true);
      passwordStatus('', '');
    }
    function passwordClear() {
      passwordVersion++; passwordValue = ''; passwordVisible = true; passwordCopyBusy = false;
      if (passwordCopyTimer) { clearTimeout(passwordCopyTimer); passwordCopyTimer = null; }
      if (passwordResizeTimer) { clearTimeout(passwordResizeTimer); passwordResizeTimer = null; }
      const field = tool.querySelector('#passwordValue'), masked = tool.querySelector('#passwordMasked');
      if (field) field.value = ''; if (masked) masked.value = '';
    }
    function passwordLegacyCopy(value) {
      if (!doc.body || typeof doc.execCommand !== 'function') return false;
      const previous = doc.activeElement, field = doc.createElement('textarea'); let copied = false;
      field.value = value; field.setAttribute('readonly', ''); field.setAttribute('tabindex', '-1');
      field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;font-size:16px';
      doc.body.appendChild(field);
      try { field.focus({ preventScroll: true }); field.select(); field.setSelectionRange(0, value.length); copied = !!doc.execCommand('copy'); } catch (e) {}
      field.remove();
      if (previous && previous.isConnected && typeof previous.focus === 'function') { try { previous.focus({ preventScroll: true }); } catch (e) {} }
      return copied;
    }
    async function passwordCopy() {
      if (view !== 'password' || !passwordValue || passwordCopyBusy) return;
      const value = passwordValue, version = passwordVersion, nav = win && win.navigator;
      passwordCopyBusy = true; passwordCopyFeedback(false);
      let copied = false;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        try { await nav.clipboard.writeText(value); copied = true; } catch (e) {}
      }
      if (view !== 'password' || version !== passwordVersion) return;
      if (!copied) copied = passwordLegacyCopy(value);
      if (view !== 'password' || version !== passwordVersion) return;
      passwordCopyBusy = false; passwordCopyFeedback(copied);
      if (copied) {
        passwordStatus('رمز کپی شد.', 'success'); buzz();
        passwordCopyTimer = setTimeout(() => { passwordCopyTimer = null; if (view === 'password' && version === passwordVersion) passwordCopyFeedback(false); }, 1800);
      } else {
        const field = passwordVisible ? tool.querySelector('#passwordValue') : null;
        if (field) { try { field.focus({ preventScroll: true }); field.select(); } catch (e) {} }
        passwordStatus(field ? 'کپی خودکار ممکن نشد؛ رمز انتخاب شد، دستی کپی کن.' : 'کپی خودکار ممکن نشد؛ ابتدا رمز را نمایش بده و دستی کپی کن.', 'error');
      }
    }
    function wirePassword() {
      const range = tool.querySelector('#passwordLength'), number = tool.querySelector('#passwordLengthNumber');
      range.addEventListener('input', () => { passwordChangeLength(range.value, true); passwordStatus('', ''); });
      number.addEventListener('input', () => {
        const raw = passwordNumber(number.value);
        if (/^\d+$/.test(raw)) {
          const n = Number(raw);
          if (n >= 8 && n <= 64) { number.removeAttribute('aria-invalid'); passwordChangeLength(n, false); passwordStatus('', ''); }
          else number.setAttribute('aria-invalid', 'true');
        } else if (raw) number.setAttribute('aria-invalid', 'true');
      });
      number.addEventListener('blur', passwordNumberCommit);
      number.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); passwordNumberCommit(); } });
      tool.querySelectorAll('[data-password-preset]').forEach(button => button.onclick = () => { passwordChangeLength(button.dataset.passwordPreset, true); passwordStatus('', ''); });
      tool.querySelectorAll('[data-password-group]').forEach(input => input.addEventListener('change', () => {
        const key = input.dataset.passwordGroup, checked = input.checked;
        if (!checked && !Array.from(tool.querySelectorAll('[data-password-group]')).some(other => other.checked)) { input.checked = true; passwordStatus('حداقل یک گروه باید فعال باشد.', 'error'); return; }
        passwordOptions[key] = checked; passwordControls(false); passwordGenerate(false);
      }));
      tool.querySelector('#passwordExclude').addEventListener('change', e => { passwordOptions.excludeAmbiguous = e.target.checked; passwordGenerate(false); });
      tool.querySelector('#passwordVisibility').onclick = () => { if (!passwordValue) return; passwordVisible = !passwordVisible; passwordVisibilityRender(); };
      tool.querySelector('#passwordGenerate').onclick = () => passwordGenerate(true);
      tool.querySelector('#passwordCopy').onclick = passwordCopy;
      passwordControls(true); passwordGenerate(false);
    }
    function usernameMarkup() {
      const o=tools.usernameOptions(usernameOptions), platform=tools.PLATFORMS[o.platform];
      const option = (value,label,selected) => '<option value="'+esc(value)+'"'+(selected?' selected':'')+'>'+esc(label)+'</option>';
      return head('سازندهٔ نام کاربری','نامی کوتاه، ماندگار و مناسبِ سبک تو.','username')+
        '<section class="svc-panel username-panel" aria-label="تنظیمات نام کاربری"><div class="svc-panel-intro"><span class="svc-panel-badge">'+icon('spark')+' پیشنهاد هوشمند</span><p>از نام یا کلمهٔ دلخواهت شروع کن؛ فارسی و انگلیسی هر دو پشتیبانی می‌شوند.</p></div><label class="svc-field"><span>نام یا کلمهٔ دلخواه <em>اختیاری</em></span><input id="usernameKeyword" maxlength="64" placeholder="مثلاً آسترا، Sara یا gaming" value="'+esc(o.keyword)+'" autocomplete="off" spellcheck="false"></label><div class="svc-grid"><label class="svc-field"><span>سبک</span><select id="usernameStyle">'+option('clean','تمیز و حرفه‌ای',o.style==='clean')+option('creative','خلاق و خاص',o.style==='creative')+option('gaming','گیمینگ',o.style==='gaming')+option('minimal','مینیمال',o.style==='minimal')+'</select></label><label class="svc-field"><span>پلتفرم</span><select id="usernamePlatform">'+option('general','عمومی',o.platform==='general')+option('instagram','اینستاگرام',o.platform==='instagram')+option('telegram','تلگرام',o.platform==='telegram')+option('x','ایکس (توییتر)',o.platform==='x')+'</select></label></div><div class="svc-grid"><label class="svc-field"><span>حداکثر طول <b id="usernameLengthLabel">'+fa(o.length)+'</b></span><input id="usernameLength" type="range" min="'+platform.min+'" max="'+platform.max+'" value="'+o.length+'" aria-label="حداکثر طول نام کاربری"></label><label class="svc-field"><span>جداکننده</span><select id="usernameSeparator">'+option('_','خط زیر (_)',o.separator==='_')+option('.','نقطه (.)',o.separator==='.')+option('-','خط تیره (-)',o.separator==='-')+option('','بدون جداکننده',o.separator==='')+'</select></label></div><label class="svc-toggle"><input id="usernameNumbers" type="checkbox"'+(o.numbers?' checked':'')+'><span>افزودن عدد</span><small>برای تنوع بیشتر</small></label><button type="button" id="usernameGenerate" class="svc-primary svc-wide">'+icon('spark')+' ساخت نام کاربری</button><p class="svc-helper">'+icon('info')+' موجودبودن نام در پلتفرم بررسی نمی‌شود.</p></section><section class="svc-panel username-results" aria-label="پیشنهادهای نام کاربری"><div class="svc-section-title"><h3>'+icon('user')+' پیشنهادها</h3><button type="button" id="usernameRefresh" class="svc-text-button">'+icon('reload')+' پیشنهادهای تازه</button></div><div id="usernameResults" aria-live="polite"></div></section>';
    }
    function usernameSync() {
      if (view!=='username') return;
      const get=(id)=>tool.querySelector('#'+id), p=get('usernamePlatform'), s=get('usernameSeparator'), r=get('usernameLength'); if (!p||!s||!r) return;
      const rules=tools.PLATFORMS[p.value];
      r.min=rules.min; r.max=rules.max; if (Number(r.value)>rules.max) r.value=rules.max; if (Number(r.value)<rules.min) r.value=rules.min;
      Array.from(s.options).forEach(x=>x.disabled=!rules.separators.includes(x.value));
      if (!rules.separators.includes(s.value)) s.value='_';
      usernameOptions=tools.usernameOptions({keyword:get('usernameKeyword').value,style:get('usernameStyle').value,platform:p.value,length:r.value,separator:s.value,numbers:get('usernameNumbers').checked});
      get('usernameLengthLabel').textContent=fa(usernameOptions.length);
    }
    function usernameRender() {
      if (view!=='username') return;
      const host=tool.querySelector('#usernameResults'); if (!host) return;
      if (!usernameResults.length) { host.innerHTML='<p class="svc-empty-inline">برای دیدن پیشنهادها، دکمهٔ ساخت نام کاربری را بزن.</p>'; return; }
      host.innerHTML=usernameResults.map((value,i)=>'<div class="svc-username"><span class="svc-username-number">'+fa(i+1)+'</span><b dir="ltr">'+esc(value)+'</b><button type="button" data-username-copy="'+i+'" aria-label="کپی '+esc(value)+'" title="کپی نام کاربری">'+icon('copy')+'</button></div>').join('');
      host.querySelectorAll('[data-username-copy]').forEach(b=>b.onclick=()=>{const v=usernameResults[Number(b.dataset.usernameCopy)];if(v){copy(v);toast('نام کاربری کپی شد');buzz();}});
    }
    function usernameGenerate() {
      usernameSync(); usernameResults=tools.usernameCandidates(usernameOptions); usernameRender(); buzz();
    }
    function wireUsername() {
      const keyword=tool.querySelector('#usernameKeyword');
      keyword.addEventListener('input',()=>{usernameSync(); if(usernameTimer)clearTimeout(usernameTimer); usernameTimer=setTimeout(()=>{if(usernameResults.length)usernameGenerate();},260);});
      keyword.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();usernameGenerate();}});
      ['usernameStyle','usernamePlatform','usernameLength','usernameSeparator','usernameNumbers'].forEach(id=>{const el=tool.querySelector('#'+id);el.addEventListener(id==='usernameLength'?'input':'change',()=>{usernameSync();if(usernameResults.length)usernameGenerate();});});
      tool.querySelector('#usernameGenerate').onclick=usernameGenerate;
      tool.querySelector('#usernameRefresh').onclick=usernameGenerate;
      usernameSync(); usernameRender();
    }
    function placeEndpointMarkup(which,p) {
      const isOrigin=which==='origin', label=isOrigin?'مبدأ':'مقصد';
      return '<div class="svc-endpoint '+which+'"><span class="svc-endpoint-dot" aria-hidden="true"></span><div><span class="svc-endpoint-label">'+label+'</span><button type="button" id="distance'+(isOrigin?'Origin':'Destination')+'" data-place-picker="'+which+'" aria-haspopup="dialog"><b>'+(p?esc(p.name):'انتخاب '+label)+'</b><small>'+(p?esc(placeContext(p)):'شهر، روستا یا استان')+'</small></button></div><span class="svc-endpoint-action" aria-hidden="true">'+icon('chev-d')+'</span></div>';
    }
    function distanceMarkup() {
      return head('فاصله در ایران','از شهر و روستا تا هر ۳۱ استان ایران.','distance')+
        '<section class="svc-panel distance-panel" aria-label="محاسبهٔ فاصله"><div class="svc-panel-intro"><span class="svc-panel-badge">'+icon('pin')+' مسیر ایران</span><p>مبدأ و مقصد را انتخاب کن؛ فاصلهٔ مستقیم بدون نیاز به نقشه محاسبه می‌شود.</p></div><div class="svc-endpoints">'+placeEndpointMarkup('origin',origin)+'<button type="button" id="distanceSwap" class="svc-swap" aria-label="جابه‌جایی مبدأ و مقصد" title="جابه‌جایی مبدأ و مقصد">'+icon('swap')+'</button>'+placeEndpointMarkup('destination',destination)+'</div><div class="svc-mode" role="group" aria-label="نوع فاصله"><button type="button" data-distance-mode="straight" aria-pressed="true">'+icon('globe')+' مستقیم / هوایی</button><button type="button" data-distance-mode="road" aria-pressed="false">'+icon('route')+' جاده‌ای</button></div><div id="distanceStatus" class="svc-distance-status" role="status" aria-live="polite">'+(distanceMeta?'':'در حال آماده‌سازی فهرست…')+'</div><button type="button" id="distanceCalculate" class="svc-primary svc-wide">'+icon('route')+' محاسبهٔ فاصله</button><div id="distanceResult" aria-live="polite"></div><p class="svc-helper">'+icon('info')+' استان‌ها با نقطهٔ مرکز استان نمایش داده می‌شوند؛ روستاهای بدون مختصات قابل محاسبه نیستند.</p></section><section class="svc-panel distance-about"><div class="svc-section-title"><h3>'+icon('info')+' دربارهٔ داده‌ها</h3><button type="button" id="distanceSources" class="svc-text-button" aria-expanded="false">منابع و روش</button></div><p>فاصلهٔ مستقیم با فرمول کروی محاسبه می‌شود؛ فاصله یا زمان جاده‌ای فقط در صورت پاسخ معتبر سرویس مسیریابی نشان داده می‌شود.</p><p id="distanceStats" class="svc-distance-stats"></p><div id="distanceSourceDetails" hidden><p>استان‌ها و مراکز: ایران‌سیتیز؛ نام‌های اداری: مرکز آمار ایران (فهرست ۱۳۹۶)؛ مختصات: GeoNames (CC BY 4.0)؛ مسیر جاده‌ای اختیاری: OSRM و داده‌های OpenStreetMap.</p><a href="'+esc(placeBase+'ATTRIBUTION.txt')+'" target="_blank" rel="noopener noreferrer">مشاهدهٔ جزئیات و مجوزها</a></div></section>';
    }
    function placeLoadMeta() {
      if (distanceMeta) return Promise.resolve(distanceMeta);
      if (placeLoadMeta.pending) return placeLoadMeta.pending;
      if (!fetcher) return Promise.reject(new Error('fetch'));
      placeLoadMeta.pending=fetcher(placeBase+'index.json',{cache:'force-cache'}).then(r=>{if(!r.ok)throw new Error('http-'+r.status);return r.json();}).then(m=>{distanceMeta=m;return m;}).catch(e=>{placeLoadMeta.pending=null;throw e;});
      return placeLoadMeta.pending;
    }
    function placeLoadIndex() {
      if (globalIndex) return Promise.resolve(globalIndex);
      if (indexPromise) return indexPromise;
      if (!tools || !fetcher) return Promise.reject(new Error('tools'));
      indexPromise=Promise.all([placeLoadMeta(),tools.loadGzip(placeBase+'search.json.gz',fetcher,win)]).then(([meta, data])=>{
        const rows=Array.isArray(data.rows)?data.rows:[], contexts=Array.isArray(data.contexts)?data.contexts:[], list=[];
        return new Promise((resolve,reject)=>{
          let offset=0;
          function chunk(){
            try{
              const end=Math.min(rows.length,offset+5000);
              for(let i=offset;i<end;i++){const p=tools.placeRow(rows[i],contexts,true);if(p){p.keys=[p.name,p.english].concat(p.aliases||[]).map(tools.placeKey).filter(Boolean);list.push(p);}}
              offset=end;
              if(offset<rows.length){setTimeout(chunk,0);return;}
              globalIndex=list; resolve(list);
            }catch(e){reject(e);}
          }
          chunk();
        });
      }).catch(e=>{indexPromise=null;throw e;});
      return indexPromise;
    }
    function placeLoadProvince(pi) {
      if (provinceCache.has(pi)) return provinceCache.get(pi);
      const promise=tools.loadGzip(placeBase+'p'+String(pi).padStart(2,'0')+'.json.gz',fetcher,win).then(data=>{
        const rows=new Map((Array.isArray(data.rows)?data.rows:[]).map(row=>[String(row[0]),row]));return {rows,contexts:data.contexts};
      }).catch(e=>{provinceCache.delete(pi);throw e;});
      provinceCache.set(pi,promise); return promise;
    }
    function hydratePlace(p) {
      if (!p) return Promise.resolve(null);
      if (p.kind===0 && distanceMeta) { const v=distanceMeta.provinces[p.province]; if(v) return Promise.resolve(Object.assign({},p,{lat:v.lat,lng:v.lng,hasCoordinates:true})); }
      if (distanceMeta && distanceMeta.quick) {const q=distanceMeta.quick.find(x=>x.id===p.id);if(q) return Promise.resolve(Object.assign({},p,{lat:q.lat,lng:q.lng,hasCoordinates:true}));}
      if (p.hasCoordinates===false) return Promise.resolve(p);
      if (Number.isFinite(p.lat)&&Number.isFinite(p.lng)) return Promise.resolve(p);
      return placeLoadProvince(p.province).then(data=>tools.placeRow(data.rows.get(p.id),data.contexts,false)||p);
    }
    function distanceStatus(text,kind) {
      if(view!=='distance')return; const el=tool.querySelector('#distanceStatus');if(el){el.textContent=text||'';el.className='svc-distance-status'+(kind?' '+kind:'');}
    }
    function distanceReset() {
      routeRequest++;routeBusy=false;distanceValue=null;distanceRoad=null;distanceRoadError='';distanceStatus('','');const host=tool.querySelector('#distanceResult');if(host)host.innerHTML='';
      if(view==='distance'){const b=tool.querySelector('#distanceCalculate');if(b){b.disabled=false;b.innerHTML=icon('route')+' محاسبهٔ فاصله';}}
    }
    function distanceRefresh() {
      if(view!=='distance')return;
      const a=tool.querySelector('#distanceOrigin'),b=tool.querySelector('#distanceDestination');
      if(a&&origin){a.innerHTML='<b>'+esc(origin.name)+'</b><small>'+esc(placeContext(origin))+'</small>';}
      if(b&&destination){b.innerHTML='<b>'+esc(destination.name)+'</b><small>'+esc(placeContext(destination))+'</small>';}
      if(a&&!origin)a.innerHTML='<b>انتخاب مبدأ</b><small>شهر، روستا یا استان</small>';
      if(b&&!destination)b.innerHTML='<b>انتخاب مقصد</b><small>شهر، روستا یا استان</small>';
      tool.querySelectorAll('[data-distance-mode]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.distanceMode===distanceMode)));
    }
    function distanceRender(value, road, roadError) {
      if(view!=='distance')return; const host=tool.querySelector('#distanceResult');if(!host)return;
      const straight=tools.distanceFormat(value), roadValue=road?tools.distanceFormat(road.distance):null;
      const text=(n)=>fa(n.value.toLocaleString('en-US'))+' '+n.unit;
      const same=origin&&destination&&origin.id===destination.id;
      host.innerHTML='<div class="svc-distance-result"><div class="svc-distance-result-label">'+icon(road?'route':'globe')+' '+(road?'مسافت جاده‌ای':'فاصلهٔ مستقیم / هوایی')+'</div><strong>'+esc(text(road?roadValue:straight))+'</strong><span>'+(road&&road.duration!=null?'زمان تقریبی: '+esc(tools.durationFormat(road.duration)):'')+'</span>'+(road?'<small>فاصلهٔ مستقیم: '+esc(text(straight))+'</small>':'')+'<div class="svc-distance-route"><span>'+esc(placeName(origin))+'</span>'+icon('back')+'<span>'+esc(placeName(destination))+'</span></div>'+(same?'<small>مبدأ و مقصد یکسان‌اند.</small>':'')+'<div class="svc-distance-actions"><button type="button" id="distanceCopy">'+icon('copy')+' کپی نتیجه</button><a href="'+esc(tools.mapUrl(origin,destination))+'" target="_blank" rel="noopener noreferrer">'+icon('globe')+' نقشه</a></div></div>'+(roadError?'<p class="svc-road-error">'+esc(roadError)+'</p>':'');
      const cp=tool.querySelector('#distanceCopy');if(cp)cp.onclick=()=>{const title=road?'مسافت جاده‌ای':'فاصلهٔ مستقیم / هوایی';copy(placeName(origin)+' → '+placeName(destination)+' — '+title+': '+text(road?roadValue:straight)+(road&&road.duration!=null?'؛ زمان تقریبی: '+tools.durationFormat(road.duration):''));toast('نتیجه کپی شد');buzz();};
    }
    async function distanceCalculate() {
      if(routeBusy)return;
      if (!origin||!destination) { distanceStatus('ابتدا مبدأ و مقصد را انتخاب کن.','error'); if(!origin)openPicker('origin');else openPicker('destination'); return; }
      const version=++routeRequest; routeBusy=true; distanceValue=null;distanceRoad=null;distanceRoadError='';const button=tool.querySelector('#distanceCalculate');if(button){button.disabled=true;button.innerHTML=icon('clock')+' در حال محاسبه…';}
      distanceStatus('در حال آماده‌سازی مختصات…','loading');
      try {
        const [a,b]=await Promise.all([hydratePlace(origin),hydratePlace(destination)]);
        if(version!==routeRequest||view!=='distance')return;
        if(!tools.validCoordinates(a&&a.lat,a&&a.lng,true)||!tools.validCoordinates(b&&b.lat,b&&b.lng,true)){distanceStatus('مختصات تأییدشده برای یکی از مکان‌ها موجود نیست؛ یک گزینهٔ دارای مختصات انتخاب کن.','error');return;}
        origin=a;destination=b;const straight=tools.haversine(a,b);distanceValue=straight;distanceRefresh();distanceRender(straight);distanceStatus('فاصلهٔ مستقیم محاسبه شد.','success');
        if(distanceMode==='road'){
          if(origin.id===destination.id){distanceRoad={distance:0,duration:0};distanceRender(straight,distanceRoad);distanceStatus('مبدأ و مقصد یکسان‌اند.','success');return;}
          distanceStatus('در حال درخواست مسیر جاده‌ای…','loading');
          const controller=typeof AbortController!=='undefined'?new AbortController():null;const timeout=setTimeout(()=>{if(controller)controller.abort();},8500);
          try{
            const response=await fetcher(tools.routeUrl(a,b),{signal:controller?controller.signal:undefined}); if(!response.ok)throw new Error('http');const road=tools.parseRoute(await response.json());if(!road)throw new Error('route');
            if(version!==routeRequest||view!=='distance')return;distanceRoad=road;distanceRender(straight,road);distanceStatus('مسیر جاده‌ای از OSRM دریافت شد؛ زمان تقریبی است.','success');
          }catch(e){if(version!==routeRequest||view!=='distance')return;const msg='مسیر جاده‌ای در دسترس یا تأییدشده نیست؛ فقط فاصلهٔ مستقیم نمایش داده شد.';distanceRoadError=msg;distanceRender(straight,null,msg);distanceStatus(msg,'error');}
          finally{clearTimeout(timeout);}
        }
      }catch(e){if(version===routeRequest&&view==='distance')distanceStatus('بارگذاری مختصات ممکن نشد؛ دوباره تلاش کن.','error');}
      finally{if(version===routeRequest){routeBusy=false;if(view==='distance'){const b=tool.querySelector('#distanceCalculate');if(b){b.disabled=false;b.innerHTML=icon('route')+' محاسبهٔ فاصله';}}}}
    }
    function pickerMarkup(which) {
      const provinces=distanceMeta?distanceMeta.provinces:[];
      return '<div class="svc-picker" id="placePicker" role="dialog" aria-modal="true" aria-labelledby="placePickerTitle"><div class="svc-picker-panel"><div class="svc-picker-head"><div><h3 id="placePickerTitle">انتخاب '+(which==='origin'?'مبدأ':'مقصد')+'</h3><p>جستجو در شهرها، روستاها و ۳۱ استان ایران</p></div><button type="button" id="placePickerClose" aria-label="بستن انتخاب مکان">'+icon('x')+'</button></div><label class="svc-search place-search">'+icon('search')+'<input id="placeQuery" type="search" placeholder="نام فارسی یا انگلیسی را بنویس…" autocomplete="off" maxlength="100" aria-label="جستجوی مکان"></label><div class="svc-grid place-filters"><label class="svc-field"><span>استان</span><select id="placeProvince"><option value="">همهٔ استان‌ها</option>'+provinces.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+'</option>').join('')+'</select></label><label class="svc-field"><span>نوع مکان</span><select id="placeKind"><option value="">همه</option><option value="1">شهر</option><option value="2">روستا / آبادی</option><option value="0">استان</option></select></label></div><div id="placeInfo" class="svc-place-info" aria-live="polite"></div><div id="placeResults" class="svc-place-results" role="list" aria-label="نتایج مکان‌ها"></div><button type="button" id="placeRetry" class="svc-secondary" hidden>تلاش دوباره</button></div></div>';
    }
    function pickerInfo(text) { if(!picker)return;const el=picker.querySelector('#placeInfo');if(el)el.textContent=text||''; }
    function pickerRows(items) {
      if(!picker)return;const list=picker.querySelector('#placeResults');if(!list)return;
      if(!items.length){list.innerHTML='<div class="svc-place-empty">'+icon('search')+'<b>مکانی پیدا نشد</b><span>نام دیگری را امتحان کن یا فیلتر را تغییر بده.</span></div>';return;}
      list.innerHTML=items.map(p=>'<button type="button" class="svc-place-row" data-place-id="'+esc(p.id)+'" data-place-province="'+p.province+'" role="listitem"><span class="svc-place-icon">'+icon(p.kind===2?'pin':p.kind===0?'globe':'pin')+'</span><span class="svc-place-copy"><b>'+esc(p.name)+'</b><small>'+esc(placeContext(p))+'</small></span><span class="svc-place-kind">'+kindNames[p.kind]+(p.hasCoordinates===false?'<i>بدون مختصات</i>':'')+'</span>'+icon('chev')+'</button>').join('');
      list.querySelectorAll('[data-place-id]').forEach(b=>b.onclick=()=>{const p=items.find(x=>x.id===b.dataset.placeId);if(!p)return; if(p.hasCoordinates===false){pickerInfo('این مورد بدون مختصات است؛ برای محاسبه، گزینهٔ دارای مختصات را انتخاب کن.');} selectPlace(p);});
    }
    function pickerSearch() {
      if(!picker)return;const query=picker.querySelector('#placeQuery').value,province=picker.querySelector('#placeProvince').value,kind=picker.querySelector('#placeKind').value;
      const empty=!tools.placeKey(query)&&province===''&&kind==='';
      if(empty){const items=distanceMeta&&distanceMeta.quick?distanceMeta.quick.map(p=>Object.assign({},p,{kind:1,context:'',hasCoordinates:true})):[];pickerInfo(items.length?'پیشنهادهای پرکاربرد؛ برای نام‌های تکراری یا جستجوی روستا، استان را انتخاب کن.':'در حال آماده‌سازی فهرست…');pickerRows(items);return;}
      if(!globalIndex){pickerInfo('در حال بارگذاری فهرست مکان‌ها…');return;}
      const found=tools.searchPlaces(globalIndex,query,{province,kind,limit:25});
      pickerInfo(found.total?fa(found.total)+' نتیجه'+(found.total>25?'؛ ۲۵ مورد اول نمایش داده شد.':'.'):'');pickerRows(found.items);
    }
    function updatePickerProvinces() { if(!picker||!distanceMeta)return;const select=picker.querySelector('#placeProvince');if(select.options.length>1)return;distanceMeta.provinces.forEach((p,i)=>{const o=doc.createElement('option');o.value=String(i);o.textContent=p.name;select.appendChild(o);}); }
    function openPicker(which) {
      if(!tools||!fetcher){distanceStatus('فهرست مکان‌ها در دسترس نیست.','error');return;}
      if(picker)closePicker();pickerVersion++;const ver=pickerVersion;pickerFocus=doc.activeElement;
      const div=doc.createElement('div');div.innerHTML=pickerMarkup(which);picker=div.firstElementChild;picker.dataset.which=which;tool.appendChild(picker);
      const close=()=>closePicker();picker.querySelector('#placePickerClose').onclick=close;picker.addEventListener('click',e=>{if(e.target===picker)close();});
      picker.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}if(e.key==='Tab'){const focusable=Array.from(picker.querySelectorAll('button:not([hidden]),input,select'));if(!focusable.length)return;const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&doc.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&doc.activeElement===last){e.preventDefault();first.focus();}}});
      const input=picker.querySelector('#placeQuery');input.addEventListener('input',()=>{if(placeTimer)clearTimeout(placeTimer);placeTimer=setTimeout(pickerSearch,140);});
      picker.querySelector('#placeProvince').onchange=()=>{pickerSearch();};picker.querySelector('#placeKind').onchange=()=>{pickerSearch();};
      picker.querySelector('#placeRetry').onclick=()=>{picker.querySelector('#placeRetry').hidden=true;pickerInfo('در حال بارگذاری فهرست مکان‌ها…');loadPicker();};
      function loadPicker(){placeLoadIndex().then(()=>{if(picker&&ver===pickerVersion){updatePickerProvinces();pickerSearch();}}).catch(()=>{if(picker&&ver===pickerVersion){pickerInfo('بارگذاری فهرست ممکن نشد؛ دوباره تلاش کن.');picker.querySelector('#placeRetry').hidden=false;}});}
      placeLoadMeta().then(()=>{if(picker&&ver===pickerVersion){updatePickerProvinces();pickerSearch();}}).catch(()=>{});
      pickerSearch();loadPicker();focus('#placeQuery');
    }
    function closePicker() {
      if(placeTimer){clearTimeout(placeTimer);placeTimer=null;}pickerVersion++;if(picker&&picker.parentNode)picker.parentNode.removeChild(picker);picker=null;
      if(pickerFocus&&pickerFocus.isConnected&&typeof pickerFocus.focus==='function'){try{pickerFocus.focus({preventScroll:true});}catch(e){}}pickerFocus=null;
    }
    function selectPlace(p) {
      const which=picker&&picker.dataset.which;if(!which)return; if(which==='origin')origin=p;else destination=p;closePicker();distanceReset();distanceRefresh();distanceStatus(p.hasCoordinates===false?'این مکان مختصات تأییدشده ندارد؛ برای محاسبه گزینهٔ دیگری انتخاب کن.':'','' );
    }
    function wireDistance() {
      tool.querySelector('#distanceOrigin').onclick=()=>openPicker('origin');tool.querySelector('#distanceDestination').onclick=()=>openPicker('destination');
      tool.querySelector('#distanceSwap').onclick=()=>{const x=origin;origin=destination;destination=x;distanceReset();distanceRefresh();buzz();};
      tool.querySelector('#distanceCalculate').onclick=distanceCalculate;
      tool.querySelectorAll('[data-distance-mode]').forEach(b=>b.onclick=()=>{distanceMode=b.dataset.distanceMode;distanceReset();distanceRefresh();if(distanceMode==='road')distanceStatus('مسیر جاده‌ای اختیاری است و برای آن درخواست به OSRM ارسال می‌شود.','');else distanceStatus('','');});
      tool.querySelector('#distanceSources').onclick=()=>{const x=tool.querySelector('#distanceSourceDetails');if(x){x.hidden=!x.hidden;tool.querySelector('#distanceSources').setAttribute('aria-expanded',String(!x.hidden));}};
      distanceRefresh();
      if(distanceValue!==null){distanceRender(distanceValue,distanceRoad,distanceRoadError);if(distanceMode==='road'&&!distanceRoad)distanceStatus('برای دریافت مسیر جاده‌ای دوباره محاسبه کن.','');}
      placeLoadMeta().then(()=>{if(view==='distance'){distanceRefresh();const stats=tool.querySelector('#distanceStats');if(stats&&distanceMeta)stats.textContent=fa(distanceMeta.counts.provinces)+' استان · '+fa(distanceMeta.counts.cities)+' ثبت شهری · '+fa(distanceMeta.counts.officialVillages)+' ثبت رسمی روستا';if(distanceValue===null)distanceStatus('','');}}).catch(()=>{if(view==='distance')distanceStatus('فهرست هنوز بارگذاری نشده؛ دوباره وارد ابزار شو.','error');});
      placeLoadIndex().catch(()=>{});
    }
    function show(next) {
      if (view === 'mine' && next === 'mine' && mineInstance) return;
      flushNotes();
      closeConfirm();
      if (picker) closePicker();
      if (usernameTimer) { clearTimeout(usernameTimer); usernameTimer=null; }
      if (view === 'distance' && next !== 'distance') { routeRequest++; routeBusy=false; }
      if (view === 'password' && next !== 'password') passwordClear();
      if (view === 'mine' && next !== 'mine' && mineInstance) { mineInstance.destroy(); mineInstance = null; }
      if (next === 'editor' && !editing) next = 'notes';
      view = ['calculator', 'notes', 'editor', 'username', 'distance', 'password', 'ai', 'mine'].includes(next) ? next : 'home';
      if (view !== 'home' && view !== 'editor') serviceFocus = view;
      home.hidden = view !== 'home';
      tool.hidden = view === 'home';
      if (view === 'home') {
        tool.innerHTML = '';
        editing = null;
        editingDirty = false;
        count();
        scroll();
        return;
      }
      if (view === 'calculator') {
        tool.innerHTML = calcMarkup();
        wireCalc();
      } else if (view === 'notes') {
        tool.innerHTML = notesMarkup();
        wireNotes();
      } else if (view === 'username') {
        tool.innerHTML = usernameMarkup();
        wireUsername();
      } else if (view === 'distance') {
        tool.innerHTML = distanceMarkup();
        wireDistance();
      } else if (view === 'password') {
        tool.innerHTML = passwordMarkup();
        wirePassword();
      } else if (view === 'ai') {
        tool.innerHTML = aiMarkup();
      } else if (view === 'mine') {
        tool.innerHTML = head('ماین سولز', 'ماین کن، سول جمع کن و مسیرت را بساز.', 'mine') + '<div id="mineRoot"></div>';
        const host = tool.querySelector('#mineRoot');
        if (mineUI && host) mineInstance = mineUI.mount({ host, document: doc, storage, esc, fa, toast, buzz, copy, scroller, economy: opt.mineEconomy });
      } else {
        tool.innerHTML = editorMarkup(editing);
        wireEditor();
      }
      wireBack();
      scroll();
      if (view !== 'home') focus('[data-svc-back]');
    }
    doc.addEventListener('keydown', (e) => {
      if (!['calculator', 'password', 'ai', 'mine'].includes(view) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (view !== 'calculator') {
        if (e.key === 'Escape') { e.preventDefault(); back(); }
        return;
      }
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const k = e.key;
      if (k === 'Escape') {
        e.preventDefault();
        back();
        return;
      }
      if (k === 'Backspace' || k === 'Delete') {
        e.preventDefault();
        calcAction(k === 'Delete' ? 'clear' : 'back');
        return;
      }
      if (k === 'Enter' && e.target && e.target.tagName === 'BUTTON') return;
      if (k === 'Enter' || k === '=') {
        e.preventDefault();
        calcAction('=');
        return;
      }
      if (/^[0-9.()+*/%\-]$/.test(k)) {
        e.preventDefault();
        calcAction(k);
      } else if (k === '√' || k.toLowerCase() === 'r') {
        e.preventDefault();
        calcAction('√');
      }
    });
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') flushNotes();
    });
    if (doc.defaultView) doc.defaultView.addEventListener('pagehide', () => { flushNotes(); if (view === 'password') passwordClear(); });
    if (win) win.addEventListener('resize', () => {
      if (view !== 'password') return;
      if (passwordResizeTimer) clearTimeout(passwordResizeTimer);
      passwordResizeTimer = setTimeout(() => { passwordResizeTimer = null; if (view === 'password') passwordFit(); }, 90);
    });
    function back() {
      if (confirmId) {
        closeConfirm();
        return true;
      }
      if (view === 'editor') {
        if (editingDirty) persistNote(true);
        show('notes');
        return true;
      }
      if (picker) { closePicker(); return true; }
      if (view === 'calculator' || view === 'notes' || view === 'username' || view === 'distance' || view === 'password' || view === 'ai' || view === 'mine') {
        show('home');
        const entry = serviceFocus && home.querySelector('[data-service="' + serviceFocus + '"]');
        if (entry) { try { entry.focus(); } catch (e) {} }
        return true;
      }
      return false;
    }
    home.querySelectorAll('[data-service]').forEach(
      (b) =>
        (b.onclick = () => {
          buzz();
          show(b.dataset.service);
        })
    );
    count();
    return {
      open: (toolName) => show(toolName || 'home'),
      back,
      leave: () => {
        if (editingDirty) persistNote(true);
        show('home');
      },
      view: () => view
    };
  }
  return {
    normalize,
    display,
    format,
    evaluate,
    append,
    sign,
    history,
    notes,
    sortNotes,
    filterNotes,
    newNote,
    upsert,
    noteSearch,
    date,
    mount,
    ERRORS: { zero: 'zero', root: 'root' },
    NOTES_KEY,
    HISTORY_KEY,
    NOTE_LIMIT,
    TITLE_LIMIT,
    BODY_LIMIT,
    EXPR_LIMIT
  };
});
