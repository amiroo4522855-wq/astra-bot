/* Pure helpers for Astra Services: passwords, usernames and Iran place/distance rules. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AstraServiceTools = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const FA = '۰۱۲۳۴۵۶۷۸۹', AR = '٠١٢٣٤٥٦٧٨٩';
  const PERSIAN = { 'ي': 'ی', 'ى': 'ی', 'ئ': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'ہ': 'ه', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ؤ': 'و' };
  const DISPLAY = { 'ي': 'ی', 'ى': 'ی', 'ك': 'ک', 'ۀ': 'ه', 'ة': 'ه', 'ہ': 'ه', 'أ': 'ا', 'إ': 'ا', 'ٱ': 'ا', 'ؤ': 'و' };
  const PERSIAN_NAMES = {
    'علی': 'ali', 'محمد': 'mohammad', 'امیر': 'amir', 'رضا': 'reza', 'سارا': 'sara', 'آسترا': 'astra', 'پارسا': 'parsa', 'نگین': 'negin', 'نیما': 'nima', 'زهرا': 'zahra', 'مریم': 'maryam', 'حسین': 'hossein', 'فاطمه': 'fatemeh', 'آرمان': 'arman', 'آیدا': 'aida', 'مهراد': 'mehrad', 'آریا': 'aria', 'پرنیان': 'parnian', 'کیان': 'kian', 'شایان': 'shayan', 'دانیال': 'danial', 'یاسین': 'yasin', 'ماهان': 'mahan', 'امین': 'amin', 'سینا': 'sina', 'عرفان': 'erfan', 'مهسا': 'mahsa', 'نازنین': 'nazanin', 'هستی': 'hasti', 'هانیه': 'hanieh', 'سحر': 'sahar', 'سپهر': 'sepehr', 'سیاوش': 'siavash', 'فرهاد': 'farhad', 'کیمیا': 'kimia', 'آرش': 'arash', 'مهدی': 'mehdi', 'میلاد': 'milad', 'ایمان': 'iman', 'هومن': 'hooman', 'بهار': 'bahar', 'رویا': 'roya', 'آرمین': 'armin', 'نیلوفر': 'niloofar', 'فرشته': 'fereshteh', 'نیوشا': 'niousha', 'پگاه': 'pegah', 'باران': 'baran', 'آبان': 'aban', 'آذر': 'azar', 'آریانا': 'ariana', 'شروین': 'shervin', 'آرین': 'arian', 'آترین': 'atrin', 'آتوسا': 'atousa', 'آتنا': 'atena', 'شادی': 'shadi', 'مهتاب': 'mahtab', 'نگار': 'negar', 'گلناز': 'golnaz', 'سمیرا': 'samira', 'لیلا': 'leila', 'نرگس': 'narges', 'نازلی': 'nazli', 'سروش': 'soroush', 'پویا': 'pouya', 'پیام': 'payam', 'کاوه': 'kaveh', 'کیارش': 'kiarash', 'کوروش': 'kourosh', 'کسری': 'kasra', 'کامیار': 'kamyar', 'کامران': 'kamran', 'بهنام': 'behnam', 'فرشاد': 'farshad', 'فرید': 'farid', 'فرزین': 'farzin', 'امید': 'omid', 'روزبه': 'roozbeh', 'شهاب': 'shahab', 'شاهین': 'shahin', 'بابک': 'babak', 'بهراد': 'behrad', 'بهزاد': 'behzad', 'بهروز': 'behrouz', 'دارا': 'dara', 'داریوش': 'dariush', 'اردلان': 'ardalan', 'آذرخش': 'azarkhesh', 'آرسام': 'arsam', 'آرتین': 'artin', 'آرتا': 'arta', 'آریو': 'ario', 'رادین': 'radin', 'رایان': 'rayan', 'رایکا': 'rayka', 'روناک': 'ronak', 'رها': 'raha', 'ریحانه': 'reyhaneh', 'ریحان': 'reyhan', 'سمیه': 'somayeh', 'سوگند': 'sogand', 'سونیا': 'sonia', 'شکیبا': 'shakiba', 'شبنم': 'shabnam', 'شقایق': 'shaghayegh', 'شیدا': 'sheida', 'شیما': 'shima', 'شیوا': 'shiva', 'طاهره': 'tahereh', 'طاها': 'taha', 'طناز': 'tanaz', 'ترانه': 'taraneh', 'تینا': 'tina', 'ثنا': 'sana', 'ثریا': 'soraya', 'پروین': 'parvin', 'پرستو': 'parasto', 'پریا': 'paria', 'پریسا': 'parisa', 'پریناز': 'parinaz', 'پونه': 'pouneh', 'پوریا': 'pouria', 'پدرام': 'pedram', 'پژمان': 'pezhman', 'پیمان': 'peyman', 'پویان': 'pouyan', 'پژواک': 'pezhvak', 'پوپک': 'poopak', 'ایران': 'iran', 'تهران': 'tehran', 'مشهد': 'mashhad', 'اصفهان': 'isfahan', 'شیراز': 'shiraz', 'تبریز': 'tabriz', 'کرج': 'karaj', 'رشت': 'rasht', 'اهواز': 'ahvaz', 'کرمان': 'kerman', 'یزد': 'yazd', 'قم': 'qom', 'گیم': 'game', 'بازی': 'game', 'موزیک': 'music', 'هنر': 'art', 'عکاسی': 'photo', 'عکس': 'photo', 'کدنویسی': 'code', 'کد': 'code', 'طراحی': 'design', 'فناوری': 'tech', 'ورزش': 'sport', 'کتاب': 'book', 'کتابخانه': 'library', 'سفر': 'travel', 'طبیعت': 'nature', 'آسمان': 'sky', 'دریا': 'sea', 'خورشید': 'sun', 'ماه': 'moon', 'ستاره': 'star', 'گل': 'flower', 'باد': 'wind', 'آب': 'water', 'آتش': 'fire', 'زمین': 'earth', 'رنگ': 'color', 'روشن': 'light', 'تاریک': 'dark', 'آرام': 'calm', 'شاد': 'happy', 'زیبا': 'beautiful', 'سریع': 'fast', 'قوی': 'strong', 'هوشمند': 'smart', 'خلاق': 'creative', 'ناب': 'unique', 'نو': 'new', 'کلاسیک': 'classic', 'مدرن': 'modern', 'مینیمال': 'minimal'
  };
  const LETTERS = { 'ا':'a','آ':'a','ب':'b','پ':'p','ت':'t','ث':'s','ج':'j','چ':'ch','ح':'h','خ':'kh','د':'d','ذ':'z','ر':'r','ز':'z','ژ':'zh','س':'s','ش':'sh','ص':'s','ض':'z','ط':'t','ظ':'z','ع':'a','غ':'gh','ف':'f','ق':'gh','ک':'k','گ':'g','ل':'l','م':'m','ن':'n','ه':'h','ء':'','ى':'i','ي':'i','ی':'i','و':'v' };
  const DEFAULT_USERNAME = { keyword: '', style: 'clean', platform: 'general', length: 12, separator: '_', numbers: true };
  const PASSWORD_MIN_LENGTH = 8, PASSWORD_MAX_LENGTH = 64;
  const PASSWORD_GROUPS = Object.freeze({ uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lowercase: 'abcdefghijklmnopqrstuvwxyz', numbers: '0123456789', symbols: '!@#$%^&*()-_=+[]{}:;,.?/~|' });
  const PASSWORD_AMBIGUOUS = 'Il1O0o|';
  const DEFAULT_PASSWORD = Object.freeze({ length: 16, uppercase: true, lowercase: true, numbers: true, symbols: true, excludeAmbiguous: true });
  const STYLES = { clean: ['lab','studio','space','hub','daily','notes','works','craft','club','line'], creative: ['nova','orbit','luna','pixel','echo','vibe','wave','moss','iris','frost','quartz','velvet','spark','cloud'], gaming: ['ace','ninja','ghost','blaze','shadow','storm','viper','raven','wolf','cyber','flux','drift','zero','prime'], minimal: ['x','io','co','hq','id','me','go','up'] };
  const BASES = ['astra','nova','orbit','luna','pixel','echo','mira','zen','sky','niko','raven','atlas','onyx','jade','vibe','wave','lumen','sage','aero','milo','iris','frost','cobalt','quartz','velvet','spark','moss','amber','river','cloud'];
  const PLATFORMS = { general: { min: 3, max: 30, separators: ['', '_', '.', '-'] }, instagram: { min: 3, max: 30, separators: ['', '_', '.'] }, telegram: { min: 5, max: 32, separators: ['', '_'] }, x: { min: 4, max: 15, separators: ['', '_'] } };
  function fa(value) { return String(value).replace(/[0-9]/g, d => FA[Number(d)]); }
  function passwordOptions(options) {
    const o = options && typeof options === 'object' ? options : {}, out = { length: DEFAULT_PASSWORD.length };
    if (o.length !== '' && o.length != null && (typeof o.length === 'number' || typeof o.length === 'string')) {
      const n = Number(o.length);
      if (Number.isFinite(n)) out.length = Math.min(PASSWORD_MAX_LENGTH, Math.max(PASSWORD_MIN_LENGTH, Math.round(n)));
    }
    for (const key of ['uppercase', 'lowercase', 'numbers', 'symbols', 'excludeAmbiguous']) out[key] = typeof o[key] === 'boolean' ? o[key] : DEFAULT_PASSWORD[key];
    return out;
  }
  function passwordGroups(options) {
    const o = passwordOptions(options);
    return Object.keys(PASSWORD_GROUPS).filter(key => o[key]).map(key => ({
      id: key,
      chars: o.excludeAmbiguous ? Array.from(PASSWORD_GROUPS[key]).filter(c => !PASSWORD_AMBIGUOUS.includes(c)).join('') : PASSWORD_GROUPS[key]
    }));
  }
  function passwordCrypto(source) {
    if (source === undefined) {
      if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') source = globalThis.crypto;
      else if (typeof module === 'object' && module.exports && typeof require === 'function') {
        try { const node = require('crypto'); source = node.webcrypto || { getRandomValues: array => node.randomFillSync(array) }; } catch (e) {}
      }
    }
    if (!source || typeof source.getRandomValues !== 'function') throw new Error('password-crypto');
    return source;
  }
  function passwordRandom(source) {
    const crypto = passwordCrypto(source), buffer = new Uint32Array(64);
    let index = buffer.length;
    return function (max) {
      if (!Number.isInteger(max) || max < 1 || max > 0x100000000) throw new Error('password-range');
      const range = 0x100000000, limit = range - (range % max);
      for (let attempt = 0; attempt < 128; attempt++) {
        if (index === buffer.length) {
          try { crypto.getRandomValues(buffer); } catch (e) { throw new Error('password-crypto'); }
          index = 0;
        }
        const value = buffer[index++];
        if (value < limit) return value % max;
      }
      throw new Error('password-random');
    };
  }
  function generatePassword(options, source) {
    const o = passwordOptions(options), groups = passwordGroups(o);
    if (!groups.length) throw new Error('password-groups');
    const pool = groups.map(g => g.chars).join(''), random = passwordRandom(source);
    // Rejection keeps the result uniform among passwords containing every selected group.
    for (let attempt = 0; attempt < 128; attempt++) {
      const chars = [];
      for (let i = 0; i < o.length; i++) chars.push(pool[random(pool.length)]);
      if (groups.every(group => chars.some(c => group.chars.includes(c)))) return chars.join('');
    }
    throw new Error('password-random');
  }
  function passwordStrength(options) {
    const o = passwordOptions(options), groups = passwordGroups(o), pool = groups.reduce((n, group) => n + group.chars.length, 0);
    if (!pool) return { pool: 0, bits: 0, score: 0, level: 'none' };
    // Inclusion-exclusion accounts for the requirement that every selected group appears.
    let probability = 0;
    for (let mask = 0; mask < (1 << groups.length); mask++) {
      let removed = 0, count = 0;
      for (let i = 0; i < groups.length; i++) if (mask & (1 << i)) { removed += groups[i].chars.length; count++; }
      probability += (count % 2 ? -1 : 1) * Math.pow((pool - removed) / pool, o.length);
    }
    const bits = Math.max(0, o.length * Math.log2(pool) + Math.log2(Math.max(Number.EPSILON, probability)));
    const score = bits < 45 ? 1 : bits < 70 ? 2 : bits < 100 ? 3 : 4;
    return { pool, bits: Math.round(bits), score, level: ['none', 'weak', 'medium', 'strong', 'excellent'][score] };
  }
  function placeNormalize(value) {
    return String(value == null ? '' : value).normalize('NFKC').replace(/[يىئكۀةہأإآٱؤ]/g, c => PERSIAN[c] || c).replace(/[۰-۹٠-٩]/g, d => { const i=FA.indexOf(d); return String(i >= 0 ? i : AR.indexOf(d)); }).replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,'').replace(/[\u200c\u200d]/g,' ').toLowerCase().trim();
  }
  function placeKey(value) { return placeNormalize(value).replace(/[^\p{L}\p{N}]/gu,''); }
  function placeRow(row, contexts, global) {
    if (!Array.isArray(row) || row.length < 4) return null;
    const r = { id: String(row[0]), name: String(row[1] || ''), province: Number(row[2]), kind: Number(row[3]) };
    if (global) {
      r.english = String(row[4] || '');
      r.context = Array.isArray(contexts) && row[5] != null ? String(contexts[row[5]] || '') : '';
      r.hasCoordinates = row[6] === 1 || row[6] === true; r.aliases = Array.isArray(row[7]) ? row[7].map(String) : [];
    } else {
      r.lat = row[4] == null ? null : Number(row[4]); r.lng = row[5] == null ? null : Number(row[5]);
      r.context = Array.isArray(contexts) && row[6] != null ? String(contexts[row[6]] || '') : '';
      r.english = String(row[7] || ''); r.aliases = Array.isArray(row[8]) ? row[8].map(String) : [];
      r.hasCoordinates = Number.isFinite(r.lat) && Number.isFinite(r.lng);
    }
    return r;
  }
  function makeIndex(rows, contexts, global) {
    return (Array.isArray(rows) ? rows : []).map(r => {
      const p = placeRow(r, contexts, global); if (!p) return null;
      p.keys = [p.name, p.english].concat(p.aliases || []).map(placeKey).filter(Boolean);
      return p;
    }).filter(Boolean);
  }
  function searchPlaces(index, query, options) {
    const opt = options || {}, normalized=placeNormalize(query), prefix=normalized.match(/^(استان|شهر|روستای|روستا)\s+(.+)$/), q = placeKey(prefix?prefix[2]:query), pval=Number(opt.province), kval=Number(opt.kind), province = opt.province == null || opt.province === '' || !Number.isFinite(pval) ? null : pval, kind = opt.kind == null || opt.kind === '' || !Number.isFinite(kval) ? (prefix?(prefix[1]==='استان'?0:prefix[1]==='شهر'?1:2):null) : kval, limit = Math.min(50, Math.max(1, Number(opt.limit) || 25));
    const matches = [];let total=0;
    const rank=p=>q?(p.kind===1?0:p.kind===0?1:2):p.kind;
    const cmp=(a,b)=>a.score-b.score || rank(a.p)-rank(b.p) || Number(!!b.p.hasCoordinates)-Number(!!a.p.hasCoordinates) || (a.p.name < b.p.name ? -1 : a.p.name > b.p.name ? 1 : 0) || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0);
    for (const p of Array.isArray(index) ? index : []) {
      if (province !== null && p.province !== province) continue;
      if (kind !== null && p.kind !== kind) continue;
      let score = 3;
      if (q) {
        const keys = p.keys || [p.name,p.english].concat(p.aliases||[]).map(placeKey).filter(Boolean);
        if (keys.some(k => k === q)) score = 0;
        else if (keys.some(k => k.startsWith(q))) score = 1;
        else if (keys.some(k => k.includes(q))) score = 2;
        else continue;
      }
      total++;
      const candidate={p,score};
      if(matches.length<limit){matches.push(candidate);matches.sort(cmp);}
      else if(cmp(candidate,matches[matches.length-1])<0){matches[matches.length-1]=candidate;matches.sort(cmp);}
    }
    return { total, items: matches.map(x => x.p) };
  }
  function validCoordinates(lat, lng, iran) {
    if (lat == null || lng == null || lat === '' || lng === '') return false;
    const a = Number(lat), b = Number(lng);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) return false;
    return !iran || (a >= 24 && a <= 41 && b >= 43 && b <= 65);
  }
  function haversine(a,b) {
    if (!a || !b || !validCoordinates(a.lat,a.lng) || !validCoordinates(b.lat,b.lng)) throw new Error('coordinates');
    const rad = Math.PI/180, dlat=(b.lat-a.lat)*rad, dlng=(b.lng-a.lng)*rad;
    const h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlng/2)**2;
    return 2*6371.0088*Math.asin(Math.min(1,Math.sqrt(Math.max(0,h))));
  }
  function distanceFormat(km) {
    if (!Number.isFinite(km) || km < 0) throw new Error('distance');
    if (km < 1) { const m=Math.round(km*1000); return m>=1000?{value:1,unit:'کیلومتر'}:{value:m,unit:'متر'}; }
    const value = km < 10 ? Number(km.toFixed(2)) : km < 100 ? Number(km.toFixed(1)) : Math.round(km);
    return { value, unit: 'کیلومتر' };
  }
  function routeUrl(a,b) {
    if (!a || !b || !validCoordinates(a.lat,a.lng) || !validCoordinates(b.lat,b.lng)) throw new Error('coordinates');
    return 'https://router.project-osrm.org/route/v1/driving/'+a.lng+','+a.lat+';'+b.lng+','+b.lat+'?overview=false&steps=false&alternatives=false';
  }
  function mapUrl(a,b) {
    if (!a || !b || !validCoordinates(a.lat,a.lng) || !validCoordinates(b.lat,b.lng)) throw new Error('coordinates');
    return 'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route='+encodeURIComponent(a.lat+','+a.lng+';'+b.lat+','+b.lng);
  }
  function parseRoute(data) {
    if (!data || data.code !== 'Ok' || !Array.isArray(data.routes) || !data.routes.length) return null;
    const r=data.routes[0];
    if (!r || !Number.isFinite(r.distance) || r.distance < 0) return null;
    return { distance:r.distance/1000, duration:Number.isFinite(r.duration) && r.duration>=0?r.duration:null };
  }
  function durationFormat(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '';
    if (seconds<60) return 'کمتر از یک دقیقه';
    const m=Math.max(1,Math.round(seconds/60));
    if (m < 60) return fa(m)+' دقیقه';
    const h=Math.floor(m/60), rem=m%60;
    return fa(h)+' ساعت'+(rem?' و '+fa(rem)+' دقیقه':'');
  }
  function random(rng) { const n=typeof rng === 'function' ? rng() : Math.random(); return Number.isFinite(n)?Math.max(0,Math.min(.999999999,n)):Math.random(); }
  function pick(list,rng) { return list[Math.floor(random(rng)*list.length)%list.length]; }
  function transliterate(text) {
    const s=String(text || '').normalize('NFKC').replace(/[يىكۀةہأإٱؤ]/g,c=>DISPLAY[c]||c).replace(/[\u064b-\u065f\u0670\u0640]/g,'').trim();
    if (!s) return '';
    if (PERSIAN_NAMES[s]) return PERSIAN_NAMES[s];
    const parts=s.split(/[\s\u200c\u200d_-]+/).filter(Boolean);
    const out=[];
    for (const part of parts) {
      if (PERSIAN_NAMES[part]) { out.push(PERSIAN_NAMES[part]); continue; }
      const ascii=part.normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
      if (/^[a-z0-9]+$/i.test(ascii)) { out.push(ascii.toLowerCase()); continue; }
      let value='';
      for (let i=0;i<part.length;i++) {
        const c=part[i];
        if (/[0-9۰-۹٠-٩]/.test(c)) { const n=FA.indexOf(c); value += n>=0?String(n):AR.indexOf(c)>=0?String(AR.indexOf(c)):c; continue; }
        if (c==='و') { const prev=part[i-1],next=part[i+1]; value += i>0 && prev && !/[اآی]/.test(prev) && next && !/[اآی]/.test(next) ? 'o' : 'v'; }
        else if (c==='ی') value += i===0?'y':'i';
        else if (LETTERS[c]) value += LETTERS[c];
        else if (/[a-z0-9]/i.test(c)) value += c.toLowerCase();
      }
      if (value) out.push(value);
    }
    return out.join(' ');
  }
  function usernameBase(text) {
    const raw=String(text || '').slice(0,64);
    const translated=transliterate(raw);
    return translated.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' ');
  }
  function usernameOptions(options) {
    const o=options||{}, platform=Object.prototype.hasOwnProperty.call(PLATFORMS,o.platform)?o.platform:'general', rules=PLATFORMS[platform];
    let length=Number(o.length); if (!Number.isFinite(length)) length=DEFAULT_USERNAME.length; length=Math.min(rules.max,Math.max(rules.min,Math.round(length)));
    const separator=rules.separators.includes(o.separator)?o.separator:'_';
    return { keyword:String(o.keyword||'').slice(0,64), style:Object.prototype.hasOwnProperty.call(STYLES,o.style)?o.style:'clean', platform, length, separator, numbers:o.numbers!==false };
  }
  function usernameCandidates(options,rng) {
    const o=usernameOptions(options), rules=PLATFORMS[o.platform], base=usernameBase(o.keyword), pool=STYLES[o.style], out=[], seen=new Set();
    const sep=o.separator||'', stem=base?base.replace(/\s+/g,sep||''):'', head=stem||pick(BASES,rng);
    const cleanCandidate=v=>v.replace(/^[._-]+|[._-]+$/g,'').replace(/[._-]{2,}/g,sep);
    function add(value) {
      const v=cleanCandidate(value);
      if (v.length<rules.min || v.length>o.length || !/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/.test(v) || (o.platform!=='general' && v.includes('-')) || ((o.platform==='telegram'||o.platform==='x') && v.includes('.')) || seen.has(v)) return false;
      seen.add(v);out.push(v);return true;
    }
    const start=Math.floor(random(rng)*pool.length)%pool.length;
    for(let i=0;i<100 && out.length<12;i++) {
      const suffix=pool[(start+i)%pool.length];
      const digit=String(10+((Math.floor(random(rng)*90)+i)%90));
      if(i===0 && stem && stem.length>=rules.min && stem.length<=o.length) { if(add(stem))continue; }
      const word=head.length>o.length?head.slice(0,o.length):head;
      const includeNumber=o.numbers && (i%3!==1 || o.style==='minimal');
      if(includeNumber && (i%3===2 || o.style==='minimal' && i%3===0)) {
        const tail=sep+digit; const cap=Math.max(1,o.length-tail.length); if(cap>=rules.min-2 && add(word.slice(0,cap)+tail))continue;
      }
      const fitSuffix=(word.length+sep.length+suffix.length<=o.length);
      if(fitSuffix && suffix!==word) {
        const candidate=word+sep+suffix;
        if(includeNumber && candidate.length+sep.length+digit.length<=o.length && add(candidate+sep+digit))continue;
        if(add(candidate))continue;
      }
      if(includeNumber && word.length+sep.length+digit.length<=o.length && add(word+sep+digit))continue;
      if(o.numbers && word.length+sep.length+digit.length<=o.length && add(word+sep+digit))continue;
      if(word.length>=rules.min && add(word))continue;
      if(word.length<rules.min && add(word+sep+suffix.slice(0,rules.min-word.length-sep.length)))continue;
    }
    if(out.length<12) {
      for(let i=0;out.length<12 && i<150;i++) {
        const word=head.length>o.length?head.slice(0,o.length):head, suffix=pool[i%pool.length];
        if(i<pool.length && add(word+sep+suffix))continue;
        if(i<pool.length && add(suffix+sep+word))continue;
        if(o.numbers){const n=String(i+1),cap=Math.max(1,o.length-n.length-sep.length);if(add(word.slice(0,cap)+sep+n))continue;}
        const fallback=BASES[i%BASES.length];if(add(fallback.slice(0,o.length)))continue;
        if(word.length>rules.min && add(word.slice(0,Math.max(rules.min,word.length-(i%Math.max(1,word.length-rules.min+1))))))continue;
      }
    }
    return out;
  }
  async function loadGzip(url, fetcher, win) {
    const f=fetcher || (typeof fetch==='function'?fetch:null); if (!f) throw new Error('fetch');
    const res=await f(url,{cache:'force-cache'}); if (!res.ok) throw new Error('http-'+res.status);
    const bytes=new Uint8Array(await res.arrayBuffer());
    if (bytes[0] !== 31 || bytes[1] !== 139) { const plain=typeof TextDecoder!=='undefined'?new TextDecoder().decode(bytes):String.fromCharCode.apply(null,bytes); return JSON.parse(plain); }
    if (win && typeof win.DecompressionStream==='function' && typeof Response==='function') {
      try { const stream=new Response(bytes).body.pipeThrough(new win.DecompressionStream('gzip')); return JSON.parse(await new Response(stream).text()); } catch(e) {}
    }
    const lib=(win&&win.fflate)||(typeof globalThis!=='undefined'&&globalThis.fflate);
    if (!lib || typeof lib.gunzipSync!=='function') throw new Error('gzip');
    const text=typeof TextDecoder!=='undefined'?new TextDecoder().decode(lib.gunzipSync(bytes)):lib.strFromU8(lib.gunzipSync(bytes));
    return JSON.parse(text);
  }
  return { fa, passwordOptions, passwordGroups, generatePassword, passwordStrength, DEFAULT_PASSWORD, PASSWORD_GROUPS, PASSWORD_AMBIGUOUS, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, placeNormalize, placeKey, placeRow, makeIndex, searchPlaces, validCoordinates, haversine, distanceFormat, routeUrl, mapUrl, parseRoute, durationFormat, transliterate, usernameBase, usernameOptions, usernameCandidates, loadGzip, DEFAULT_USERNAME, PLATFORMS, STYLES };
});
