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


def page(title, body, script=''):
    return f'''<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>{escape(title)} | FEST8</title>
<style>{STYLE}</style>
</head>
<body>
<header><div class="header-inner"><p class="brand" dir="ltr">FEST8</p>
<h1>{escape(title)}</h1><p>جشنواره علمی‌ـ‌پژوهشی دانش‌آموزی · سال تحصیلی ۱۴۰۵–۱۴۰۶</p></div></header>
<main>{body}</main>
<footer>ابزار کمکی جشنواره · نسخه ۰٫۲</footer>
<script>{script}</script>
</body>
</html>
'''


def templates(track):
    title = track['title']
    focus = track['focus']
    documents = '\n'.join('- ' + item['title'] for item in track['documents'] if item['required'])
    return {
        'پیشنهاده': f'''پیشنهاده | {title}

عنوان و مخاطب
[تکمیل توسط دانش‌آموز: عنوان اثر و نیاز مخاطب]

مسئله و پیشینه
[تکمیل توسط دانش‌آموز: مسئله، منابع علمی و تفاوت اثر با نمونه‌های موجود]

روش و زمان‌بندی
{focus}
[تکمیل توسط دانش‌آموز: روش کار، ابزارها، مسئولیت‌ها و زمان هر گام]

ارزیابی و ایمنی
[تکمیل توسط دانش‌آموز: معیار موفقیت، روش آزمون و ملاحظات ایمنی و حریم خصوصی]
''',
        'گزارش علمی و دفتر ثبت فعالیت': f'''گزارش علمی | {title}

مسئله، مبانی و هدف
[تکمیل توسط دانش‌آموز: نیازسنجی، مبانی علمی و منابع]

روش ساخت یا اجرا
{focus}
[تکمیل توسط دانش‌آموز: ابزار، مراحل، تغییرات و سهم هر عضو]

دفتر ثبت فعالیت
[تکمیل توسط دانش‌آموز: تاریخ، فعالیت، مشاهده، نتیجه و اقدام بعدی]

یافته‌ها و محدودیت‌ها
[تکمیل توسط دانش‌آموز: داده‌ها و نتایج واقعی، خطاها، محدودیت‌ها و پیشنهاد بهبود]

اقلام پرونده
{documents}
''',
        'ساختار پوستر علمی': f'''پوستر علمی | {title}

[تکمیل توسط دانش‌آموز: عنوان، اعضا و وابستگی آموزشی]
[تکمیل توسط دانش‌آموز: مسئله، اهمیت و هدف]
[تکمیل توسط دانش‌آموز: مراحل انجام کار در یک نمودار یا تصویر]
[تکمیل توسط دانش‌آموز: یافته‌های واقعی همراه با جدول یا تصویر و منبع]
[تکمیل توسط دانش‌آموز: نتیجه و محدودیت]
''',
        'ساختار ارائه و دفاع': f'''ارائه و دفاع | {title}

۱. عنوان، نیاز و هدف
[تکمیل توسط دانش‌آموز: توضیح نیاز مخاطب و ارزش اثر]
۲. روش و اجرای اثر
{focus}
[تکمیل توسط دانش‌آموز: اجرای نمونه، شواهد یا مستند مجاز رویداد]
۳. نتیجه و مسئولیت اعضا
[تکمیل توسط دانش‌آموز: نتایج ثبت‌شده، سهم هر عضو و محدودیت]
۴. پرسش و پاسخ
[تکمیل توسط دانش‌آموز: پرسش‌های احتمالی درباره انتخاب روش، خطا و کاربرد]
''',
    }


