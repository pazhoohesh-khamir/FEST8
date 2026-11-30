from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile
from base64 import b64decode
import hashlib
import re
import json
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
docs = root / 'docs'


class Links(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.links = []
        self.feed(page.read_text())

    def handle_starttag(self, tag, attrs):
        if tag == 'a' and 'href' in dict(attrs):
            self.links.append(dict(attrs)['href'])


paths = sorted((root / 'schemas/coding').glob('*.json'))
assert len(paths) == 9
assert len(list((docs / 'downloads').glob('*.zip'))) == 9
for path in paths:
    schema = json.loads(path.read_text())
    with ZipFile(docs / 'downloads' / f"{schema['id']}.zip") as bundle:
        assert bundle.testzip() is None
        folders = ['پوشه اثر/'] + ['پوشه اثر/' + item['path'] + '/' for item in schema['documents']]
        assert bundle.namelist() == ['بررسی مستندات پروژه.cmd', *folders]
        assert all(bundle.getinfo(folder).is_dir() and bundle.getinfo(folder).file_size == 0 for folder in folders)
        cmd = bundle.read('بررسی مستندات پروژه.cmd')
        assert b'\r\nexit /b %errorlevel%\r\n' in cmd
        source = b64decode(cmd.splitlines()[-1], validate=True).decode()
        html = re.search(r"Start-ProjectChecker \$env:FEST8_CHECKER_PATH '([^']+)'", source)[1]
        check = b64decode(html, validate=True).decode()
        assert schema['id'] in check and "connect-src 'none'" in check
        assert 'id="track"' not in check and 'schema-editor' not in check

assert (docs / 'logo.png').is_file()
assert not (docs / 'schema-editor.html').exists()
for name in ['index.html', 'validator.html', 'offline.html']:
    assert all((docs / href).is_file() for href in Links(docs / name).links)

files = [path for path in docs.rglob('*') if path.is_file()]
snapshot = {path: hashlib.sha256(path.read_bytes()).digest() for path in files}
subprocess.run([sys.executable, str(root / 'tools/build_site.py')], check=True)
assert all(hashlib.sha256(path.read_bytes()).digest() == digest for path, digest in snapshot.items())
print('9 ZIP packages, 3 pages, and repeatable builds verified')
