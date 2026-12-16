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
      noteTimer = null;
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
        icon(name === 'calculator' ? 'calculator' : 'note') +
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
      const b = tool.querySelector('[data-svc-back]');
      if (b)
        b.onclick = () => {
          buzz();
          back();
        };
    }
    function show(next) {
      flushNotes();
      closeConfirm();
      if (next === 'editor' && !editing) next = 'notes';
      view = ['calculator', 'notes', 'editor'].includes(next) ? next : 'home';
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
      } else {
        tool.innerHTML = editorMarkup(editing);
        wireEditor();
      }
      wireBack();
      scroll();
      if (view !== 'home') focus('[data-svc-back]');
    }
    doc.addEventListener('keydown', (e) => {
      if (
        view !== 'calculator' ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
      )
        return;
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
    if (doc.defaultView) doc.defaultView.addEventListener('pagehide', flushNotes);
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
      if (view === 'calculator' || view === 'notes') {
        show('home');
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
