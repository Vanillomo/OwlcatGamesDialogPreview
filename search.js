function configureSearch(data, jump) {
  const form = document.querySelector('#search-form');
  const term = document.querySelector('#search-term');
  const mode = document.querySelector('#search-mode');
  const panel = document.querySelector('#search-results');
  const list = document.querySelector('#search-list');
  const count = document.querySelector('#search-count');
  const close = document.querySelector('#search-close');
  const chapter = document.querySelector('#search-chapter');
  let loading;
  let revision = 0;

  function closeResults(restoreFocus = false) {
    revision++;
    setSidebar('directory');
    if (restoreFocus) term.focus();
  }

  function load() {
    if (globalThis.RT_DIALOG_SEARCH) return Promise.resolve(globalThis.RT_DIALOG_SEARCH);
    loading ??= new Promise((resolve, reject) => {
      const script = element('script');
      script.src = 'dialog.search.js';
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


  function collect(index, query, searchMode) {
    const owned = new Map();
    const reactions = new Map();
    let companion = false;
    function add(category, dialog, node) {
      if (!category.has(dialog)) category.set(dialog, new Set());
      category.get(dialog).add(node);
    }

    if (searchMode === 'character') {
      const name = normalize(query);
      if (!name) return { owned, reactions, companion };
      const exact = index.characters.filter(person => person.names.some(alias => normalize(alias) === name));
      const identities = exact.length ? exact : index.characters.filter(person =>
        person.names.some(alias => normalize(alias).includes(name)));
      companion = identities.some(person => person.companion);
      for (const person of identities) {
        for (const dialog of person.owned) owned.set(dialog, new Set());
        for (const [dialog, node, source] of person.hits) {
          if (source & 3) add(reactions, dialog, node);
        }
      }
    } else {
      const needle = query.toLowerCase();
      const terms = Object.keys(index.fields).filter(field => field.toLowerCase().includes(needle));
      const exact = terms.filter(field => field.toLowerCase() === needle);
      const occurrences = new Set();
      for (const field of exact.length ? exact : terms) {
        for (const node of fieldNodes(index.fields[field])) occurrences.add(node);
      }
      index.dialogNodes.forEach((nodes, dialog) => {
        for (const node of nodes) {
          if (occurrences.has(node)) add(reactions, dialog, node);
        }
      });
    }
    return { owned, reactions, companion };
  }

  function folder(parent, name, className = 'search-tree') {
    const details = element('details');
    details.className = className;
    details.open = true;
    details.append(element('summary', name));
    parent.append(details);
    return details;
  }

  function renderTree(parent, matchesByDialog, index, wholeDialog = false) {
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
        button.append(title);
        if (node.key) {
          const preview = element('span', sidebarPreview(node));
          preview.className = 'search-preview';
          preview.dataset.id = id;
          button.append(preview);
        }
        row.append(button);
        nodes.append(row);
      }
      group.append(nodes);
    }
  }

  function render(index, result, searchMode) {
    const { owned, reactions, companion } = result;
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
    if (searchMode === 'field' || !filtered.length) {
      renderTree(list, filter(reactions), index);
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
    if (!query) { closeResults(); term.focus(); return; }
    const request = ++revision;
    const searchMode = mode.value;
    setSidebar('search');
    list.replaceChildren();
    count.textContent = '正在搜索…';
    try {
      const index = await load();
      if (request !== revision) return;
      const groups = collect(index, query, searchMode);
      chapter.value = '';
      render(index, groups, searchMode);
      chapter.onchange = () => render(index, groups, searchMode);
    } catch (error) {
      if (request === revision) count.textContent = error.message;
    }
  });

  close.addEventListener('click', () => closeResults(true));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) closeResults(true);
  });
  document.addEventListener('preview-language-change', () => {
    for (const preview of list.querySelectorAll('.search-preview')) {
      preview.textContent = sidebarPreview(data.nodes[preview.dataset.id]);
    }
  });
}