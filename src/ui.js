const $ = id => document.getElementById(id);
function element(tag, label, parent) {
  const node = document.createElement(tag);
  node.textContent = label;
  parent.append(node);
  return node;
}

const conditionLabels = {
  ai: 'در ساخت اثر از هوش مصنوعی استفاده کرده‌اید؟',
  special: 'داور مستندات تکمیلی درخواست کرده است؟',
  library: 'از کتابخانه خاص استفاده کرده‌اید؟',
  professional: 'اثر در دسته پروژه‌های حرفه‌ای است؟',
};
const numbers = new Intl.NumberFormat('fa-IR');
const select = $('track');
let report;
let storageAvailable = true;

function stored(id) {
  try {
    return JSON.parse(localStorage.getItem('fest8.progress.' + id) || '{}') || {};
  } catch {
    return {};
  }
}

function persist(id, state) {
  try {
    localStorage.setItem('fest8.progress.' + id, JSON.stringify(state));
  } catch {
    storageAvailable = false;
  }
}

function current() {
  return DATA.find(track => track.id === select.value);
}

function filterContext() {
  const context = { team: Number($('team').value), level: $('level').value };
  for (const field of $('conditions').querySelectorAll('select')) {
    context[field.dataset.condition] = field.value === '' ? null : field.value === 'yes';
  }
  return context;
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function invalidate() {
  report = null;
  $('report').disabled = true;
  $('result').replaceChildren();
}

function renderProgress(track, state) {
  $('steps').replaceChildren();
  const checklist = [
    ['plan', 'مسئله و مسئولیت اعضا را مشخص کردم'],
    ['build', 'فعالیت یا پروژه را انجام دادم و شواهد را ثبت کردم'],
    ...track.documents
      .filter(item => !item.condition || filterContext()[item.condition] === true)
      .map(item => ['doc-' + item.id, item.title + (item.required ? '' : ' (برای امتیاز داوری)')]),
    ['review', 'راه‌اندازی، مستندات و ارائه را بازبینی کردم'],
  ];

  const update = () => {
    const done = checklist.filter(([key]) => state.checked[key] === true).length;
    $('progress').max = checklist.length;
    $('progress').value = done;
    $('progress-text').textContent = numbers.format(done) + ' از ' + numbers.format(checklist.length) +
      ' مورد انجام شده' + (storageAvailable ? '' : ' · ذخیره در مرورگر در دسترس نیست');
  };

  for (const [key, title] of checklist) {
    const label = element('label', '', $('steps'));
    const check = element('input', '', label);
    check.type = 'checkbox';
    check.checked = state.checked[key] === true;
    label.append(' ' + title);
    check.onchange = () => {
      state.checked[key] = check.checked;
      persist(track.id, state);
      update();
    };
  }
  update();
}

function show() {
  const track = current();
  const state = stored(track.id);
  state.checked ||= {};
  const previous = state.context || {};
  $('focus').textContent = track.focus;
  $('team').replaceChildren();
  for (const size of track.team) element('option', numbers.format(size), $('team')).value = size;
  if (track.team.includes(previous.team)) $('team').value = previous.team;

  $('level').replaceChildren();
  for (const level of track.levels) element('option', level, $('level')).value = level;
  if (track.levels.includes(previous.level)) $('level').value = previous.level;

  $('conditions').replaceChildren();
  for (const condition of new Set(track.documents.map(item => item.condition).filter(Boolean))) {
    const label = element('label', conditionLabels[condition] || condition, $('conditions'));
    const input = element('select', '', label);
    input.dataset.condition = condition;
    for (const [value, text] of [['', 'انتخاب کنید'], ['yes', 'بله'], ['no', 'خیر']]) {
      element('option', text, input).value = value;
    }
    input.value = previous[condition] === true ? 'yes' : previous[condition] === false ? 'no' : '';
  }

  $('details').replaceChildren();
  for (const item of track.documents) {
    const source = item.source;
    const row = element('li', item.title + ' · صفحه ' + numbers.format(source.pdfPage) +
      ' · بند ' + source.section + ' / ' + source.clause, $('details'));
    element('small', item.path + (item.guide ? ' | ' + item.guide : ''), row);
  }
  $('rubric').replaceChildren();
  for (const criterion of track.rubric.criteria) {
    const row = element('tr', '', $('rubric'));
    const title = element('th', criterion.title, row);
    title.scope = 'row';
    element('td', numbers.format(criterion.points), row);
  }
  $('rubric-source').textContent = 'نمون‌برگ ۲، صفحه ' + numbers.format(track.rubric.page) +
    ' PDF اختصاصی. ردیف‌های مرتبط جمع شده‌اند. مجموع ۱۰۰ امتیاز.';
  $('templates').replaceChildren();
  for (const [title, content] of Object.entries(track.templates)) {
    const card = element('details', '', $('templates'));
    element('summary', title, card);
    element('pre', content, card);
    const save = element('button', 'دریافت الگو', card);
    save.onclick = () => download(title + '.txt', content, 'text/plain;charset=utf-8');
  }
  if ($('ziplink')) $('ziplink').href = 'downloads/' + track.id + '.zip';

  function updateContext() {
    state.context = filterContext();
    persist(track.id, state);
    renderProgress(track, state);
    invalidate();
  }

  $('team').onchange = $('level').onchange = $('conditions').onchange = updateContext;
  $('folder').value = $('archive').value = '';
  renderProgress(track, state);
  invalidate();
}

async function hash(file) {
  if (!globalThis.crypto?.subtle || file.size > 32 * 1024 * 1024) return null;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function media(file) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    function end(result) {
      clearTimeout(timer);
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    }
    const timer = setTimeout(() => end(null), 3000);
    video.preload = 'metadata';
    video.onloadedmetadata = () => end(Number.isFinite(video.duration)
      ? { duration: video.duration, width: video.videoWidth, height: video.videoHeight } : null);
    video.onerror = () => end(null);
    video.src = url;
  });
}

