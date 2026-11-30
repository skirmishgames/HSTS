#!/usr/bin/env python3
"""Add a scenario sent in through the scenario designer (design.html) to the fan made scenarios.

Run: NODE_PATH=$(npm root -g) python3 tools/add_fan_scenario.py path/to/my-scenario.hts-scenario.json [--date 2026-11-30] [--replace]

What it does:
  - renders the map, with its zones and markers, to img/hon/lib/<id>/m1.webp (at most 1600 px wide);
  - keeps a clean copy of the file at data/fan/<id>.hts-scenario.json, for "Download the scenario file"
    and "Open a copy in the scenario designer";
  - adds a fan made document with a scn object to data/hon-library.js, after the other fan made documents,
    with the author and the date it was sent in (the file's "submitted" date, else --date, else today);
  - records the products it needs in data/hon-needs.js.
The id is fan-<title slug>. If that id exists the script stops, unless --replace is given.
"""
import base64, io, json, os, re, socket, subprocess, sys, threading, unicodedata
from datetime import date
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)


def slug(s):
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'scenario'


def load_js(path, var):
    s = open(path, encoding='utf-8').read()
    head = 'window.%s = ' % var
    assert s.startswith(head), path
    return json.loads(s[len(head):].strip().rstrip(';'))


def serve():
    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    with socket.socket() as so:
        so.bind(('127.0.0.1', 0))
        port = so.getsockname()[1]
    srv = ThreadingHTTPServer(('127.0.0.1', port), partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, 'http://127.0.0.1:%d/' % port


def main():
    argv = sys.argv[1:]
    when = None
    if '--date' in argv:
        i = argv.index('--date'); when = argv[i + 1]; del argv[i:i + 2]
    args = [a for a in argv if not a.startswith('--')]
    if len(args) != 1:
        sys.exit(__doc__)
    src = args[0]
    data = json.load(open(src, encoding='utf-8'))
    if data.get('format') != 'hts-scenario':
        sys.exit('not a scenario designer file: ' + src)
    submitted = data.get('submitted') or when or date.today().isoformat()
    if not re.match(r'^\d{4}-\d{2}-\d{2}$', submitted):
        sys.exit('bad date: ' + submitted)

    srv, base = serve()
    try:
        r = subprocess.run(['node', 'tools/fan_render.js', base, os.path.abspath(src)], capture_output=True, text=True, timeout=180)
    finally:
        srv.shutdown()
    if r.returncode:
        sys.exit('render failed:\n' + r.stderr)
    out = json.loads(r.stdout)
    doc, clean = out['doc'], out['clean']
    if not doc['title'] or doc['title'] == 'Untitled scenario':
        sys.exit('the scenario has no title')
    if not doc['scn'].get('by'):
        sys.exit('the scenario has no author')

    lib = load_js('data/hon-library.js', 'HTS_LIB')
    did = 'fan-' + slug(doc['title'])
    have = [i for i, d in enumerate(lib['docs']) if d['id'] == did]
    if have and '--replace' not in sys.argv:
        sys.exit('%s is already in the library. Use --replace to update it.' % did)

    # map picture
    folder = 'img/hon/lib/%s' % did
    os.makedirs(folder, exist_ok=True)
    scn = doc['scn']
    if out.get('png'):
        from PIL import Image
        im = Image.open(io.BytesIO(base64.b64decode(out['png'].split(',', 1)[1]))).convert('RGB')
        if im.width > 1600:
            im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
        im.save(folder + '/m1.webp', 'WEBP', quality=82, method=6)
        cap = doc.get('mapCap') or 'The battlefield.'
        scn['maps'] = [{'img': 'm1.webp', 'w': im.width, 'h': im.height, 'cap': cap, 'p': 0}]
    else:
        scn['maps'] = []

    # clean copy of the file
    clean['submitted'] = submitted
    os.makedirs('data/fan', exist_ok=True)
    fpath = 'data/fan/%s.hts-scenario.json' % did
    with open(fpath, 'w', encoding='utf-8') as f:
        json.dump(clean, f, ensure_ascii=False, indent=1)

    scn['submitted'] = submitted
    scn['file'] = fpath
    for k in [k for k, v in scn.items() if v in ('', [], None)]:
        del scn[k]
    entry = {'id': did, 'title': doc['title'], 'group': 'fanmade', 'ed': 'Community', 'kind': doc['kind'],
             'summary': doc['summary'] or doc['title'], 'credit': 'Fan made, by ' + scn['by'], 'n': 0, 'w': 0, 'sizes': [],
             'pdf': None, 'text': [], 'scn': scn}
    if have:
        lib['docs'][have[0]] = entry
    else:
        last = max(i for i, d in enumerate(lib['docs']) if d['group'] == 'fanmade')
        lib['docs'].insert(last + 1, entry)
    with open('data/hon-library.js', 'w', encoding='utf-8') as f:
        f.write('window.HTS_LIB = ' + json.dumps(lib, ensure_ascii=False, separators=(',', ':')) + ';\n')

    needs = load_js('data/hon-needs.js', 'HTS_NEEDS')
    if out['products']:
        needs['lib:' + did] = out['products']
    else:
        needs.pop('lib:' + did, None)
    with open('data/hon-needs.js', 'w', encoding='utf-8') as f:
        f.write('window.HTS_NEEDS = ' + json.dumps(needs, ensure_ascii=False, indent=1) + ';\n')

    print('%s %s: "%s" by %s, sent in %s, %d forces, map %s, needs %s' % (
        'updated' if have else 'added', did, doc['title'], scn['by'], submitted, len(scn.get('forces', [])),
        '%dx%d' % (scn['maps'][0]['w'], scn['maps'][0]['h']) if scn['maps'] else 'none', ', '.join(out['products']) or 'nothing listed'))


if __name__ == '__main__':
    main()
