from html.parser import HTMLParser
from pathlib import Path
from zipfile import ZipFile
import hashlib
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
        assert json.loads(bundle.read('schema.json')) == schema
        assert all('پوشه اثر/' + item['path'] + '/' in bundle.namelist() for item in schema['documents'])
        assert len([item for item in bundle.namelist() if item.startswith('الگوهای مستندسازی/')]) == 4
        check = bundle.read('خودارزیابی مستندات.html').decode()
        assert schema['id'] in check and 'connect-src \'none\'' in check

for name in ['index.html', 'validator.html', 'offline.html', 'schema-editor.html']:
    assert all((docs / href).is_file() for href in Links(docs / name).links)

files = [path for path in docs.rglob('*') if path.is_file()]
snapshot = {path: hashlib.sha256(path.read_bytes()).digest() for path in files}
subprocess.run([sys.executable, str(root / 'tools/build_site.py')], check=True)
assert all(hashlib.sha256(path.read_bytes()).digest() == digest for path, digest in snapshot.items())
print('9 ZIP packages, 4 pages, and repeatable builds verified')
