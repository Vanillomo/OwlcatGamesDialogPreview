const folders = document.querySelector('#folders');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');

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
  if (entry.key) card.append(element('p', data.strings[entry.key] ?? '缺少中文文本'));
  for (const marker of entry.markers) {
    const block = element('div');
    block.className = 'marker';
    block.append(element('small', marker.label));
    for (const item of marker.items) block.append(element('div', item));
    card.append(block);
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
  if (!Array.isArray(data?.catalog) || !data.nodes || !data.strings) throw new Error('目录文件格式不正确');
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
          dialog.replaceChildren(element('h1', entry.name), element('small', entry.path), branch(data, entry.id));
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
  populate(globalThis.RT_DIALOG_DATA);
} else {
  status.textContent = "网页数据尚未生成";
}