for (const track of DATA) element('option', track.title, select).value = track.id;
select.onchange = show;
$('folder').onchange = () => { $('archive').value = ''; invalidate(); };
$('archive').onchange = () => { $('folder').value = ''; invalidate(); };
$('run').onclick = async () => {
  const track = current();
  const context = filterContext();
  const archive = $('archive').files[0];
  invalidate();
  const controls = [select, $('run'), $('folder'), $('archive'), $('team'), $('level'),
    ...$('conditions').querySelectorAll('select')];
  controls.forEach(control => { control.disabled = true; });
  $('result').textContent = 'در حال بررسی پرونده…';

  try {
    let files = [];
    if (archive) files = await readZip(archive);
    else {
      for (const file of $('folder').files) {
        const path = file.webkitRelativePath.split('/').slice(1).join('/');
        files.push({ path, size: file.size, hash: await hash(file),
          media: /\.mp4$/i.test(path) ? await media(file) : null });
      }
      if (!files.length) throw new Error('پوشه اثر یا فایل ZIP را انتخاب کنید.');
    }
    const results = validate(track, normalizePaths(files, track), context);
    report = { version: track.version, track: track.id, input: archive ? 'zip' : 'folder', results };
    $('result').replaceChildren();
    for (const { title, status, message } of results) {
      const statusLabel = { green: 'بررسی شد', red: 'نیاز به اصلاح', yellow: 'بازبینی دستی', gray: 'اختیاری' };
      element('p', title + ' · ' + statusLabel[status] + ' · ' + message, $('result')).className = status;
    }
    $('report').disabled = false;
  } catch (error) {
    $('result').textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
};

$('report').onclick = () => {
  if (report) download('FEST8-report.json', JSON.stringify(report, null, 2), 'application/json');
};
show();
