#!/usr/bin/env python3
"""Build the offline Iran gazetteer used by Astra's distance service.

The generated data is intentionally compact and is checked in because GitHub Pages is
static. Sources are public and attributed in docs/assets/iran-places/ATTRIBUTION.txt.

Example (download sources separately; paths below are local copies):
  python scripts/build_iran_places.py --admin /path/locations.json \
    --ft-dir /path/ft-places-data/v1-20261202/IR \
    --cities /path/iran-cities/src/data.json \
    --localities /path/IR.json.gz --deep /path/IR.json
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/assets/iran-places'
# FT index region order; also the stable province IDs used by the UI.
REGIONS = [
    ('Tehran', 'تهران', 'تهران', 'tehran'),
    ('Zanjan', 'زنجان', 'زنجان', 'zanjan'),
    ('Yazd Province', 'یزد', 'یزد', 'yazd'),
    ('Semnan', 'سمنان', 'سمنان', 'semnan'),
    ('Mazandaran', 'مازندران', 'ساری', 'mazandaran'),
    ('Markazi', 'مرکزی', 'اراک', 'markazi'),
    ('Lorestan Province', 'لرستان', 'خرم‌آباد', 'lorestan'),
    ('Kurdistan Province', 'کردستان', 'سنندج', 'kurdistan'),
    ('Kohgiluyeh and Boyer-Ahmad', 'کهگیلویه و بویراحمد', 'یاسوج', 'kohgiluyeh'),
    ('Khuzestan', 'خوزستان', 'اهواز', 'khuzestan'),
    ('Kermanshah Province', 'کرمانشاه', 'کرمانشاه', 'kermanshah'),
    ('Kerman', 'کرمان', 'کرمان', 'kerman'),
    ('Ilam Province', 'ایلام', 'ایلام', 'ilam'),
    ('Hormozgan', 'هرمزگان', 'بندرعباس', 'hormozgan'),
    ('Hamadan Province', 'همدان', 'همدان', 'hamadan'),
    ('Gilan Province', 'گیلان', 'رشت', 'gilan'),
    ('Fars', 'فارس', 'شیراز', 'fars'),
    ('Chaharmahal and Bakhtiari', 'چهارمحال و بختیاری', 'شهرکرد', 'chaharmahal'),
    ('Bushehr', 'بوشهر', 'بوشهر', 'bushehr'),
    ('East Azerbaijan', 'آذربایجان شرقی', 'تبریز', 'east-azerbaijan'),
    ('West Azerbaijan', 'آذربایجان غربی', 'ارومیه', 'west-azerbaijan'),
    ('Ardabil Province', 'اردبیل', 'اردبیل', 'ardabil'),
    ('Isfahan', 'اصفهان', 'اصفهان', 'isfahan'),
    ('Golestan', 'گلستان', 'گرگان', 'golestan'),
    ('Qazvin Province', 'قزوین', 'قزوین', 'qazvin'),
    ('Qom Province', 'قم', 'قم', 'qom'),
    ('Sistan and Baluchestan', 'سیستان و بلوچستان', 'زاهدان', 'sistan-baluchestan'),
    ('South Khorasan Province', 'خراسان جنوبی', 'بیرجند', 'south-khorasan'),
    ('Razavi Khorasan', 'خراسان رضوی', 'مشهد', 'razavi-khorasan'),
    ('North Khorasan', 'خراسان شمالی', 'بجنورد', 'north-khorasan'),
    ('Alborz Province', 'البرز', 'کرج', 'alborz'),
]
PERSIAN_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
PERSIAN = str.maketrans({'ي':'ی','ى':'ی','ئ':'ی','ك':'ک','ۀ':'ه','ة':'ه','ہ':'ه','أ':'ا','إ':'ا','آ':'ا','ٱ':'ا','ؤ':'و'})
DISPLAY = str.maketrans({'ي':'ی','ى':'ی','ك':'ک','ۀ':'ه','ة':'ه','ہ':'ه','أ':'ا','إ':'ا','ٱ':'ا','ؤ':'و'})
DIACRITICS = re.compile(r'[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]')
SEPARATORS = re.compile(r'[\u200c\u200d\s]+')


def clean(s: str) -> str:
    s = unicodedata.normalize('NFKC', str(s or '')).translate(DISPLAY).translate(PERSIAN_DIGITS)
    s = DIACRITICS.sub('', s)
    s = SEPARATORS.sub(' ', s).strip()
    return s


def key(s: str) -> str:
    s = clean(s).translate(PERSIAN).lower()
    return ''.join(c for c in s if c.isalnum())


def latin(s: str) -> str:
    s = unicodedata.normalize('NFKD', str(s or '')).encode('ascii', 'ignore').decode('ascii').lower()
    return ''.join(c for c in s if c.isalnum())


def variants(value: str) -> list[str]:
    value = clean(value)
    if not value:
        return []
    values = [value]
    # Official names sometimes encode alternative names as: name / alternative /.
    values += [x.strip(' /-()') for x in re.split(r'[/()]', value) if x.strip(' /-()')]
    values += [re.sub(r'^روستای\s+', '', x) for x in list(values)]
    values += [re.sub(r'^شهر\s+', '', x) for x in list(values)]
    return list(dict.fromkeys(k for x in values if (k := key(x))))


def persian_name(value: str) -> bool:
    return bool(value and re.search(r'[\u0600-\u06ff]', value))


def preferred_name(names: list[str]) -> str:
    scored = []
    for n in names:
        if not persian_name(n):
            continue
        n = clean(n)
        if not n or 'شهرستان' in n or 'استان' in n or len(n) > 55:
            continue
        score = (n.count(' '), len(n), n != n.translate(DISPLAY), n.count('‌'))
        scored.append((score, n))
    return min(scored, key=lambda x: x[0])[1] if scored else ''


def coordinate(lat, lng) -> tuple[float, float] | None:
    try:
        lat, lng = float(lat), float(lng)
    except (TypeError, ValueError):
        return None
    if 24 <= lat <= 41 and 43 <= lng <= 65:
        return round(lat, 6), round(lng, 6)
    return None


def precision(value) -> int:
    text = str(value)
    return len(text.split('.')[1]) if '.' in text and 'e' not in text.lower() else 0


def distance(a, b) -> float:
    lat1, lng1 = map(math.radians, a)
    lat2, lng2 = map(math.radians, b)
    h = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lng2-lng1)/2)**2
    return 12742.0176 * math.asin(min(1, math.sqrt(h)))


def source_json(path: Path):
    if path.suffix == '.gz':
        with gzip.open(path, 'rt', encoding='utf-8-sig') as f:
            return json.load(f)
    with path.open(encoding='utf-8-sig') as f:
        return json.load(f)


def read_ft(directory: Path):
    index = source_json(directory / 'index.json')
    rows = {}
    for path in directory.glob('*.json'):
        if path.name == 'index.json' or '.head.' in path.name:
            continue
        for row in source_json(path):
            if not isinstance(row, list) or len(row) < 9:
                continue
            if row[0] not in rows:
                rows[row[0]] = row
    if index.get('regions') != [x[0] for x in REGIONS]:
        raise ValueError('FT region order changed; update REGIONS before rebuilding')
    return index, rows


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--admin', type=Path, required=True)
    ap.add_argument('--ft-dir', type=Path, required=True)
    ap.add_argument('--cities', type=Path, required=True)
    ap.add_argument('--localities', type=Path, required=True)
    ap.add_argument('--deep', type=Path, required=True)
    ap.add_argument('--out', type=Path, default=OUT)
    args = ap.parse_args()

    admin = source_json(args.admin)
    ft_index, ft = read_ft(args.ft_dir)
    modern = source_json(args.cities)
    local = source_json(args.localities)
    deep = source_json(args.deep)

    region_by_name = {key(x[1]): i for i, x in enumerate(REGIONS)}
    state_index = {}
    for state in admin['States']:
        name = key(state['Title'])
        # 1396 source has a spelling difference for Razavi and variants without spaces.
        aliases = {'خراسانرضوئ': 'خراسانرضوی', 'چهارمحالوبختیاری': 'چهارمحالوبختیاری'}
        name = aliases.get(name, name)
        if name not in region_by_name:
            raise ValueError(f'Unknown official province: {state["Title"]!r} ({name})')
        state_index[state['Id']] = region_by_name[name]
    counties = {x['Id']: (state_index[x['StateId']], clean(x['Title'])) for x in admin['Provinces']}
    districts = {x['Id']: (counties[x['ProvinceId']][0], counties[x['ProvinceId']][1], clean(x['Title'])) for x in admin['Districts']}

    # Map GeoNames admin1 FIPS to the stable FT index; helps rows missing a region in FT.
    fips = defaultdict(Counter)
    for row in local['rows']:
        if row[0] in ft and ft[row[0]][2] >= 0 and row[7]:
            fips[row[7]][ft[row[0]][2]] += 1
    fips_map = {code: values.most_common(1)[0][0] for code, values in fips.items()}
    local_by_id = {row[0]: row for row in local['rows']}
    # Map FT district names to official counties through GeoNames Persian aliases.
    county_aliases = defaultdict(set)
    for (province, name) in counties.values():
        county_aliases[(province, key(name))].add(name)
    deep_latin = defaultdict(list)
    for group in deep.values():
        for row in group:
            if not isinstance(row, list) or len(row) < 5:
                continue
            names = [row[1], *row[4]]
            for name in names:
                if not persian_name(name):
                    deep_latin[latin(name)].append(row)
    district_county = {}
    for i, name in enumerate(ft_index.get('districts', [])):
        candidates = deep_latin.get(latin(name), [])
        for row in candidates:
            for alias in row[4]:
                if not persian_name(alias):
                    continue
                n = key(re.sub(r'^شهرستان\s*', '', clean(alias)))
                for province in range(len(REGIONS)):
                    if (province, n) in county_aliases:
                        district_county[i] = (province, next(iter(county_aliases[(province, n)])))
                        break
                if i in district_county:
                    break
            if i in district_county:
                break

    geo_names = defaultdict(list)
    geo_global = defaultdict(list)
    for row in ft.values():
        if row[2] < 0 and row[0] in local_by_id:
            row[2] = fips_map.get(local_by_id[row[0]][7], -1)
        if row[2] < 0 or not coordinate(row[4], row[5]):
            continue
        names = [row[1], *row[8]]
        for name in names:
            if not persian_name(name):
                continue
            k = key(name)
            if not k:
                continue
            geo_names[(row[2], k)].append(row)
            geo_global[k].append(row)
    # Stable de-duplication of GeoNames aliases.
    for d in (geo_names, geo_global):
        for k, rows in d.items():
            seen = set()
            d[k] = [r for r in rows if not (r[0] in seen or seen.add(r[0]))]

    contexts = []
    context_ids = {}
    def context(value: str) -> int | None:
        value = clean(value)
        if not value:
            return None
        if value not in context_ids:
            context_ids[value] = len(contexts)
            contexts.append(value)
        return context_ids[value]

    def place(pid, name, province, kind, coords=None, ctx='', english='', aliases=(), source='official'):
        out = [pid, clean(name), province, kind]
        if coords:
            out.extend(coords)
        else:
            out.extend([None, None])
        out.append(context(ctx) if ctx else None)
        if english:
            out.append(clean(english))
        else:
            out.append('')
        if aliases:
            filtered = []
            seen = {key(name), key(english)}
            for x in aliases:
                x = clean(x)
                k = key(x)
                if x and k and k not in seen:
                    seen.add(k)
                    filtered.append(x)
            if filtered:
                out.append(filtered)
        return out

    places = []
    used_geo = set()
    official_coords = set()
    official_city_keys = set()
    modern_by_key = {}
    official_city_context = defaultdict(list)
    for city in admin['Cities']:
        pi, county = counties[city['ProvinceId']]
        for k in variants(city['Title']):
            official_city_context[(pi, k)].append(county)
    for province in modern:
        pi = region_by_name.get(key(province['province-fa']))
        if pi is None:
            raise ValueError(f'Unknown modern province: {province["province-fa"]}')
        for city in province['cities']:
            name = clean(city['city-fa'])
            if not name:
                continue
            modern_by_key[(pi, key(name))] = (province, city)

    def city_coords(city, candidates):
        coords = coordinate(city.get('lat'), city.get('lng'))
        if coords and min(precision(city.get('lat')), precision(city.get('lng'))) >= 3:
            return coords
        major = [r for r in candidates if r[6] <= 2]
        if len(major) == 1:
            point = coordinate(major[0][4], major[0][5])
            if point and (not coords or distance(coords, point) <= 10):
                return point
        if not coords and len(candidates) == 1:
            return coordinate(candidates[0][4], candidates[0][5])
        return coords

    # Province points are explicitly provincial-capital representatives.
    for pi, (_, name, capital, slug) in enumerate(REGIONS):
        match = modern_by_key.get((pi, key(capital)))
        if not match:
            raise ValueError(f'Missing capital: {name} / {capital}')
        candidates = geo_names.get((pi, key(capital)), [])
        coords = city_coords(match[1], candidates)
        if not coords:
            raise ValueError(f'Missing capital coordinates: {name} / {capital}')
        places.append(place('p' + str(pi), name, pi, 0, coords, 'مرکز استان: ' + capital, slug, [capital], 'province'))

    # Cities: modern list is preferred for spelling and coordinates; official list fills gaps.
    for (pi, name_key), (province, city) in modern_by_key.items():
        name = clean(city['city-fa'])
        if not name:
            continue
        candidates = geo_names.get((pi, name_key), [])
        candidates.sort(key=lambda r: (r[6], -len(r[8])))
        counties_for_city = set(official_city_context.get((pi, name_key), []))
        if len(candidates) > 1 and len(counties_for_city) == 1:
            county = next(iter(counties_for_city))
            contextual = [r for r in candidates if r[3] in district_county and district_county[r[3]] == (pi, county)]
            if contextual:
                candidates = contextual
        coords = city_coords(city, candidates)
        english = clean(city.get('city-en', '')).replace('-', ' ')
        aliases = [city.get('city-en', ''), city.get('city-fa', ''), *city.get('aliases', [])]
        if candidates and (len(candidates) == 1 or coords):
            row = candidates[0]
            used_geo.add(row[0])
            aliases.extend(row[7][:4])
            if not english:
                english = row[1]
        places.append(place('c' + str(city['city-id']), name, pi, 1, coords, '', english, aliases, 'city'))
        official_city_keys.add((pi, name_key))

    for city in admin['Cities']:
        pi, county = counties[city['ProvinceId']]
        name = clean(city['Title'])
        if '?' in name or '؟' in name or not name:
            continue
        keys = variants(name)
        if not keys or any((pi, k) in official_city_keys for k in keys):
            continue
        candidates = []
        for k in keys:
            candidates.extend(geo_names.get((pi, k), []))
        candidates = list({r[0]: r for r in candidates}.values())
        candidates.sort(key=lambda r: (r[6], -len(r[8])))
        same_county = [r for r in candidates if r[3] in district_county and district_county[r[3]] == (pi, county)]
        if same_county:
            candidates = same_county
        if len(candidates) != 1:
            candidates = []
        coords = coordinate(candidates[0][4], candidates[0][5]) if candidates else None
        english = candidates[0][1] if candidates else ''
        if candidates:
            used_geo.add(candidates[0][0])
        places.append(place('o' + city['Id'].replace('-', '')[:16], name, pi, 1, coords, county, english, [name], 'official'))
        for k in keys:
            official_city_keys.add((pi, k))

    # Keep every official village entry, including repeated names in different districts.
    village_groups = defaultdict(list)
    for village in admin['Villages']:
        if not village.get('DistrictId') or village['DistrictId'] not in districts:
            continue
        pi, county, district = districts[village['DistrictId']]
        name = clean(village['Title'])
        if not name:
            continue
        keys = variants(name)
        if not keys:
            continue
        village_groups[(pi, keys[0])].append((village, county, district, keys))

    for (pi, primary), group in village_groups.items():
        group.sort(key=lambda x: x[0]['Id'])
        for idx, (village, county, district, keys) in enumerate(group):
            name = clean(village['Title'])
            candidates = []
            for k in keys:
                candidates.extend(geo_names.get((pi, k), []))
            candidates = list({r[0]: r for r in candidates if r[0] not in used_geo}.values())
            # Prefer non-city GeoNames places for official villages.
            village_candidates = [r for r in candidates if r[6] >= 4]
            if village_candidates:
                candidates = village_candidates
            same_county = [r for r in candidates if r[3] in district_county and district_county[r[3]] == (pi, county)]
            if same_county:
                candidates = same_county
            # Do not assign one point to several distinct official villages.
            group_county = [x for x in group if x[1] == county]
            group_district = [x for x in group_county if x[2] == district]
            unique = len(candidates) == 1 and len(group) == 1
            unique_county = len(candidates) == 1 and len(group_county) == 1 and len(same_county) == 1
            if not (unique or unique_county):
                candidates = []
            coords = coordinate(candidates[0][4], candidates[0][5]) if candidates else None
            english = candidates[0][1] if candidates else ''
            if candidates:
                used_geo.add(candidates[0][0])
                for k in keys:
                    official_coords.add((pi, k))
            ctx = county + (' / ' + district if district and district != county else '')
            if len(group_district) > 1:
                ctx += ' / ثبت ' + str(idx + 1)
            aliases = []
            if '/' in name or '(' in name:
                aliases.append(name)
                aliases.extend(x.strip(' /-()') for x in re.split(r'[/()]', name) if x.strip(' /-()'))
            if candidates:
                aliases.extend(candidates[0][7][:1])
            display = re.split(r'[/()]', name)[0].strip() if '/' in name or '(' in name else name
            places.append(place('v' + village['Id'].replace('-', '')[:16], display or name, pi, 2, coords, ctx, english, aliases, 'official'))

    # Add GeoNames settlements not represented in the official list, with Persian names.
    for row in ft.values():
        if row[0] in used_geo or row[2] < 0 or not coordinate(row[4], row[5]):
            continue
        feature = local_by_id.get(row[0], [None] * 4)[3]
        if feature == 'PPLX':
            continue
        name = preferred_name(row[8])
        if not name:
            continue
        n = key(name)
        if (row[2], n) in official_coords or (row[2], n) in official_city_keys:
            continue
        county = district_county.get(row[3])
        ctx = county[1] if county and county[0] == row[2] else ''
        aliases = [x for x in row[8] if persian_name(x) and x != name][:3]
        aliases.extend(row[7][:3])
        places.append(place('g' + str(row[0]), name, row[2], 2, coordinate(row[4], row[5]), ctx, row[1], aliases, 'geonames'))

    # Stable output; cities and provinces before villages for quick search fallback.
    places.sort(key=lambda r: (r[3], r[2], key(r[1]), r[0]))
    if len({r[0] for r in places}) != len(places):
        raise ValueError('Duplicate place IDs')
    counts = Counter(r[3] for r in places)
    coordinates = sum(r[4] is not None and r[5] is not None for r in places)
    official_villages = sum(1 for r in places if r[3] == 2 and r[0].startswith('v'))
    geo_villages = sum(1 for r in places if r[3] == 2 and r[0].startswith('g'))
    popular = []
    for pi, (_, _, capital, _) in enumerate(REGIONS):
        if capital in ('تهران', 'مشهد', 'اصفهان', 'شیراز', 'تبریز', 'کرج', 'قم', 'اهواز', 'کرمانشاه', 'رشت'):
            popular.append(next(r[0] for r in places if r[2] == pi and r[3] == 1 and key(r[1]) == key(capital)))
    quick = []
    for pid in popular:
        row = next(r for r in places if r[0] == pid)
        quick.append({'id': row[0], 'name': row[1], 'province': row[2], 'lat': row[4], 'lng': row[5]})
    provinces = []
    for pi, (_, name, capital, slug) in enumerate(REGIONS):
        row = next(r for r in places if r[0] == 'p' + str(pi))
        provinces.append({'id': row[0], 'name': name, 'capital': capital, 'slug': slug, 'lat': row[4], 'lng': row[5], 'cities': sum(r[2] == pi and r[3] == 1 for r in places), 'villages': sum(r[2] == pi and r[3] == 2 for r in places)})
    meta = {'v': 1, 'provinces': provinces, 'popular': popular, 'quick': quick, 'counts': {'provinces': counts[0], 'cities': counts[1], 'villages': counts[2], 'officialVillages': official_villages, 'geonamesVillages': geo_villages, 'coordinates': coordinates, 'total': len(places)}, 'sources': {'official': '1396 Iranian Statistical Center administrative list via abooraja/IranLocations', 'geonames': 'GeoNames 2026-12-02 via Saad388262/ft-places-data (CC BY 4.0)', 'cities': 'MJavadSF/Iran-Cities 2.0.1 (MIT; coordinates CC BY 4.0)'}}
    args.out.mkdir(parents=True, exist_ok=True)
    def packed(value):
        return gzip.compress(json.dumps(value, ensure_ascii=False, separators=(',', ':')).encode('utf-8'), compresslevel=9, mtime=0)

    # The global index is lightweight; province files contain coordinates and aliases.
    search = []
    for row in places:
        aliases = row[8] if len(row) > 8 else []
        if row[3] == 2:
            aliases = [a for a in aliases if persian_name(a)][:2]
        search.append([row[0], row[1], row[2], row[3], row[7] if len(row) > 7 else '', row[6], int(row[4] is not None and row[5] is not None), aliases])
    (args.out / 'search.json.gz').write_bytes(packed({'v': 1, 'contexts': contexts, 'rows': search}))
    for pi in range(len(REGIONS)):
        subset = [r for r in places if r[2] == pi]
        local_contexts = []
        local_ids = {}
        for row in subset:
            if row[6] is not None and row[6] not in local_ids:
                local_ids[row[6]] = len(local_contexts)
                local_contexts.append(contexts[row[6]])
        remapped = []
        for row in subset:
            copy = row.copy()
            copy[6] = local_ids.get(row[6])
            remapped.append(copy)
        (args.out / f'p{pi:02}.json.gz').write_bytes(packed({'v': 1, 'contexts': local_contexts, 'rows': remapped}))
    (args.out / 'index.json').write_text(json.dumps(meta, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(json.dumps(meta['counts'], ensure_ascii=False))
    print(f'search={(args.out / "search.json.gz").stat().st_size:,} province-files={sum((args.out / f"p{pi:02}.json.gz").stat().st_size for pi in range(len(REGIONS))):,} contexts={len(contexts):,}')


if __name__ == '__main__':
    main()