def application(tracks, online=False):
    embedded = [{**track, 'templates': templates(track)} for track in tracks]
    links = '''
<nav><a class="action" id="ziplink" download>دانلود قالب ZIP</a>
<a href="offline.html" download="FEST8-offline.html">دریافت نسخه آفلاین</a>
<a href="schema-editor.html">ویرایشگر اسکیما</a></nav>''' if online else ''
    body = f'''
<section aria-labelledby="choose"><h2 id="choose">انتخاب گرایش</h2>
<label for="track">گرایش مسابقه</label><select id="track"></select>
<p id="focus"></p>{links}
<div class="inputs"><label>مقطع تحصیلی <select id="level"></select></label>
<label>تعداد اعضا <select id="team"></select></label></div>
<div id="conditions" class="inputs"></div>
</section>
<section aria-labelledby="checklist"><h2 id="checklist">چک‌لیست پیشرفت</h2>
<p id="progress-text"></p><progress id="progress" aria-label="پیشرفت پروژه"></progress>
<div id="steps"></div>
</section>
<section aria-labelledby="review"><h2 id="review">خودارزیابی پرونده</h2>
<p>پوشه اثر یا ZIP را انتخاب کنید. فایل‌ها در مرورگر شما بررسی می‌شوند. قالب FEST8 پوشه‌بندی پیشنهادی دارد.</p>
<div class="inputs"><label>پوشه اثر <input id="folder" type="file" webkitdirectory multiple></label>
<label>فایل ZIP <input id="archive" type="file" accept=".zip,application/zip"></label></div>
<button id="run">بررسی پرونده</button> <button id="report" disabled>دریافت گزارش</button>
<div id="result" role="status"></div>
</section>
<section><h2>معیارهای داوری</h2><p id="rubric-source"></p>
<table><thead><tr><th scope="col">گروه معیار</th><th scope="col">سقف امتیاز</th></tr></thead><tbody id="rubric"></tbody></table>
</section>
<section><h2>الگوهای مستندسازی</h2><div id="templates"></div></section>
<section><h2>مدارک گرایش و ارجاع شیوه‌نامه</h2><ul id="details"></ul>
<p>نمون‌برگ ۱ را از صفحه ۶ PDF اختصاصی تهیه کنید. شیوه‌نامه عمومی نام پوشه را کد تیم و شیوه‌نامه اختصاصی نام ZIP را کد ملی سرگروه ذکر می‌کند. دستور ارسال را از پژوهش‌سرای منطقه بگیرید.</p>
<p>بررسی ZIP به نام، ساختار و حجم اعلام‌شده فایل‌ها محدود است. بررسی محتوای اثر و امتیاز نهایی با داور است.</p>
</section>'''
    scripts = '\n'.join((SRC / name).read_text() for name in ('core.js', 'zip.js', 'ui.js'))
    return page('کدنویسی و هوش مصنوعی', body, 'const DATA = ' + javascript(embedded) + ';\n' + scripts)


def write_archive(track):
    track_id = track['id']
    with zipfile.ZipFile(DOCS / 'downloads' / f'{track_id}.zip', "w") as bundle:
        def add(name, contents):
            info = zipfile.ZipInfo(name)
            info.compress_type = zipfile.ZIP_STORED
            if name.endswith('/'):
                info.external_attr = (0o40755 << 16) | 0x10
            bundle.writestr(info, contents)

        add('خودارزیابی مستندات.html', application([track]))
        add('schema.json', json.dumps(track, ensure_ascii=False, indent=2))
        guide = 'فایل HTML خودارزیابی را باز کنید و مدارک را در «پوشه اثر» قرار دهید.\n' + track['focus']
        add('راهنمای استفاده.txt', guide)
        for title, content in templates(track).items():
            add('الگوهای مستندسازی/' + title + '.txt', content)
        add('پوشه اثر/', '')
        for item in track['documents']:
            add('پوشه اثر/' + item['path'] + '/', '')


def main():
    (DOCS / 'downloads').mkdir(parents=True, exist_ok=True)
    online = application(TRACKS, online=True)
    for name in ('index.html', 'validator.html'):
        (DOCS / name).write_text(online)
    (DOCS / 'offline.html').write_text(application(TRACKS))
    for track in TRACKS:
        write_archive(track)

    schema = json.loads((SCHEMAS / 'fest.schema.json').read_text())
    editor = '''
<section><nav><a href="index.html">بازگشت به FEST8</a></nav>
<label>انتخاب گرایش <select id="pick"></select></label>
<label>ورود JSON از فایل <input type="file" id="import" accept=".json,application/json"></label>
<label for="json">ویرایش JSON گرایش</label>
<textarea dir="ltr" rows="26" id="json" spellcheck="false"></textarea>
<pre id="status" role="status"></pre><button id="save" disabled>دریافت JSON پیش‌نویس</button>
</section>'''
    script = 'const DATA = ' + javascript(TRACKS) + ';\nconst SCHEMA = ' + javascript(schema) + ';\n'
    (DOCS / 'schema-editor.html').write_text(page('ویرایشگر اسکیما', editor, script + (SRC / 'editor.js').read_text()))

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
