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
const folder = $('folder');
const archive = $('archive');
const result = $('result');
const chooseFolder = $('choose-folder');
const chooseArchive = $('choose-archive');
const fallback = $('fallback');
const projectFolder = 'پوشه اثر';
const checkerNames = new Set(['بررسی مستندات پروژه.cmd', 'بررسی مستندات پروژه.html', 'بررسی پرونده.html']);
let files;

function current() {
  return select ? DATA.find(track => track.id === select.value) : DATA[0];
}

function renderResults() {
  if (!files) return;
  const track = current();
  const context = { team: Number($('team').value) };
  for (const field of $('conditions').querySelectorAll('select')) {
    context[field.dataset.condition] = field.value === '' ? null : field.value === 'yes';
  }
  const issues = validate(track, normalizePaths(files, track), context)
    .filter(row => row.status === 'red' || row.status === 'yellow');
  result.replaceChildren();
  if (!issues.length) {
    element('p', 'در بررسی اولیه ایرادی پیدا نشد.', result).className = 'green';
    return;
  }

  const errors = issues.filter(row => row.status === 'red').length;
  const summary = errors ? numbers.format(errors) + ' مورد نیاز به اصلاح دارد.' :
    'در بررسی اولیه ایرادی پیدا نشد. موارد زیر را مرور کنید.';
  element('p', summary, result);
  const list = element('ul', '', result);
  for (const { title, status, message } of issues) {
    const label = status === 'red' ? 'اصلاح کنید' : 'بازبینی کنید';
    element('li', label + ' · ' + title + ' — ' + message, list).className = status;
  }
}

function show() {
  const track = current();
  $('team').replaceChildren();
  $('team-label').hidden = track.team.length === 1;
  for (const size of track.team) element('option', numbers.format(size), $('team')).value = size;

  $('conditions').replaceChildren();
  for (const condition of new Set(track.documents.map(item => item.condition).filter(Boolean))) {
    const label = element('label', conditionLabels[condition] || condition, $('conditions'));
    const input = element('select', '', label);
    input.dataset.condition = condition;
    for (const [value, text] of [['', 'انتخاب کنید'], ['yes', 'بله'], ['no', 'خیر']]) {
      element('option', text, input).value = value;
    }
  }
  files = undefined;
  folder.value = archive.value = '';
  result.replaceChildren();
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

function projectFiles(picked) {
  const entries = picked.map(file => {
    const [root, ...parts] = file.webkitRelativePath.split('/');
    return { file, root, path: parts.join('/').normalize('NFC') };
  });
  if (!entries.length || entries[0].root.normalize('NFC') === projectFolder) return entries;

  const prefix = projectFolder + '/';
  const nested = entries
    .filter(entry => entry.path.startsWith(prefix))
    .map(entry => ({ file: entry.file, path: entry.path.slice(prefix.length) }));
  if (nested.length) return nested;
  if (entries.some(entry => checkerNames.has(entry.path))) return null;
  return entries;
}

async function review(input) {
  const picked = [...input.files];
  input.value = '';
  files = undefined;
  const controls = [select, chooseFolder, chooseArchive, $('team'),
    ...$('conditions').querySelectorAll('select')].filter(Boolean);
  controls.forEach(control => { control.disabled = true; });
  result.textContent = 'در حال بررسی پرونده…';

  try {
    if (input === archive) {
      if (!picked.length) throw new Error('یک فایل ZIP انتخاب کنید.');
      files = await readZip(picked[0]);
    } else {
      const entries = projectFiles(picked);
      if (entries === null) {
        fallback.open = true;
        result.textContent = 'مستنداتی در زیرپوشه «پوشه اثر» پیدا نشد. خود «پوشه اثر» یا ZIP مستندات را انتخاب کنید.';
        return;
      }
      files = [];
      for (const { file, path } of entries) {
        files.push({ path, size: file.size, hash: await hash(file),
          media: /\.mp4$/i.test(path) ? await media(file) : null });
      }
    }
    renderResults();
  } catch (error) {
    files = undefined;
    result.textContent = error.message;
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
}

if (select) {
  for (const track of DATA) element('option', track.title, select).value = track.id;
  select.onchange = show;
}
chooseFolder.onclick = () => folder.click();
chooseArchive.onclick = () => archive.click();
folder.onchange = () => review(folder);
archive.onchange = () => review(archive);
$('team').onchange = $('conditions').onchange = renderResults;
show();
if (INITIAL_FILES !== null) {
  files = INITIAL_FILES;
  $('manual-input').hidden = true;
  $('initial-report').hidden = false;
  renderResults();
}
