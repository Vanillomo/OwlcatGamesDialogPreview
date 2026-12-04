const currentUrl = new URL(location.href);
const activeGame = currentUrl.searchParams.get('game') === 'wrath' ? 'wrath' : 'rogue-trader';
const gamePicker = document.querySelector('#game-picker');
gamePicker.value = activeGame;
document.title = gamePicker.selectedOptions[0].textContent;

function gameAsset(filename) {
  return (activeGame === 'wrath' ? 'wrath/' : '') + filename;
}

gamePicker.addEventListener('change', () => {
  if (gamePicker.value === 'wrath') currentUrl.searchParams.set('game', 'wrath');
  else currentUrl.searchParams.delete('game');
  currentUrl.hash = '';
  location.assign(currentUrl.href);
});


const folders = document.querySelector('#folders');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');

const minimap = createMinimap(dialog, document.querySelector('#minimap'));
const workspaceLayout = document.querySelector('main');
const directoryToggle = document.querySelector('#directory-toggle');
const searchToggle = document.querySelector('#search-toggle');
const panes = {
  directory: { panel: document.querySelector('#sidebar'), handle: document.querySelector('#sidebar-handle'), width: 320 },
  search: { panel: document.querySelector('#search-results'), handle: document.querySelector('#search-handle'), width: 390 },
};
let directoryOpen = true;
let searchActive = false;
let searchOpen = false;
let restoreDirectory;

function layoutSidebars() {
  const available = workspaceLayout.clientWidth;
  const both = directoryOpen && searchOpen;
  const min = 180;
  const budget = Math.max(both ? min * 2 : min, available - 280);
  const dirMax = Math.max(min, budget - (searchOpen ? min : 0));
  const directoryWidth = Math.min(panes.directory.width, dirMax);
  const searchMax = Math.max(min, budget - (directoryOpen ? directoryWidth : 0));
  const searchWidth = Math.min(panes.search.width, searchMax);
  for (const [name, open, width, max] of [
    ['directory', directoryOpen, directoryWidth, Math.max(min, budget - (searchOpen ? searchWidth : 0))],
    ['search', searchOpen, searchWidth, searchMax],
  ]) {
    const { panel, handle } = panes[name];
    panel.hidden = !open;
    handle.hidden = !open;
    workspaceLayout.style.setProperty('--' + name + '-width', open ? width + 'px' : '0px');
    workspaceLayout.style.setProperty('--' + name + '-handle', open ? '.42rem' : '0px');
    handle.setAttribute('aria-valuemin', String(min));
    handle.setAttribute('aria-valuemax', String(Math.round(max)));
    handle.setAttribute('aria-valuenow', String(Math.round(width)));
  }
  workspaceLayout.classList.toggle('directory-open', directoryOpen);
  workspaceLayout.classList.toggle('search-open', searchOpen);
  directoryToggle.setAttribute('aria-expanded', String(directoryOpen));
  directoryToggle.textContent = directoryOpen ? '收起目录' : '展开目录';
  searchToggle.hidden = !searchActive;
  searchToggle.setAttribute('aria-expanded', String(searchOpen));
  searchToggle.textContent = searchOpen ? '收起搜索结果' : '展开搜索结果';
  minimap.refresh();
}

function setSearchResults(active) {
  if (active && !searchActive) {
    restoreDirectory = directoryOpen;
    directoryOpen = false;
  } else if (!active && searchActive && restoreDirectory !== undefined) {
    directoryOpen = restoreDirectory;
    restoreDirectory = undefined;
  }
  searchActive = active;
  searchOpen = active;
  layoutSidebars();
}

directoryToggle.addEventListener('click', () => {
  directoryOpen = !directoryOpen;
  restoreDirectory = undefined;
  layoutSidebars();
});
searchToggle.addEventListener('click', () => {
  searchOpen = !searchOpen;
  layoutSidebars();
});
for (const pane of Object.values(panes)) {
  const { panel, handle } = pane;
  const resize = width => {
    pane.width = Math.max(180, Math.min(width, Number(handle.getAttribute('aria-valuemax'))));
    layoutSidebars();
  };
  handle.addEventListener('pointerdown', event => {
    if (event.button === 0) handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (handle.hasPointerCapture(event.pointerId)) resize(event.clientX - panel.getBoundingClientRect().left);
  });
  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    resize(panel.clientWidth + (event.key === 'ArrowLeft' ? -20 : 20));
  });
}
window.addEventListener('resize', layoutSidebars);
layoutSidebars();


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
  itIT: 'Italiano', ptBR: 'Português (Brasil)', ruRU: 'Русский', trTR: 'Türkçe', zhCN: '简体中文',
};
let languages = ['zhCN'];
const downloads = new Map();

const loadingFailures = new Set();

function requestLocaleScript(url) {
  return new Promise((resolve, reject) => {
    const script = element('script');
    script.src = url;
    const finish = error => {
      clearTimeout(timeout);
      script.onload = script.onerror = null;
      script.remove();
      if (error) reject(error);
      else resolve();
    };
    const timeout = setTimeout(() => finish(new Error('下载超时')), 25000);
    script.onload = () => finish();
    script.onerror = () => finish(new Error('下载失败'));
    document.head.append(script);
  });
}

