from pathlib import Path
import json
import re
import unicodedata

from jsonschema import Draft202012Validator

root = Path(__file__).resolve().parents[1] / 'schemas'
master = json.loads((root / 'fest.schema.json').read_text())
Draft202012Validator.check_schema(master)
validator = Draft202012Validator(master)

paths = sorted(root.glob('*/*.json'))
assert len(list(root.glob('coding/*.json'))) == 9, 'FEST8 coding requires nine tracks'
for path in paths:
    schema = json.loads(path.read_text())
    validator.validate(schema)
    assert schema['id'] == path.stem and schema['discipline'] == path.parent.name, path
    documents = schema['documents']
    assert len({item['id'] for item in documents}) == len(documents), path
    assert len({unicodedata.normalize('NFC', item['path']) for item in documents}) == len(documents), path
    assert sum(item['points'] for item in schema['rubric']['criteria']) == 100, path
    for item in documents:
        for low, high in [('minFiles', 'maxFiles'), ('minBytes', 'maxBytes')]:
            assert item.get(low, 0) <= item.get(high, float('inf')), item['id']
        if 'video' in item:
            assert item['video'].get('minSeconds', 0) <= item['video'].get('maxSeconds', float('inf'))
        if 'namePattern' in item:
            re.compile(item['namePattern'])
    print('PASS', path.name)
