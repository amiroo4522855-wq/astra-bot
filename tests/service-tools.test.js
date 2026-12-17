'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),a=require(path.join(root,'docs/assets/service-tools.js'));
const dir=path.join(root,'docs/assets/iran-places');
const meta=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));
const readGzip=file=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir,file))));
function seeded(seed=23){let x=seed;return ()=>{x=(x*1664525+1013904223)>>>0;return x/4294967296;};}

const passwordOnly = key => ({ uppercase: false, lowercase: false, numbers: false, symbols: false, [key]: true });
const secure = require('node:crypto').webcrypto;

test('password options normalize length and retain explicitly disabled groups', () => {
  assert.deepEqual(a.passwordOptions(), a.DEFAULT_PASSWORD);
  assert.equal(a.passwordOptions({ length: 1 }).length, 8);
  assert.equal(a.passwordOptions({ length: 99 }).length, 64);
  assert.equal(a.passwordOptions({ length: 12.6 }).length, 13);
  assert.equal(a.passwordOptions({ length: '' }).length, 16);
  assert.equal(a.passwordOptions({ length: 'invalid' }).length, 16);
  assert.equal(a.passwordOptions({ length: Symbol('invalid') }).length, 16);
  assert.equal(a.passwordOptions({ length: '24', symbols: false }).symbols, false);
  assert.equal(a.passwordGroups(passwordOnly('numbers')).length, 1);
  assert.equal(a.passwordGroups({ uppercase: false, lowercase: false, numbers: false, symbols: false }).length, 0);
  assert.throws(() => a.generatePassword({ uppercase: false, lowercase: false, numbers: false, symbols: false }, secure), /password-groups/);
});

