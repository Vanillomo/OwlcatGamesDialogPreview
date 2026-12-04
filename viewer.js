const folders = document.querySelector('#folders');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');

const minimap = createMinimap(dialog, document.querySelector('#minimap'));
const directoryToggle = document.querySelector('#directory-toggle');
const sidebar = document.querySelector('#sidebar');
const searchResults = document.querySelector('#search-results');
const sidebarHandle = document.querySelector('#sidebar-handle');
const widths = { directory: 320, search: 390 };
let directoryCollapsed = false;
let sidebarMode = 'directory';

function resizeSidebar(width) {
  const available = sidebar.parentElement.clientWidth;
  const max = Math.max(210, available - 280);
  const clamped = Math.max(210, Math.min(width, max));
  widths[sidebarMode] = clamped;
  sidebar.parentElement.style.setProperty('--sidebar-width', clamped + 'px');
  sidebarHandle.setAttribute('aria-valuemin', '210');
  sidebarHandle.setAttribute('aria-valuemax', String(max));
  sidebarHandle.setAttribute('aria-valuenow', String(Math.round(clamped)));
  minimap.refresh();
}

function setSidebar(mode) {
  sidebarMode = mode;
  const searching = mode === 'search';
  const collapsed = !searching && directoryCollapsed;
  folders.hidden = searching;
  searchResults.hidden = !searching;
  sidebar.hidden = collapsed;
  sidebarHandle.hidden = collapsed;
  sidebar.parentElement.classList.toggle('directory-collapsed', collapsed);
  directoryToggle.setAttribute('aria-expanded', String(!searching && !collapsed));
  directoryToggle.textContent = searching || collapsed ? '展开目录' : '收起目录';
  resizeSidebar(widths[mode]);
}

directoryToggle.addEventListener('click', () => {
  if (sidebarMode === 'search') {
    directoryCollapsed = false;
    document.querySelector('#search-close').click();
    directoryToggle.focus();
  } else {
    directoryCollapsed = !directoryCollapsed;
    setSidebar('directory');
  }
});

sidebarHandle.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  sidebarHandle.setPointerCapture(event.pointerId);
});
sidebarHandle.addEventListener('pointermove', event => {
  if (sidebarHandle.hasPointerCapture(event.pointerId)) {
    resizeSidebar(event.clientX - sidebar.getBoundingClientRect().left);
  }
});
sidebarHandle.addEventListener('keydown', event => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  resizeSidebar(sidebar.clientWidth + (event.key === 'ArrowLeft' ? -20 : 20));
});
window.addEventListener('resize', () => resizeSidebar(widths[sidebarMode]));
setSidebar('directory');

