import fs from 'node:fs';
import path from 'node:path';
import { packLocale } from './pack-locales.mjs';
import { zipBlueprints } from './zip-blueprints.mjs';
import { blueprintId, inspectSearchFields, writeSearchIndex } from './search-index.mjs';

const [game, output, mode] = process.argv.slice(2);
const wrath = mode === 'wrath';
if (!game || !output) throw new Error('Usage: node build-catalog.mjs <game directory> <output.catalog.js> [wrath]');
const archive = path.join(game, 'Modding/WhRtModificationTemplate.tar');
const root = 'WhRtModificationTemplate/Blueprints/';
const kinds = /, Blueprint(Dialog|Cue|Answer|AnswersList|CueSequence|SequenceExit|Check|BookPage)$/;
const nodes = Object.create(null);
const catalog = [];
const header = Buffer.alloc(512);
const string = (offset, length) => header.subarray(offset, offset + length).toString('utf8').split('\0')[0];
let longPath;

const names = Object.create(null);
const fields = new Map();
let nodeNumber = 0;
const starts = new Map();
const markersFor = {
  Dialog: ['Conditions', 'ReplaceActions', 'StartActions', 'FinishActions'],
  Cue: ['Conditions', 'OnShow', 'OnStop'],
  Answer: ['ShowConditions', 'SelectConditions', 'OnSelect', 'OnCheckSuccess', 'OnCheckFail'],
  AnswersList: ['Conditions'],
  BookPage: ['Conditions', 'OnShow'],
  CueSequence: ['Conditions'],
  Check: ['Conditions', 'OnCheckSuccessActions', 'OnCheckFailActions'],
};
function describe(value, references) {
  if (Array.isArray(value)) return value.map(item => describe(item, references)).join(', ');
  if (value && typeof value === 'object') {
    const type = value.$type?.split(', ').at(-1)?.split('.').at(-1);
    const target = type === 'CueSeen' ? value.m_Cue : type === 'AnswerSelected' ? value.m_Answer : undefined;
    if (references && typeof target === 'string' && /^!bp_[a-f0-9]{32}$/i.test(target)) {
      references.push(target.slice(4).toLowerCase());
    }

    const fields = Object.entries(value).filter(([key, child]) =>
      !['$type', 'name', '$id'].includes(key) && child !== null && child !== '' &&
      (!Array.isArray(child) || child.length) && (key !== 'Not' || child));
    const content = fields.map(([key, child]) => key + '=' + describe(child, references)).join(', ');
    return type ? type + (content ? '(' + content + ')' : '') : content;
  }
  return String(value);
}
function markers(data, kind) {
  const result = [];
  for (const field of markersFor[kind] ?? []) {
    const container = data[field];
    const items = container?.Conditions ?? container?.Actions;
    if (!items?.length) continue;
    const operation = container.Operation ? ' [' + container.Operation + ']' : '';
    result.push({
      field,
      label: field + operation,
      items: items.map(item => {
        const references = [];
        const text = describe(item, references);
        return { text, references };
      }),
    });
  }
  const flag = (label, value) => {
    if (value) result.push({ label, items: [] });
  };
  flag('Once', data.ShowOnce);
  flag('Once in current dialog', data.ShowOnceCurrentDialog);
  flag('Random', [data.Continue, data.NextCue, data.FirstCue].some(value => value?.Strategy === 'Random'));
  if (data.CharacterSelection?.SelectionType && data.CharacterSelection.SelectionType !== 'Clear') {
    flag('Selection: ' + data.CharacterSelection.SelectionType, true);
  }
  if (data.SoulMarkRequirement?.Value) {
    flag('Soul Mark: ' + data.SoulMarkRequirement.Direction + ' + ' + data.SoulMarkRequirement.Value, true);
  }
  if (data.ShowCheck && (data.ShowCheck.Type || data.ShowCheck.DC) && data.ShowCheck.Type !== 'Unknown') {
    flag('Show Check: ' + describe(data.ShowCheck), true);
  }
  if (kind === 'Check') flag('Check: ' + [data.Type, data.Difficulty, data.DC].filter(value => value != null).join(' / '), true);
  return result;
}


function* tarBlueprints() {
  const fd = fs.openSync(archive, 'r');
  try {
    const limit = fs.fstatSync(fd).size;
    for (let position = 0; position + 512 <= limit;) {
      fs.readSync(fd, header, 0, 512, position);
      if (!header[0]) break;
      const size = parseInt(string(124, 12).trim(), 8);
      const start = position + 512;
      if (!Number.isSafeInteger(size) || size < 0 || start + size > limit) throw new Error('Invalid tar header at ' + position);
      position = start + Math.ceil(size / 512) * 512;
      const type = string(156, 1);
      const read = () => {
        const bytes = Buffer.alloc(size);
        if (fs.readSync(fd, bytes, 0, size, start) !== size) throw new Error('Truncated tar entry at ' + start);
        return bytes.toString('utf8').replace(/^\uFEFF/, '');
      };
      if (type === 'x' || type === 'L') {
        const metadata = read();
        longPath = type === 'L' ? metadata.split('\0')[0] : metadata.match(/^\d+ path=(.+)$/m)?.[1];
        continue;
      }
      const member = longPath ?? [string(345, 155), string(0, 100)].filter(Boolean).join('/');
      longPath = undefined;
      if (!member.startsWith(root) || !member.endsWith('.jbp')) continue;
      yield [member.slice(root.length), read()];
    }
  } finally {
    fs.closeSync(fd);
  }
}