test('passwords use secure randomness, exact lengths, and each selected group', () => {
  const results = new Set();
  for (const length of [8, 12, 16, 24, 32, 64]) {
    for (const excludeAmbiguous of [true, false]) {
      const options = { length, excludeAmbiguous }, groups = a.passwordGroups(options), pool = groups.map(g => g.chars).join('');
      for (let i = 0; i < 20; i++) {
        const value = a.generatePassword(options, secure);
        assert.equal(value.length, length); assert.ok(Array.from(value).every(c => pool.includes(c)), value);
        for (const group of groups) assert.ok(Array.from(value).some(c => group.chars.includes(c)), group.id + ': ' + value);
        if (excludeAmbiguous) assert.ok(!Array.from(value).some(c => a.PASSWORD_AMBIGUOUS.includes(c)), value);
        if (length === 16) results.add(value);
      }
    }
  }
  assert.equal(results.size, 40);
  assert.equal(a.generatePassword({ ...passwordOnly('numbers'), length: 8, excludeAmbiguous: true }, secure).length, 8);
  assert.match(a.generatePassword({ ...passwordOnly('numbers'), length: 64, excludeAmbiguous: true }, secure), /^[2-9]{64}$/);
  assert.match(a.generatePassword({ ...passwordOnly('symbols'), length: 64, excludeAmbiguous: true }, secure), /^[!@#$%^&*()\-_=+[\]{}:;,.?/~]{64}$/);
  assert.ok(a.passwordGroups({ ...passwordOnly('symbols'), excludeAmbiguous: false })[0].chars.includes('|'));
  assert.ok(!a.passwordGroups({ ...passwordOnly('symbols'), excludeAmbiguous: true })[0].chars.includes('|'));
});

test('password rejection sampling avoids modulo bias and never falls back to Math.random', () => {
  let calls = 0;
  const rejecting = { getRandomValues(array) { calls++; array.fill(0xffffffff); return array; } };
  assert.throws(() => a.generatePassword({ ...passwordOnly('lowercase'), length: 8, excludeAmbiguous: false }, rejecting), /password-random/);
  assert.ok(calls >= 2);
  const boundary = { getRandomValues(array) { array.fill(0); if (calls++ === 0) array[0] = 0xffffffff; return array; } };
  calls = 0;
  assert.equal(a.generatePassword({ ...passwordOnly('lowercase'), length: 8, excludeAmbiguous: false }, boundary), 'aaaaaaaa');
  assert.throws(() => a.generatePassword({}, null), /password-crypto/);
  assert.throws(() => a.generatePassword({}, {}), /password-crypto/);
  assert.throws(() => a.generatePassword({}, { getRandomValues() { throw new Error('disabled'); } }), /password-crypto/);
  assert.throws(() => a.generatePassword({ length: 8 }, { getRandomValues(array) { array.fill(0); return array; } }), /password-random/);
});

test('password strength estimates the configured pool and distinguishes weak and strong settings', () => {
  assert.deepEqual(a.passwordStrength({ uppercase: false, lowercase: false, numbers: false, symbols: false }), { pool: 0, bits: 0, score: 0, level: 'none' });
  const weak = a.passwordStrength({ ...passwordOnly('numbers'), length: 8, excludeAmbiguous: true });
  assert.equal(weak.pool, 8); assert.equal(weak.level, 'weak'); assert.equal(weak.score, 1);
  const medium = a.passwordStrength({ ...passwordOnly('numbers'), length: 18, excludeAmbiguous: true });
  assert.equal(medium.level, 'medium');
  const strong = a.passwordStrength({ length: 12 }); assert.equal(strong.level, 'strong');
  assert.equal(a.passwordStrength({ length: 8 }).bits, 50);
  const excellent = a.passwordStrength(); assert.equal(excellent.level, 'excellent'); assert.equal(excellent.score, 4); assert.ok(excellent.bits >= 100);
  assert.ok(a.passwordStrength({ length: 64 }).bits > excellent.bits);
});

test('username generation transliterates Persian, normalizes input and respects all platform rules',()=>{
 assert.equal(a.usernameBase('آسترا'),'astra');assert.equal(a.usernameBase('سارا'),'sara');assert.equal(a.usernameBase('محمد رضا'),'mohammad reza');assert.equal(a.usernameBase('Sára ۱۲۳'),'sara 123');assert.equal(a.usernameBase('<script>!'),'script');
 for(const platform of Object.keys(a.PLATFORMS))for(const style of Object.keys(a.STYLES))for(const separator of ['', '_', '.', '-']){
  const opt={keyword:'آسترا',style,platform,separator,length:12,numbers:false},rules=a.PLATFORMS[platform],values=a.usernameCandidates(opt,seeded(42));
  assert.equal(values.length,12,platform+' '+style+' '+separator);assert.equal(new Set(values).size,12);for(const v of values){assert.ok(v.length>=rules.min&&v.length<=rules.max,v);assert.match(v,/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/);assert.ok(!/\d/.test(v),v);if(platform==='telegram'||platform==='x')assert.ok(!v.includes('.'));if(platform!=='general')assert.ok(!v.includes('-'));}
 }
 assert.equal(a.usernameOptions({platform:'x',length:99}).length,15);assert.equal(a.usernameOptions({platform:'telegram',length:1}).length,5);assert.equal(a.usernameOptions({platform:'instagram',separator:'-'}).separator,'_');
 assert.deepEqual(a.usernameCandidates({keyword:'آسترا',style:'clean',length:12,separator:'_',numbers:true},()=>.3),a.usernameCandidates({keyword:'آسترا',style:'clean',length:12,separator:'_',numbers:true},()=>.3));
});

test('username suggestions vary without a keyword and are safe for unusually long or empty input',()=>{
 const values=a.usernameCandidates({keyword:'',style:'creative',length:15,separator:'_',numbers:true},seeded(8));assert.equal(new Set(values).size,12);assert.ok(values.every(v=>v.length<=15));
 const empty=a.usernameCandidates({keyword:'!@#$%',style:'clean',length:8,separator:'',numbers:false},()=>0);assert.equal(empty.length,12);assert.ok(empty.every(v=>/^[a-z0-9]+$/.test(v)));
 const long=a.usernameCandidates({keyword:'a'.repeat(64),style:'minimal',length:4,platform:'x',separator:'_',numbers:false},()=>.1);assert.equal(new Set(long).size,12);assert.ok(long.every(v=>v.length<=4));
});

test('Persian place keys normalize spelling, spaces, digits and Latin queries',()=>{
 assert.equal(a.placeKey('يَزْد'),a.placeKey('یزد'));assert.equal(a.placeKey('خرم‌آباد'),a.placeKey('خرم آباد'));assert.equal(a.placeKey('کُردستان'),a.placeKey('کردستان'));assert.equal(a.placeKey('۱۲۳'),a.placeKey('123'));assert.equal(a.placeKey('Mashhad'),a.placeKey('mashhad'));assert.equal(a.placeKey('!'), '');
 const p=a.placeRow(['c1','تهران',0,1,'tehran',null,1,['طهران']],[],true);assert.deepEqual(a.searchPlaces([p],'طهران').items.map(x=>x.id),['c1']);assert.equal(a.searchPlaces([p],'tehran').items.length,1);assert.equal(a.searchPlaces([p],'تهران',{province:1}).total,0);assert.equal(a.searchPlaces([p],'تهران',{kind:2}).total,0);assert.equal(a.searchPlaces([p],'شهر تهران').items[0].id,'c1');
});

test('Iran data has 31 provinces, all official village records and consistent compressed shards',()=>{
 assert.equal(meta.provinces.length,31);assert.equal(new Set(meta.provinces.map(p=>p.id)).size,31);assert.equal(meta.counts.provinces,31);assert.equal(meta.counts.officialVillages,97716);assert.ok(meta.counts.cities>1200);assert.ok(meta.counts.villages>97000);assert.ok(meta.counts.coordinates>60000);
 const global=readGzip('search.json.gz'),seen=new Set();assert.equal(global.rows.length,meta.counts.total);for(const row of global.rows){assert.ok(!seen.has(row[0]),row[0]);seen.add(row[0]);assert.ok(row[2]>=0&&row[2]<31);assert.ok(row[3]>=0&&row[3]<=2);}
 const contexts=global.contexts;let coords=0,official=0;
 for(let pi=0;pi<31;pi++){
  const data=readGzip('p'+String(pi).padStart(2,'0')+'.json.gz'),province=meta.provinces[pi];assert.ok(data.rows.length>0);assert.equal(data.rows.filter(r=>r[3]===1).length,province.cities);assert.equal(data.rows.filter(r=>r[3]===2).length,province.villages);
  for(const r of data.rows){assert.equal(r[2],pi);assert.ok(seen.has(r[0]));if(r[0].startsWith('v'))official++;if(r[4]!==null&&r[5]!==null){coords++;assert.ok(a.validCoordinates(r[4],r[5],true),r[0]);}else assert.equal(r[4],null);if(r[6]!=null)assert.ok(data.contexts[r[6]]);}
  assert.ok(fs.statSync(path.join(dir,'p'+String(pi).padStart(2,'0')+'.json.gz')).size<500000);
 }
 assert.equal(official,meta.counts.officialVillages);assert.equal(coords,meta.counts.coordinates);assert.ok(contexts.length>1000);assert.ok(fs.statSync(path.join(dir,'search.json.gz')).size<3500000);
});

test('global search finds major cities, province capitals, Persian aliases and villages with context',()=>{
 const data=readGzip('search.json.gz'),index=a.makeIndex(data.rows,data.contexts,true);
 for(const [q,id] of [['تهران','c1126'],['مشهد','c967'],['طهران','c1126'],['Mashad','c967'],['Esfahan','c185'],['قم','c961']])assert.ok(a.searchPlaces(index,q,{limit:10}).items.some(p=>p.id===id),q);
 assert.ok(a.searchPlaces(index,'کندوان',{province:19,kind:2}).items.some(p=>p.context.includes('اسکو')));
 assert.ok(a.searchPlaces(index,'ابیانه',{province:22,kind:2}).items.some(p=>p.name==='ابیانه'&&p.hasCoordinates));
 assert.ok(a.searchPlaces(index,'کردستان',{kind:0}).items.some(p=>p.id==='p7'));assert.equal(a.searchPlaces(index,'تهران').items[0].id,'c1126');assert.equal(a.searchPlaces(index,'استان تهران').items[0].id,'p0');
 assert.equal(a.searchPlaces(index,'zzzzzzzzzzzz',{limit:25}).total,0);
 assert.equal(a.searchPlaces(index,'',{kind:2,limit:25}).items.length,25);
});

test('distance is spherical, symmetric, rejects missing coordinates and formats Persian units',()=>{
 const tehran=meta.quick.find(x=>x.name==='تهران'),mashhad=meta.quick.find(x=>x.name==='مشهد'),isfahan=meta.quick.find(x=>x.name==='اصفهان');
 const d=a.haversine(tehran,mashhad);assert.ok(d>740&&d<755,d);assert.equal(a.haversine(tehran,mashhad),a.haversine(mashhad,tehran));assert.equal(a.haversine(tehran,tehran),0);assert.ok(a.haversine(tehran,isfahan)>335&&a.haversine(tehran,isfahan)<345);
 assert.throws(()=>a.haversine({lat:null,lng:51},tehran));assert.throws(()=>a.haversine({lat:91,lng:0},tehran));assert.equal(a.validCoordinates(null,51),false);assert.equal(a.validCoordinates(0,0,true),false);assert.equal(a.validCoordinates(35,51,true),true);
 assert.deepEqual(a.distanceFormat(.5),{value:500,unit:'متر'});assert.deepEqual(a.distanceFormat(.9999),{value:1,unit:'کیلومتر'});assert.deepEqual(a.distanceFormat(12.345),{value:12.3,unit:'کیلومتر'});assert.equal(a.fa(123),'۱۲۳');assert.equal(a.durationFormat(3600),'۱ ساعت');assert.equal(a.durationFormat(3660),'۱ ساعت و ۱ دقیقه');assert.equal(a.durationFormat(0),'کمتر از یک دقیقه');
});

test('road routing never substitutes straight-line data and rejects malformed responses',()=>{
 assert.equal(a.parseRoute({code:'NoRoute',routes:[]}),null);assert.equal(a.parseRoute({code:'Ok',routes:[{distance:-1,duration:1}]}),null);assert.equal(a.parseRoute({code:'Ok',routes:[{distance:'1000',duration:60}]}),null);assert.deepEqual(a.parseRoute({code:'Ok',routes:[{distance:1000,duration:60}]}),{distance:1,duration:60});assert.deepEqual(a.parseRoute({code:'Ok',routes:[{distance:1000}]}),{distance:1,duration:null});
 const x={lat:35,lng:51},y={lat:36,lng:59};assert.ok(a.routeUrl(x,y).startsWith('https://router.project-osrm.org/route/v1/driving/51,35;59,36'));assert.ok(a.mapUrl(x,y).includes('35%2C51%3B36%2C59'));assert.throws(()=>a.routeUrl(null,y));
});

test('gzip loader supports raw JSON fallback and the vendored decompressor',async()=>{
 const data={ok:true},raw=Buffer.from(JSON.stringify(data)),gzip=zlib.gzipSync(raw),vendor={gunzipSync:zlib.gunzipSync};
 const fetcher=bytes=>async()=>({ok:true,arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)});
 assert.deepEqual(await a.loadGzip('raw',fetcher(raw),{}),data);assert.deepEqual(await a.loadGzip('gzip',fetcher(gzip),{fflate:vendor}),data);await assert.rejects(a.loadGzip('bad',async()=>({ok:false,status:404}),{}),/404/);
});