async function downloadLocale(id) {
  const path = gameAsset('locales/' + encodeURIComponent(id));
  if (typeof DecompressionStream === 'function') {
    try {
      await requestLocaleScript(path + '.packed.js');
      const base64 = globalThis.RT_DIALOG_LOCALE_PAYLOADS?.[id];
      if (!base64) throw new Error('语言包为空');
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      const response = new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
      (globalThis.RT_DIALOG_LOCALES ??= Object.create(null))[id] = await response.json();
      delete globalThis.RT_DIALOG_LOCALE_PAYLOADS[id];
      return;
    } catch {
      // Continue with the plain script on older deployments or after a failed compressed download.
    }
  }
  await requestLocaleScript(path + '.js');
  if (!globalThis.RT_DIALOG_LOCALES?.[id]) throw new Error('语言包为空');
}

function loadLocale(id) {
  if (globalThis.RT_DIALOG_LOCALES?.[id]) return Promise.resolve();
  if (!downloads.has(id)) {
    loadingFailures.delete(id);
    downloads.set(id, downloadLocale(id).catch(error => {
      downloads.delete(id);
      loadingFailures.add(id);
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
      element('p', strings ? strings[key] ?? '此语言缺少文本' : loadingFailures.has(id) ? '语言数据暂不可用' : '正在载入…'));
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
  function update() {
    const current = ++revision;
    const choices = inputs.filter(input => input.checked).map(input => input.value);
    for (const input of inputs) input.disabled = input.checked && choices.length === 1;
    summary.textContent = '对照语言 · ' + choices.length;
    languages = choices;
    const waiting = new Set(choices.filter(id => !globalThis.RT_DIALOG_LOCALES?.[id]));
    const failed = new Set();

    function render() {
      if (current !== revision) return;
      const labels = ids => [...ids].map(id => localeNames[id] ?? id).join('、');
      const notes = [];
      if (waiting.size) notes.push('正在载入：' + labels(waiting));
      if (failed.size) notes.push('载入失败：' + labels(failed) + '。可点「重试」。');
      message.replaceChildren(document.createTextNode(notes.join(' ')));
      if (failed.size) {
        const retry = element('button', '重试');
        retry.type = 'button';
        retry.onclick = update;
        message.append(retry);
      }
      document.dispatchEvent(new Event('preview-language-change'));
      for (const container of dialog.querySelectorAll('.translations')) translations(container);
      minimap.refresh();
    }

    for (const id of waiting) {
      loadLocale(id).catch(() => failed.add(id)).finally(() => {
        waiting.delete(id);
        render();
      });
    }
    render();
  }


  options.addEventListener('change', update);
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

function nodeLink(id, label, className = 'graph-link') {
  const link = element('a', label);
  link.className = className;
  link.href = '#node-' + id;
  link.dataset.target = id;
  return link;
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
      card.append(nodeLink(id, '转到 ' + entry.name));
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
          line.append(nodeLink(part.id, part.label, 'condition-link'));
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
    let destinations;
    for (const edge of entry.edges) {
      const target = data.nodes[edge.id];
      if (target?.kind !== 'Cue' && target?.kind !== 'Answer') continue;
      if (!destinations) {
        destinations = element('ul');
        destinations.className = 'node-destinations';
      }
      const destination = element('li');
      destination.append(nodeLink(edge.id, edge.field + ' · ' + target.name));
      destinations.append(destination);
    }
    if (destinations) card.append(destinations);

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
    const heading = document.querySelector('#dialog-heading');
    const path = entry.path.replace(/\.jbp$/i, '').replaceAll('/', '\\');
    document.querySelector('#dialog-name').textContent = entry.name;
    document.querySelector('#dialog-path').textContent = path;
    heading.hidden = false;
    dialog.replaceChildren(graph);
    minimap.show(graph, entry.id);
    dialog.scrollTo(0, 0);
    setCurrentSearchGraph(graph);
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
    const link = event.target.closest('.condition-link, .graph-link');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    jumpTo(link.dataset.target, undefined, link.closest('section')?.id);
  });
  const setCurrentSearchGraph = configureCurrentSearch(data, jumpTo);
  configureSearch(data, jumpTo);


  function render(parent, entries) {
    for (const [key, entry] of entries) {
      if (entry instanceof Map) {
        const details = element('details');
        const label = element('summary', key);
        label.title = key;
        details.append(label);
        details.addEventListener('toggle', () => {
          if (details.open && details.childElementCount === 1) render(details, entry);
        });
        parent.append(details);
      } else {
        const button = element('button', entry.name);
        button.title = entry.name;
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

const catalogScript = element('script');
catalogScript.src = gameAsset('dialog.catalog.js');
catalogScript.onload = () => {
  const data = globalThis.RT_DIALOG_DATA;
  if (!data?.catalog) {
    status.textContent = '对话目录无法读取';
    return;
  }
  configureLanguages(data.localeIds);
  populate(data);
};
catalogScript.onerror = () => { status.textContent = '对话目录载入失败'; };
document.head.append(catalogScript);
