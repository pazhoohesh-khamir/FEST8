from pathlib import Path
from html import escape
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
SCHEMAS = ROOT / 'schemas'
SRC = ROOT / 'src'
TRACKS = [json.loads(path.read_text()) for path in sorted(SCHEMAS.glob('*/*.json'))]
STYLE = (SRC / 'style.css').read_text()


def javascript(value):
    return json.dumps(value, ensure_ascii=False).replace('<', '\\u003c')


ORGANIZER = 'قطب کدنویسی و هوش مصنوعی استان هرمزگان - پژوهش سرای دانش آموزی خمیر'


def page(title, body, script='', logo=False):
    image = '<img src="logo.png" width="86" height="86" alt="لوگوی پژوهش‌سرای خمیر">' if logo else ''
    return f'''<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src blob:; img-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>{escape(title)} | FEST8</title>
<style>{STYLE}</style>
</head>
<body>
<header><div class="header-inner">{image}<div><p class="organizer">{ORGANIZER}</p>
<h1>{escape(title)}</h1></div></div></header>
<main>{body}</main>
<script>{script}</script>
</body>
</html>
'''


def homepage():
    options = ''.join(
        f'<option value="{escape(track["id"])}">{escape(track["title"])}</option>'
        for track in TRACKS
    )
    body = f'''<section class="download-panel">
<label for="track">گرایش مسابقه</label>
<select id="track"><option value="">انتخاب کنید</option>{options}</select>
<button id="download" type="button" disabled>دانلود بسته خام</button>
<p>بسته را از حالت فشرده خارج کنید، فایل‌هایتان را در «پوشه اثر» بگذارید و «بررسی مستندات پروژه.html» را باز کنید.</p>
</section>'''
    script = '''const track = document.getElementById('track');
const download = document.getElementById('download');
function update() { download.disabled = !track.value; }
track.addEventListener('change', update);
download.addEventListener('click', () => {
  if (!track.value) return;
  const link = document.createElement('a');
  link.href = 'downloads/' + track.value + '.zip';
  link.download = track.value + '.zip';
  link.click();
});
update();'''
    return page('دریافت بسته خام مسابقه', body, script, logo=True)


def application(tracks):
    single = len(tracks) == 1
    selector = '<label for="track">گرایش مسابقه</label><select id="track"></select>'
    if single:
        selector = f'<p class="track-title">{escape(tracks[0]["title"])}</p>'
    compact = [
        {key: track[key] for key in ('id', 'title', 'team', 'documents')}
        for track in tracks
    ]
    body = f'''<section aria-label="بررسی فایل‌ها">
{selector}
<label id="team-label">تعداد اعضا <select id="team"></select></label>
<div id="conditions" class="inputs"></div>
<div class="check-actions">
<button id="choose-folder" type="button">انتخاب پوشه برای بررسی</button>
<input id="folder" type="file" webkitdirectory multiple hidden>
<input id="archive" type="file" accept=".zip,application/zip" hidden>
</div>
<p class="hint">«پوشه اثر» کنار همین فایل را انتخاب کنید.</p>
<details id="fallback"><summary>پوشه را پیدا نکردم</summary>
<button id="choose-archive" class="secondary" type="button">انتخاب ZIP مستندات</button>
</details>
<div id="result" role="status"></div>
</section>'''
    scripts = '\n'.join((SRC / name).read_text() for name in ('core.js', 'zip.js', 'ui.js'))
    return page('بررسی مستندات پروژه', body, 'const DATA = ' + javascript(compact) + ';\n' + scripts)


def write_archive(track):
    track_id = track['id']
    with zipfile.ZipFile(DOCS / 'downloads' / f'{track_id}.zip', "w") as bundle:
        def add(name, contents):
            info = zipfile.ZipInfo(name)
            info.compress_type = zipfile.ZIP_STORED
            if name.endswith('/'):
                info.external_attr = (0o40755 << 16) | 0x10
            bundle.writestr(info, contents)

        add('بررسی مستندات پروژه.html', application([track]))
        add('پوشه اثر/', '')
        for item in track['documents']:
            add('پوشه اثر/' + item['path'] + '/', '')


def main():
    (DOCS / 'downloads').mkdir(parents=True, exist_ok=True)
    (DOCS / 'index.html').write_text(homepage())
    for name in ('validator.html', 'offline.html'):
        (DOCS / name).write_text(application(TRACKS))
    for track in TRACKS:
        write_archive(track)

    schema = json.loads((SCHEMAS / 'fest.schema.json').read_text())
    editor = '''
<section>
<label>انتخاب گرایش <select id="pick"></select></label>
<label>ورود JSON از فایل <input type="file" id="import" accept=".json,application/json"></label>
<label for="json">ویرایش JSON گرایش</label>
<textarea dir="ltr" rows="26" id="json" spellcheck="false"></textarea>
<pre id="status" role="status"></pre><button id="save" disabled>دریافت JSON پیش‌نویس</button>
</section>'''
    script = 'const DATA = ' + javascript(TRACKS) + ';\nconst SCHEMA = ' + javascript(schema) + ';\n'
    (ROOT / 'tools' / 'schema-editor.html').write_text(page('ویرایشگر اسکیما', editor, script + (SRC / 'editor.js').read_text()))

    rows = ['# ماتریس پرونده مستندات', '', '| گرایش | سند | صفحه PDF | پیوست | بخش / بند | شرط |',
            '|---|---|---:|---:|---|---|']
    for track in TRACKS:
        for item in track['documents']:
            src = item['source']
            requirement = item.get('condition') or ('الزامی' if item['required'] else 'امتیاز داوری')
            rows.append(f"| {track['title']} | {item['title']} | {src['pdfPage']} | {src['appendix']} | {src['section']} / {src['clause']} | {requirement} |")
    (ROOT / 'reports' / 'requirements-matrix.md').write_text('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
