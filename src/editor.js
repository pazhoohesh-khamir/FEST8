const $ = id => document.getElementById(id);
const input = $('json');
const status = $('status');

function check(value, schema, path, errors) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const type = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (schema.type && !types.includes(type) && !(types.includes('integer') && Number.isInteger(value))) {
    errors.push(path + ' · نوع داده نامعتبر است');
    return;
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(path + ' · مقدار خارج از گزینه‌هاست');
  if (type === 'string' && (value.length < schema.minLength || schema.pattern && !new RegExp(schema.pattern).test(value))) {
    errors.push(path + ' · متن یا مسیر نامعتبر است');
  }
  if (type === 'number' && (value < schema.minimum || value > schema.maximum)) {
    errors.push(path + ' · مقدار خارج از بازه است');
  }
  if (type === 'array') {
    if (value.length < schema.minItems || schema.uniqueItems && new Set(value).size !== value.length) {
      errors.push(path + ' · تعداد یا یکتایی موارد نامعتبر است');
    }
    value.forEach((item, index) => check(item, schema.items, path + '[' + index + ']', errors));
  }
  if (type === 'object') {
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(path + '.' + key + ' · فیلد ضروری است');
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(schema.properties, key)) check(item, schema.properties[key], path + '.' + key, errors);
      else if (schema.additionalProperties === false) errors.push(path + '.' + key + ' · فیلد ناشناخته است');
    }
  }
}

function validated() {
  try {
    const value = JSON.parse(input.value);
    const errors = [];
    check(value, SCHEMA, '$', errors);
    if (!errors.length) {
      if (new Set(value.documents.map(item => item.id)).size !== value.documents.length ||
          new Set(value.documents.map(item => item.path.normalize('NFC'))).size !== value.documents.length) {
        errors.push('شناسه یا مسیر مستند تکراری است.');
      }
      if (value.rubric.criteria.reduce((total, item) => total + item.points, 0) !== 100) {
        errors.push('مجموع امتیازهای داوری باید ۱۰۰ باشد.');
      }
      for (const document of value.documents) {
        if (document.minFiles > document.maxFiles || document.minBytes > document.maxBytes ||
            document.video?.minSeconds > document.video?.maxSeconds) {
          errors.push(document.id + ' · حداقل از حداکثر بیشتر است');
        }
        if (document.namePattern) {
          try { new RegExp(document.namePattern); }
          catch { errors.push(document.id + ' · الگوی نام معتبر نیست'); }
        }
      }
    }
    status.textContent = errors.length ? errors.join('\n') : 'ساختار و مجموع امتیاز معتبر است.';
    $('save').disabled = errors.length > 0;
    return errors.length ? null : value;
  } catch (error) {
    status.textContent = 'JSON قابل خواندن نیست.';
    $('save').disabled = true;
    return null;
  }
}

for (const item of DATA) {
  const option = document.createElement('option');
  option.textContent = item.title;
  option.value = item.id;
  $('pick').append(option);
}
function display(value) {
  input.value = JSON.stringify(value, null, 2);
  validated();
}

$('pick').onchange = () => display(DATA.find(item => item.id === $('pick').value));
$('import').onchange = async () => {
  const file = $('import').files[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    status.textContent = 'حجم فایل بیش از یک مگابایت است.';
    return;
  }
  input.value = await file.text();
  validated();
};
input.oninput = validated;
$('save').onclick = () => {
  const value = validated();
  if (!value) return;
  value.status = 'draft';
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.download = 'schema.json';
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('pick').onchange();