const blueprints = wrath ? zipBlueprints(path.join(game, 'blueprints.zip')) : tarBlueprints();
for (const [member, raw] of blueprints) {
  const startsDialog = /, (StartDialog|CommandStartDialog|EtudeBracketOverrideDialog)"/.test(raw);
  if (!startsDialog && !raw.includes(', Blueprint')) continue;
  const { AssetId: id, Data: data } = JSON.parse(raw);
  if (!id || !data) continue;
  const label = path.posix.basename(member, '.jbp');
  const nameKey = [data.LocalizedName, data.CharacterName, data.m_CharacterName, data.m_LocalizedName, data.DisplayName, data.m_DisplayName]
    .map(value => value?.stringkey || value?.m_Key).find(Boolean);
  names[id] = { label, nameKey, kind: data.$type?.split(", ").at(-1), portrait: blueprintId(data.m_Portrait), companion: member.startsWith('Units/Companions/') };
  const kind = data.$type?.match(kinds)?.[1];
  if (kind || startsDialog) inspectSearchFields(data, kind, fields, starts, nodeNumber);
  if (!kind) continue;
  nodeNumber++;
  const relative = member;
  const edges = [];
  for (const field of ['FirstCue', 'Cues', 'Continue', 'Answers', 'NextCue', 'm_Success', 'm_Fail', 'Exit', 'm_Exit', 'm_Cues']) {
    const refs = data[field]?.Cues ?? data[field];
    for (const ref of Array.isArray(refs) ? refs : [refs]) {
      if (typeof ref === 'string' && /^!bp_[a-f0-9]{32}$/i.test(ref)) edges.push({ field, id: ref.slice(4) });
    }
  }
  if (nodes[id]) throw new Error('Duplicate node ' + id);
  const speaker = data.Speaker ?? {};
  const speakerId = blueprintId(speaker.m_Blueprint);
  nodes[id] = {
    name: label, kind, key: data.Text?.m_Key || data.Text?.stringkey || undefined, edges,
    markers: markers(data, kind), speakerId, portraitId: blueprintId(speaker.m_SpeakerPortrait),
    silent: Boolean(data.IsNarratorText || speaker.NoSpeaker),
    speaker: kind === 'Cue' && (data.IsNarratorText || speaker.NoSpeaker) ? '旁白' : undefined,
  };
  if (kind === 'Dialog') catalog.push({ id, path: relative });
}

if (!catalog.length) throw new Error('No Dialog assets found');
catalog.sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true }));
const directory = path.join(game, (wrath ? 'Wrath_Data' : 'WH40KRT_Data') + '/StreamingAssets/Localization');
const localeIds = fs.readdirSync(directory)
  .filter(file => /^[a-z]{2}[A-Z]{2}\.json$/.test(file))
  .map(file => path.basename(file, '.json'))
  .sort();
const readLocale = id => {
  const strings = JSON.parse(fs.readFileSync(path.join(directory, id + '.json'), 'utf8').replace(/^\uFEFF/, '')).strings;
  if (wrath) for (const key of Object.keys(strings)) if (typeof strings[key] === 'string') strings[key] = { Text: strings[key] };
  return strings;
};
const chinese = readLocale('zhCN');
console.log(writeSearchIndex(output, { catalog, nodes, names, fields, starts, chinese, english: readLocale('enGB') }));
const ref = /!bp_([a-f0-9]{32})/gi;
const keys = new Set();
for (const node of Object.values(nodes)) {
  const identity = names[node.speakerId];
  if (!node.speaker && node.speakerId) node.speaker = chinese[identity?.nameKey]?.Text || identity?.label || node.speakerId;
  delete node.speakerId;
  delete node.portraitId;
  delete node.silent;
  if (node.key) keys.add(node.key);
  for (const marker of node.markers) {
    marker.items = marker.items.map(item => {
      const parts = [];
      let start = 0;
      for (const match of item.text.matchAll(ref)) {
        const id = match[1].toLowerCase();
        const label = names[id]?.label ?? match[0];
        parts.push(item.text.slice(start, match.index));
        parts.push(item.references.includes(id) && nodes[id] ? { id, label } : label);
        start = match.index + match[0].length;
      }
      parts.push(item.text.slice(start));
      return parts.some(part => typeof part === 'object') ? parts : parts.join('');
    });
  }
}

const json = data => JSON.stringify(data).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const localeFolder = path.join(path.dirname(output), 'locales');
fs.mkdirSync(localeFolder, { recursive: true });
for (const id of localeIds) {
  const locale = id === 'zhCN' ? chinese : readLocale(id);
  const strings = Object.create(null);
  for (const key of keys) {
    if (typeof locale[key]?.Text === 'string') strings[key] = locale[key].Text;
  }
  packLocale(localeFolder, id, strings);
  const assignment = 'globalThis.RT_DIALOG_LOCALES ??= Object.create(null);\n';
  fs.writeFileSync(path.join(localeFolder, id + '.js'), assignment + 'globalThis.RT_DIALOG_LOCALES[' + json(id) + '] = ' + json(strings) + ';\n');
}
fs.writeFileSync(output, 'globalThis.RT_DIALOG_DATA = ' + json({ catalog, nodes, localeIds }) + ';\n');
console.log({ dialogs: catalog.length, nodes: Object.keys(nodes).length, keys: keys.size, locales: localeIds, output });
