function searchText(value) {
  return value.normalize('NFKC')
    .replace(/\{\/?(?:n|b|i|u|s|d|g|color|size)(?:\|[^{}]*)?\}/gi, '')
    .replace(/\s+/g, ' ').trim();
}

async function searchLocales(ids) {
  const ordered = [...new Set([...languages, ...ids])];
  await Promise.allSettled(ordered.map(loadLocale));
  return ordered.map(id => globalThis.RT_DIALOG_LOCALES?.[id]).filter(Boolean);
}

function matchingText(key, needle, locales) {
  if (!key) return '';
  for (const strings of locales) {
    const source = strings[key];
    if (!source) continue;
    const text = searchText(source);
    const from = text.toLowerCase().indexOf(needle);
    if (from < 0) continue;
    const start = Math.max(0, from - 30);
    const end = Math.min(text.length, from + Math.max(100, needle.length));
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }
  return '';
}

function configureCurrentSearch(data, jump) {
  const form = document.querySelector('#current-search');
  const input = document.querySelector('#current-search-term');
  const clear = document.querySelector('#current-search-clear');
  const results = document.querySelector('#current-search-results');
  const summary = results.querySelector('summary');
  const list = document.querySelector('#current-search-list');
  let entries = [];
  let request = 0;

  function reset() {
    request++;
    input.value = '';
    results.hidden = true;
    results.open = false;
    list.replaceChildren();
  }

  async function run() {
    const needle = searchText(input.value).toLowerCase();
    if (!needle) { reset(); return; }
    const current = ++request;
    results.hidden = false;
    results.open = true;
    summary.textContent = '正在搜索…';
    list.replaceChildren();
    const locales = await searchLocales(data.localeIds);
    if (request !== current) return;
    let found = 0;
    for (const [id, node] of entries) {
      const excerpt = matchingText(node.key, needle, locales);
      if (!excerpt) continue;
      const button = element('button');
      button.type = 'button';
      button.className = 'current-search-hit';
      button.append(element('strong', node.name), element('span', excerpt));
      button.onclick = () => jump(id);
      list.append(button);
      found++;
    }
    summary.textContent = found ? found + ' 个匹配节点' : '没有匹配的文本';
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    run();
  });
  input.addEventListener('input', () => { if (!input.value.trim()) reset(); });
  clear.addEventListener('click', () => { reset(); input.focus(); });
  return graph => {
    reset();
    entries = Array.from(graph.querySelectorAll('section[id^="node-"]'), card => {
      const id = card.id.slice(5);
      return [id, data.nodes[id]];
    });
    input.disabled = false;
    form.querySelector('[type="submit"]').disabled = false;
    clear.disabled = false;
  };
}


