# Regenerate src/data/worldAirports.json from OurAirports (public domain):
#   curl -L -o airports.csv https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv
#   python3 scripts/build-airports.py airports.csv
import csv, json, re, sys
rows = {}
for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')):
    code, cc = r['iata_code'].strip().upper(), r['iso_country']
    if not re.fullmatch('[A-Z]{3}', code) or r['scheduled_service'] != 'yes' or r['type'] == 'closed' or not cc:
        continue
    city = re.split(r'\s*[\(,/]', r['municipality'])[0].strip() or r['name']
    rows[code] = [code, city, cc, r['name'], 1 if r['type'] == 'large_airport' else 0]
out = sorted(rows.values(), key=lambda x: (x[2], x[1], x[0]))
json.dump(out, open('src/data/worldAirports.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'airports,', len({x[2] for x in out}), 'countries')
