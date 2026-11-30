function normalizePaths(files, schema) {
  const roots = new Set(schema.documents.map(item => item.path));
  const normalized = files.map(file => ({ ...file, path: file.path.normalize('NFC') }));
  const known = path => roots.has(path.split('/')[0]);
  const parts = normalized.filter(file => file.path.includes('/')).map(file => file.path.split('/'));
  const wrapper = parts[0]?.[0];
  const canUnwrap = wrapper && parts.every(path => path[0] === wrapper) &&
    !normalized.some(file => known(file.path)) &&
    parts.some(path => known(path.slice(1).join('/')) ||
      (path[1] === 'پوشه اثر' && known(path.slice(2).join('/'))));

  return normalized.map(file => {
    let path = file.path;
    if (canUnwrap && path.startsWith(wrapper + '/')) path = path.slice(wrapper.length + 1);
    if (path.startsWith('پوشه اثر/')) path = path.slice('پوشه اثر/'.length);
    return { ...file, path };
  });
}

function validate(schema, files, context) {
  const rows = [];
  const row = (title, status, message) => rows.push({ title, status, message });
  const validTeam = schema.team.includes(context.team);
  row('تعداد اعضا', validTeam ? 'green' : 'red', 'تعداد مجاز ' + schema.team.join('، '));
  if (context.level) {
    row('مقطع تحصیلی', schema.levels.includes(context.level) ? 'green' : 'red',
      'مقاطع مجاز ' + schema.levels.join('، '));
  }
  for (const document of schema.documents) {
    if (document.condition && context[document.condition] !== true) {
      const answered = context[document.condition] === false;
      row(document.title, answered ? 'gray' : 'yellow',
        answered ? 'شرط شامل این اثر نمی‌شود' : 'پاسخ شرط را مشخص کنید');
      continue;
    }
    const matches = files.filter(file => file.path.startsWith(document.path + '/'));
    const minimum = document.perMember && validTeam ? context.team :
      (document.minFiles ?? (document.required ? 1 : 0));
    const errors = new Set();
    if (matches.length < minimum) errors.add('فایل لازم را در پوشه قرار دهید: ' + document.path);
    if (document.maxFiles != null && matches.length > document.maxFiles) errors.add('تعداد فایل بیش از حد مجاز است');
    if (document.maxTotalBytes != null && matches.reduce((n, file) => n + file.size, 0) > document.maxTotalBytes) {
      errors.add('حجم مجموع فایل‌ها بیش از حد مجاز است');
    }
    for (const file of matches) {
      const name = file.path.split('/').at(-1);
      const extension = name.includes('.') ? name.split('.').at(-1).toLowerCase() : '';
      if (!file.size) errors.add('فایل صفر بایتی');
      if (document.extensions && !document.extensions.includes(extension)) errors.add('پسوند نامعتبر');
      if (file.size < document.minBytes || file.size > document.maxBytes) errors.add('حجم نامعتبر');
      if (document.namePattern && !new RegExp(document.namePattern).test(name)) errors.add('نام نامعتبر');
      if (document.formHash && file.hash === document.formHash) errors.add('فرم خام بدون تغییر');
      if (document.video && file.media) {
        const { duration, width, height } = file.media;
        const rule = document.video;
        if (duration < rule.minSeconds || duration > rule.maxSeconds ||
            (rule.width && width !== rule.width) || (rule.height && height !== rule.height)) {
          errors.add('مدت یا ابعاد فیلم نامعتبر');
        }
      }
    }
    if (errors.size) row(document.title, 'red', [...errors].join('، '));
    else if (!matches.length) row(document.title, 'gray', 'اختیاری');
    else if (document.video) row(document.title, 'yellow',
      matches.every(file => file.media)
        ? 'مدت و ابعاد کنترل شد. کدک، نرخ فریم و محتوای فیلم را بازبینی کنید.'
        : 'پسوند و حجم کنترل شد. مدت، ابعاد، کدک، نرخ فریم و محتوای فیلم را بازبینی کنید.');
    else if (document.humanReview || document.image || document.formHash && matches.some(file => !file.hash)) {
      row(document.title, 'yellow', 'فایل موجود است. محتوا را بازبینی کنید.');
    } else row(document.title, 'green', 'کنترل اولیه انجام شد');
  }

  const outside = files.filter(file => !schema.documents.some(document => file.path.startsWith(document.path + '/')));
  if (outside.length) row('مسیر خارج از قالب', 'yellow', outside.length + ' فایل بیرون از پوشه‌های پیشنهادی است');
  const hashes = new Set();
  let duplicates = 0;
  for (const file of files) {
    if (!file.hash) continue;
    if (hashes.has(file.hash)) duplicates++;
    hashes.add(file.hash);
  }
  if (duplicates) row('تکرار', 'yellow', duplicates + ' فایل با محتوای تکراری شناسایی شد');
  return rows;
}

if (typeof module !== 'undefined') module.exports = { normalizePaths, validate };