function configureSearch(data, jump) {
  const form = document.querySelector('#search-form');
  const term = document.querySelector('#search-term');
  const mode = document.querySelector('#search-mode');
  const clear = document.querySelector('#search-clear');
  const list = document.querySelector('#search-list');
  const count = document.querySelector('#search-count');
  const chapter = document.querySelector('#search-chapter');
  let loading;
  let revision = 0;

  function clearResults(restoreFocus = false) {
    revision++;
    term.value = '';
    count.textContent = "";
    list.replaceChildren();
    chapter.replaceChildren();
    chapter.onchange = null;
    setSearchResults(false);
    if (restoreFocus) term.focus();
  }

  function load() {
    if (globalThis.RT_DIALOG_SEARCH) return Promise.resolve(globalThis.RT_DIALOG_SEARCH);
    loading ??= new Promise((resolve, reject) => {
      const script = element('script');
      script.src = gameAsset('dialog.search.js');
      script.onload = () => {
        script.remove();
        if (globalThis.RT_DIALOG_SEARCH) resolve(globalThis.RT_DIALOG_SEARCH);
        else reject(new Error('搜索索引不可用'));
      };
      script.onerror = () => { script.remove(); reject(new Error('搜索索引不可用')); };
      document.head.append(script);
    }).catch(error => {
      loading = undefined;
      throw error;
    });
    return loading;
  }

  function normalize(value) {
    return value.normalize('NFKC').toLowerCase().replace(/[\s_\-·.]/g, '');
  }

  function* fieldNodes(encoded) {
    for (const segment of encoded.split(',')) {
      const [first, last = first] = segment.split('-');
      const end = parseInt(last, 36);
      for (let node = parseInt(first, 36); node <= end; node++) yield node;
    }
  }


  function collect(index, query, searchMode, locales) {
    const owned = new Map();
    const reactions = new Map();
    let companion = false;
    const excerpts = new Map();
    function add(category, dialog, node) {
      if (!category.has(dialog)) category.set(dialog, new Set());
      category.get(dialog).add(node);
    }

    if (searchMode === 'dialog') {
      const name = normalize(query);
      if (name) data.catalog.forEach((entry, position) => {
        if (normalize(data.nodes[entry.id].name).includes(name)) owned.set(position, "name");
      });
    } else if (searchMode === 'character') {
      const name = normalize(query);
      if (!name) return { owned, reactions, companion, excerpts };
      const exact = index.characters.filter(person => person.names.some(alias => normalize(alias) === name));
      const identities = exact.length ? exact : index.characters.filter(person =>
        person.names.some(alias => normalize(alias).includes(name)));
      companion = identities.some(person => person.companion);
      for (const person of identities) {
        for (const dialog of person.openings ?? []) if (!owned.has(dialog)) owned.set(dialog, 'opening');
        for (const dialog of person.owned) owned.set(dialog, 'owner');
        for (const dialog of person.tasks ?? []) owned.set(dialog, 'task');
        for (const [dialog, node, source] of person.hits) {
          if (source & 3) add(reactions, dialog, node);
        }
      }
    } else {
      const needle = searchText(query).toLowerCase();
      if (!needle) return { owned, reactions, companion, excerpts };
      const terms = Object.keys(index.fields).filter(field => searchText(field).toLowerCase().includes(needle));
      const occurrences = new Set();
      for (const field of terms) {
        for (const node of fieldNodes(index.fields[field])) occurrences.add(node);
      }
      for (const [number, id] of index.nodeIds.entries()) {
        const excerpt = matchingText(data.nodes[id].key, needle, locales);
        if (!excerpt) continue;
        excerpts.set(id, excerpt);
        occurrences.add(number);
      }
      index.dialogNodes.forEach((nodes, dialog) => {
        for (const node of nodes) {
          if (occurrences.has(node)) add(reactions, dialog, node);
        }
      });
    }
    return { owned, reactions, companion, excerpts };
  }

  function folder(parent, name, className = 'search-tree') {
    const details = element('details');
    details.className = className;
    details.open = true;
    const label = element('summary', name);
    label.title = name;
    details.append(label);
    parent.append(details);
    return details;
  }

  function renderTree(parent, matchesByDialog, index, wholeDialog = false, excerpts = new Map()) {
    const directories = new Map();
    function branchFor(parts) {
      if (!parts.length) return parent;
      const path = parts.join('/');
      if (!directories.has(path)) directories.set(path, folder(branchFor(parts.slice(0, -1)), parts.at(-1)));
      return directories.get(path);
    }

    for (const [position, matches] of [...matchesByDialog].sort(([a], [b]) => a - b)) {
      const entry = data.catalog[position];
      const parts = dialogPathParts(entry.path);
      parts.pop();
      const parentFolder = branchFor(parts);
      if (wholeDialog) {
        const button = element('button', data.nodes[entry.id].name);
        button.type = 'button';
        button.className = 'search-node search-dialog-entry';
        button.title = data.nodes[entry.id].name;
        if (matches === 'opening') button.append(element('small', ' · 开场说话人'));
        if (matches === 'task') button.append(element('small', ' · 同伴任务'));
        button.onclick = () => jump(entry.id, entry);
        parentFolder.append(button);
        continue;
      }
      const group = folder(parentFolder, data.nodes[entry.id].name + ' · ' + matches.size, 'search-tree search-dialog');
      const nodes = element('ul');
      nodes.className = 'search-nodes';
      for (const number of matches) {
        const id = index.nodeIds[number];
        const node = data.nodes[id];
        const row = element('li');
        const button = element('button');
        button.type = 'button';
        button.className = 'search-node';
        button.onclick = () => jump(id, entry);
        const title = element('span', node.name);
        title.className = 'search-node-title';
        title.title = node.name;
        button.append(title);
        if (node.key) {
          const preview = element('span', excerpts.get(id) ?? sidebarPreview(node));
          preview.className = 'search-preview';
          if (!excerpts.has(id)) preview.dataset.id = id;
          button.append(preview);
        }
        row.append(button);
        nodes.append(row);
      }
      group.append(nodes);
    }
  }

  function render(index, result, searchMode) {
    const { owned, reactions, companion, excerpts } = result;
    const selectedChapter = chapter.value;
    const pathGroup = position => {
      const parts = dialogPathParts(data.catalog[position].path);
      return parts[0] === 'DLC' ? parts.slice(0, 2).join('/') : parts[0];
    };
    const allMatches = [...new Set([...owned.keys(), ...reactions.keys()])].sort((a, b) => a - b);
    const groupNames = [...new Set(allMatches.map(pathGroup))];
    chapter.replaceChildren(new Option('全部章节与目录', ''));
    for (const name of groupNames) chapter.add(new Option(name, name));
    chapter.value = groupNames.includes(selectedChapter) ? selectedChapter : '';
    const inChapter = position => !chapter.value || pathGroup(position) === chapter.value;
    const filtered = allMatches.filter(inChapter);
    const filter = entries => new Map([...entries].filter(([position]) => inChapter(position)));
    count.textContent = filtered.length ? filtered.length + ' 段对话' : '没有匹配的对话';
    list.replaceChildren();
    if (searchMode === 'dialog') {
      renderTree(list, filter(owned), index, true);
      return;
    }
    if (searchMode === 'field' || !filtered.length) {
      renderTree(list, filter(reactions), index, false, excerpts);
      return;
    }

    const categories = [];
    if (owned.size || companion) categories.push(['Dialog', owned, true]);
    if (reactions.size || companion) categories.push(['Reaction', reactions, false]);
    for (const [name, entries, wholeDialog] of categories) {
      const group = folder(list, name, 'search-category');
      const matching = filter(entries);
      if (matching.size) renderTree(group, matching, index, wholeDialog);
      else group.append(element('small', '没有匹配的对话'));
    }
  }


  form.addEventListener('submit', async event => {
    event.preventDefault();
    const query = term.value.trim();
    if (!query) { clearResults(true); return; }
    const request = ++revision;
    const searchMode = mode.value;
    setSearchResults(true);
    list.replaceChildren();
    count.textContent = '正在搜索…';
    try {
      const index = searchMode === 'dialog' ? undefined : await load();
      if (request !== revision) return;
      const locales = searchMode === 'field' ? await searchLocales(data.localeIds) : [];
      if (request !== revision) return;
      const groups = collect(index, query, searchMode, locales);
      chapter.value = '';
      render(index, groups, searchMode);
      chapter.onchange = () => render(index, groups, searchMode);
    } catch (error) {
      if (request === revision) count.textContent = error.message;
    }
  });

  clear.addEventListener('click', () => clearResults(true));
  term.addEventListener('input', () => {
    if (!term.value.trim()) clearResults();
  });
  document.addEventListener('preview-language-change', () => {
    for (const preview of list.querySelectorAll('.search-preview[data-id]')) {
      preview.textContent = sidebarPreview(data.nodes[preview.dataset.id]);
    }
  });
}