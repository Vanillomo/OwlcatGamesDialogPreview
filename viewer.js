const folders = document.querySelector('#folders');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');

const minimap = createMinimap(dialog, document.querySelector('#minimap'));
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

function branch(data, id, rendered = new Set(), field) {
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
    for (const item of marker.items) block.append(element('div', item));
    card.append(block);
  }
  if (entry.kind === 'Cue') {
    const end = element('span', 'End');
    end.className = 'cue-end';
    card.append(end);
  }
  if (entry.edges.length) {
    const children = element('div');
    children.className = 'children';
    for (const edge of entry.edges) children.append(branch(data, edge.id, rendered, edge.field));
    row.append(children);
  }
  return row;
}

function populate(data) {
  if (!Array.isArray(data?.catalog) || !data.nodes || !Array.isArray(data.localeIds)) throw new Error('目录文件格式不正确');
  const tree = new Map();
  for (const entry of data.catalog) {
    const parts = entry.path.replace(/^World\/Dialogs\//, '').split('/');
    const name = parts.pop().replace(/\.jbp$/, '');
    let parent = tree;
    for (const part of parts) {
      if (!parent.has(part)) parent.set(part, new Map());
      parent = parent.get(part);
    }
    parent.set(entry.id, { ...entry, name });
  }

  let selected;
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
        button.onclick = () => {
          selected?.removeAttribute('aria-current');
          button.setAttribute('aria-current', 'true');
          selected = button;
          const graph = branch(data, entry.id);
          dialog.replaceChildren(element('h1', entry.name), element('small', entry.path), graph);
          dialog.scrollTo(0, 0);
          minimap.show(graph);
        };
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