function dialogPathParts(path) {
  return path.replace(/^World\/Dialogs\//, '').split('/');
}

function sidebarPreview(node) {
  if (!node.key) return '';
  for (const language of [...languages, 'zhCN']) {
    const text = globalThis.RT_DIALOG_LOCALES?.[language]?.[node.key];
    if (text?.trim()) return text.trim();
  }
  return '';
}

const markersEnabled = document.querySelector('#markers-enabled');
const markerTypes = document.querySelector('#marker-types');
const markerPicker = document.querySelector('#marker-picker');

function updateMarkers() {
  markerTypes.disabled = !markersEnabled.checked;
  for (const input of markerTypes.querySelectorAll('input')) {
    dialog.classList.toggle('show-marker-' + input.value, markersEnabled.checked && input.checked);
  }
  minimap.refresh();
}
markerPicker.addEventListener('change', updateMarkers);


const localeNames = {
  deDE: 'Deutsch', enGB: 'English', esES: 'Español', frFR: 'Français', jaJP: '日本語',
  ruRU: 'Русский', trTR: 'Türkçe', zhCN: '简体中文',
};
let languages = ['zhCN'];
const downloads = new Map();

function loadLocale(id) {
  if (globalThis.RT_DIALOG_LOCALES?.[id]) return Promise.resolve();
  if (!downloads.has(id)) {
    downloads.set(id, new Promise((resolve, reject) => {
      const script = element('script');
      script.src = 'locales/' + encodeURIComponent(id) + '.js';
      script.onload = () => {
        script.remove();
        if (globalThis.RT_DIALOG_LOCALES?.[id]) resolve();
        else reject(new Error(id));
      };
      script.onerror = () => { script.remove(); reject(new Error(id)); };
      document.head.append(script);
    }).catch(error => {
      downloads.delete(id);
      throw error;
    }));
  }
  return downloads.get(id);
}

function translations(container) {
  const key = container.dataset.textKey;
  container.replaceChildren();
  for (const id of languages) {
    const translation = element('div');
    translation.className = 'translation';
    translation.lang = id.slice(0, 2) + '-' + id.slice(2);
    const strings = globalThis.RT_DIALOG_LOCALES?.[id];
    translation.append(element('small', localeNames[id] ?? id),
      element('p', strings ? strings[key] ?? '此语言缺少文本' : '语言数据暂不可用'));
    container.append(translation);
  }
}

function configureLanguages(ids) {
  const picker = document.querySelector('#language-picker');
  const options = document.querySelector('#language-options');
  const summary = document.querySelector('#language-summary');
  const message = document.querySelector('#language-status');
  const ordered = [...ids].sort((a, b) => {
    const rank = id => id === 'zhCN' ? 0 : id === 'enGB' ? 1 : 2;
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const inputs = ordered.map(id => {
    const label = element('label');
    const input = element('input');
    input.type = 'checkbox';
    input.value = id;
    input.checked = languages.includes(id);
    label.append(input, document.createTextNode(localeNames[id] ?? id));
    options.append(label);
    return input;
  });

  let revision = 0;
  async function update() {
    const current = ++revision;
    const choices = inputs.filter(input => input.checked).map(input => input.value);
    for (const input of inputs) input.disabled = input.checked && choices.length === 1;
    summary.textContent = '对照语言 · ' + choices.length;
    message.textContent = '';
    const results = await Promise.allSettled(choices.map(loadLocale));
    if (current !== revision) return;
    languages = choices;
    document.dispatchEvent(new Event('preview-language-change'));
    for (const container of dialog.querySelectorAll('.translations')) translations(container);
    const failures = choices.filter((_, index) => results[index].status === 'rejected');
    message.textContent = failures.length ? '无法载入：' + failures.map(id => localeNames[id] ?? id).join('、') : '';
    minimap.refresh();
  }

  options.addEventListener('change', update);
  document.addEventListener('pointerdown', event => {
    if (picker.open && !picker.contains(event.target)) picker.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      summary.focus();
    }
  });
  return update();
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function branch(data, id, rendered = new Set(), field, fromSequence = false) {
  const row = element('div');
  const card = element('section');
  row.className = 'branch';
  row.append(card);
  const entry = Object.hasOwn(data.nodes, id) ? data.nodes[id] : undefined;
  if (field) card.append(element('small', field));
  if (!entry || rendered.has(id)) {
    if (!entry) {
      card.append(element('p', '引用目标 ' + id));
    } else {
      const link = element('a', '转到 ' + entry.name);
      link.href = '#node-' + id;
      card.append(link);
    }
    return row;
  }

  rendered.add(id);
  card.id = 'node-' + id;
  card.dataset.kind = entry.kind;
  card.append(element('strong', entry.name));
  if (entry.speaker) card.append(element('small', entry.speaker));
  if (entry.key) {
    const texts = element('div');
    texts.className = 'translations';
    texts.dataset.textKey = entry.key;
    translations(texts);
    card.append(texts);
  }
  for (const marker of entry.markers) {
    const block = element('div');
    block.className = 'marker';
    block.append(element('small', marker.label));
    const groups = { Conditions: 'conditions', ShowConditions: 'show', SelectConditions: 'select' };
    block.dataset.group = groups[marker.field] ?? 'other';
    for (const item of marker.items) {
      if (typeof item === 'string') {
        block.append(element('div', item));
        continue;
      }
      const line = element('div');
      for (const part of item) {
        if (typeof part === 'string') {
          line.append(document.createTextNode(part));
        } else {
          const link = element('a', part.label);
          link.className = 'condition-link';
          link.href = '#node-' + part.id;
          link.dataset.target = part.id;
          line.append(link);
        }
      }
      block.append(line);
    }
    card.append(block);
  }
  if (entry.kind === 'Cue' && !fromSequence && !entry.edges.length) {
    const end = element('span', 'End');
    end.className = 'cue-end';
    card.append(end);
  }
  if (entry.edges.length) {
    const children = element('div');
    children.className = 'children';
    for (const edge of entry.edges) {
      const nextFromSequence = entry.kind === 'CueSequence' && edge.field === 'Cues'
        || entry.kind === 'Cue' && fromSequence && edge.field === 'Continue';
      children.append(branch(data, edge.id, rendered, edge.field, nextFromSequence));
    }
    row.append(children);
  }
  return row;
}

function populate(data) {
  if (!Array.isArray(data?.catalog) || !data.nodes || !Array.isArray(data.localeIds)) throw new Error('目录文件格式不正确');
  const tree = new Map();
  for (const entry of data.catalog) {
    const parts = dialogPathParts(entry.path);
    const name = parts.pop().replace(/\.jbp$/, '');
    let parent = tree;
    for (const part of parts) {
      if (!parent.has(part)) parent.set(part, new Map());
      parent = parent.get(part);
    }
    parent.set(entry.id, { ...entry, name });
  }

  let selected;
  let currentEntry;
  let incoming;
  const entriesById = new Map(data.catalog.map(entry => [entry.id, {
    ...entry, name: data.nodes[entry.id].name,
  }]));
  const buttonsById = new Map();

  function showEntry(entry, button = buttonsById.get(entry.id)) {
    selected?.removeAttribute('aria-current');
    selected = button;
    selected?.setAttribute('aria-current', 'true');
    currentEntry = entry;
    const graph = branch(data, entry.id);
    dialog.replaceChildren(element('h1', entry.name), element('small', entry.path), graph);
    dialog.scrollTo(0, 0);
    minimap.show(graph);
  }

  function dialogFor(target) {
    if (!incoming) {
      incoming = new Map();
      for (const [id, node] of Object.entries(data.nodes)) {
        for (const edge of node.edges) {
          if (!incoming.has(edge.id)) incoming.set(edge.id, []);
          incoming.get(edge.id).push(id);
        }
      }
    }

    const queue = [target];
    const seen = new Set(queue);
    for (const id of queue) {
      if (entriesById.has(id)) return entriesById.get(id);
      for (const parent of incoming.get(id) ?? []) {
        if (seen.has(parent)) continue;
        seen.add(parent);
        queue.push(parent);
      }
    }
  }

  function jumpTo(id, entry, sourceId) {
    const anchor = 'node-' + id;
    let target = document.getElementById(anchor);
    if (!target || (entry && currentEntry?.id !== entry.id)) {
      const previous = currentEntry;
      const destination = entry ? entriesById.get(entry.id) : dialogFor(id);
      showEntry(destination ?? { id, name: data.nodes[id].name, path: '独立引用节点' });
      if (previous) {
        const back = element('button', '返回上一段对话');
        back.onclick = () => {
          showEntry(previous);
          const source = sourceId ? document.getElementById(sourceId) : undefined;
          source?.scrollIntoView({ block: 'center', inline: 'center' });
        };
        dialog.prepend(back);
      }
      target = document.getElementById(anchor);
    }
    dialog.querySelector('.reference-target')?.classList.remove('reference-target');
    if (target) {
      target.classList.add('reference-target');
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center', inline: 'center' });
    }
  }

  dialog.addEventListener('click', event => {
    const link = event.target.closest('.condition-link');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    jumpTo(link.dataset.target, undefined, link.closest('section')?.id);
  });
  configureSearch(data, jumpTo);


  function render(parent, entries) {
    for (const [key, entry] of entries) {
      if (entry instanceof Map) {
        const details = element('details');
        details.append(element('summary', key));
        details.addEventListener('toggle', () => {
          if (details.open && details.childElementCount === 1) render(details, entry);
        });
        parent.append(details);
      } else {
        const button = element('button', entry.name);
        buttonsById.set(entry.id, button);
        button.onclick = () => showEntry(entry, button);
        parent.append(button);
      }
    }
  }

  folders.replaceChildren();
  render(folders, tree);
  dialog.replaceChildren(element('h1', '原版对话目录'), element('p', '从左侧展开文件夹并选择对话。'));
  status.textContent = data.catalog.length + ' 段对话';
}

if (globalThis.RT_DIALOG_DATA) {
  configureLanguages(globalThis.RT_DIALOG_DATA.localeIds).then(() => populate(globalThis.RT_DIALOG_DATA));
} else {
  status.textContent = "网页数据尚未生成";
}
