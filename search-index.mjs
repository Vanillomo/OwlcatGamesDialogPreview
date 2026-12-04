import fs from 'node:fs';
import path from 'node:path';

export const blueprintId = value => typeof value === 'string' && /^!bp_[a-f0-9]{32}$/i.test(value)
  ? value.slice(4).toLowerCase() : undefined;

const typeName = item => item.$type?.split(', ').at(-1)?.split('.').at(-1);
const normalize = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s_\-·.]/g, '');
const add = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};


const namedAliases = [
  ['Yremeryss', '伊芮梅莉斯', 'Yremeriss', 'Yremeris', 'Iremeryss', 'Iremeriss', 'Iremerris', 'Iremeris'],
  ['Pasqal', '帕斯卡', 'Pascal'],
  ['Heinrix', '海因里希', 'Henrix', 'Heindrix', 'HeinrixCompanion', 'InterrogatorCompanion', 'InterrogatorlCompanion'],
];
const aliasIdentity = new Map(namedAliases.flatMap(group =>
  group.map(alias => [normalize(alias), 'alias:' + normalize(group[0])])));

// The local original text identifies Heinrix in these openings, while the Blueprint has no speaker reference.
const verifiedOpenings = new Map([
  ['845556d944ba4c1cac79be2da0a639b5', 'heinrix'], // Interrogator companion dialogue
  ['41c3f47e96c14d7884aecfc5771a560a', 'heinrix'], // TalkWithoutHurry, first spoken line after narration
  ['5c5e00adcd2d4f5f88a88d1b0a2ada15', 'heinrix'], // CommorraghHeinrix
]);

export function inspectSearchFields(data, kind, fields, starts, number) {
  const found = new Set();
  function walk(value, parent = '') {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const entry of value) walk(entry, parent);
      return;
    }

    const type = typeName(value);
    const directDialog = type === 'StartDialog' ? value.m_Dialogue
      : type === 'CommandStartDialog' ? value.m_Dialog
      : type === 'EtudeBracketOverrideDialog' ? value.Dialog : undefined;
    const dialogId = blueprintId(directDialog);
    if (dialogId) {
      const owner = type === 'StartDialog' ? value.DialogueOwner
        : type === 'CommandStartDialog' ? value.Speaker : value.Unit;
      add(starts, dialogId, owner);
    }
    if (type && kind) found.add(type);
    for (const [key, child] of Object.entries(value)) {
      if (key.startsWith('$')) continue;
      const field = parent ? parent + '.' + key : key;
      if (kind) {
        found.add(key);
        if (parent) found.add(field);
      }
      walk(child, field);
    }
  }
  walk(data);
  if (kind) for (const term of found) add(fields, term, number);
}

export function writeSearchIndex(output, { catalog, nodes, names, fields, starts, chinese, english }) {
  const aliasesById = Object.create(null);
  const namesByAsset = new Map();
  const companions = new Set();
  const portraitUnits = new Map();
  const aliasesFor = asset => [...new Set([
    asset.label, chinese[asset.nameKey]?.Text, english[asset.nameKey]?.Text,
  ].filter(Boolean))];
  const canonical = new Map();
  for (const group of namedAliases) aliasesById[aliasIdentity.get(normalize(group[0]))] = [...group];
  for (const [id, asset] of Object.entries(names)) {
    if (asset.kind !== 'BlueprintUnit' && asset.kind !== 'BlueprintPortrait') continue;
    aliasesById[id] = aliasesFor(asset);
    if (asset.kind === 'BlueprintUnit') {
      const identity = aliasIdentity.get(normalize(asset.label))
        ?? aliasIdentity.get(normalize(english[asset.nameKey]?.Text))
        ?? aliasIdentity.get(normalize(chinese[asset.nameKey]?.Text));
      if (identity) {
        canonical.set(id, identity);
        aliasesById[identity].push(...aliasesById[id]);
      }
      if (asset.companion) companions.add(identity ?? id);
      add(namesByAsset, normalize(asset.label), id);
      if (asset.portrait) add(portraitUnits, asset.portrait, id);
    }
  }

  const pitAliases = new Map();
  const namedPitTargets = new Set(['glaito', 'eogunn', 'nuncius']);
  for (const [id, asset] of Object.entries(names)) {
    if (asset.kind !== 'BlueprintUnit') continue;
    const identity = canonical.get(id) ?? id;
    for (const name of aliasesById[id]) {
      const alias = normalize(name);
      if (asset.companion || namedPitTargets.has(alias)) add(pitAliases, alias, identity);
    }
  }

  function pitCompanions(entry) {
    const folder = entry.path.match(/\/(?:Chasm|Commorragh)\/Pit([A-Za-z]+)\/Pit\1_dialogue\.jbp$/i);
    if (!folder) return [];
    const token = normalize(folder[1]);
    const alternate = { dog: 'glaito', manipulus: 'eogunn' }[token];
    const fixed = aliasIdentity.get(token);
    if (fixed && companions.has(fixed)) return [fixed];
    const matches = pitAliases.get(alternate ?? token) ?? [];
    const preferred = {
      dog: 'glaitocybermastiffpetunit', manipulus: 'eoganncompanion', nuncius: 'manipulusnunciusskull',
    }[token] ?? token + 'companion';
    const identity = matches.find(id => normalize(names[id]?.label) === preferred) ?? matches[0];
    return identity ? [identity] : [];
  }


  function portraitAliases(id) {
    if (canonical.has(id)) return canonical.get(id);
    const users = portraitUnits.get(id) ?? [];
    if (!aliasesById[id]) return;
    const namedUsers = users.filter(unit => names[unit].nameKey);
    const distinct = new Set(namedUsers.map(unit => normalize(aliasesById[unit][1] ?? aliasesById[unit][0])));
    if (distinct.size === 1) {
      const identityFromUnit = namedUsers.map(unit => canonical.get(unit)).find(Boolean);
      if (identityFromUnit) return identityFromUnit;
      aliasesById['portrait:' + id] ??= [...new Set([...aliasesById[id], ...namedUsers.flatMap(unit => aliasesById[unit])])];
      const identity = 'portrait:' + id;
      if (namedUsers.some(unit => companions.has(unit))) companions.add(identity);
      return identity;
    }
    return id;
  }

  function ownerIdentity(evaluator) {
    const explicit = blueprintId(evaluator) ?? blueprintId(evaluator?.m_Companion)
      ?? blueprintId(evaluator?.m_Unit) ?? blueprintId(evaluator?.m_Blueprint);
    if (aliasesById[explicit]) return canonical.get(explicit) ?? explicit;
    if (typeName(evaluator ?? {}) === 'PlayerCharacter') {
      aliasesById.player ??= ['行商浪人', '主角', 'Rogue Trader', 'PlayerCharacter'];
      return 'player';
    }
    const sceneName = evaluator?.Spawner?.EntityNameInEditor;
    const sceneIdentity = aliasIdentity.get(normalize(sceneName));
    if (sceneIdentity) return sceneIdentity;
    const matching = namesByAsset.get(normalize(sceneName)) ?? [];
    if (matching.length === 1) return canonical.get(matching[0]) ?? matching[0];
    if (sceneName) {
      aliasesById['scene:' + sceneName] ??= [sceneName];
      return 'scene:' + sceneName;
    }
  }

  function openingSpeaker(dialogId) {
    function firstSpeaker(id, seen = new Set()) {
      if (seen.has(id)) return;
      const node = nodes[id];
      if (node?.kind !== 'Cue') return;
      if (!node.silent && node.key) {
        return node.speakerId && aliasesById[node.speakerId] ? canonical.get(node.speakerId) ?? node.speakerId : undefined;
      }
      if (node.edges.length === 1 && node.edges[0].field === 'Continue') {
        return firstSpeaker(node.edges[0].id, new Set([...seen, id]));
      }
    }

    const verified = verifiedOpenings.get(dialogId);
    if (verified) return aliasIdentity.get(verified);
    const speakers = nodes[dialogId].edges.map(edge => firstSpeaker(edge.id));
    const speaker = speakers[0];
    return speaker && speakers.every(identity => identity === speaker) ? speaker : undefined;
  }


  const nodeIds = Object.keys(nodes);
  const numbers = new Map(nodeIds.map((id, index) => [id, index]));
  const characterHits = new Map();
  const ownedDialogs = new Map();
  const openingDialogs = new Map();
  const companionTasks = new Map();
  const dialogNodes = catalog.map((entry, dialogNumber) => {
    const { id } = entry;
    const pit = pitCompanions(entry);
    for (const companion of pit) add(companionTasks, companion, dialogNumber);
    const owners = [...new Set((starts.get(id) ?? []).map(ownerIdentity).filter(Boolean))];
    if (!pit.length) for (const owner of owners) add(ownedDialogs, owner, dialogNumber);
    if (!pit.length && !owners.length) {
      const speaker = openingSpeaker(id);
      if (speaker) add(openingDialogs, speaker, dialogNumber);
    }
    const queue = [id];
    const visited = new Set(queue);
    for (const nodeId of queue) {
      const node = nodes[nodeId];
      for (const edge of node.edges) {
        if (!nodes[edge.id] || visited.has(edge.id)) continue;
        visited.add(edge.id);
        queue.push(edge.id);
      }
      if (node.kind !== 'Cue' || !node.key || node.silent) continue;
      const hits = new Map();
      if (node.speakerId && aliasesById[node.speakerId]) hits.set(canonical.get(node.speakerId) ?? node.speakerId, 1);
      if (node.portraitId) {
        const identity = portraitAliases(node.portraitId);
        if (identity) hits.set(identity, (hits.get(identity) ?? 0) | 2);
      }
      for (const [person, source] of hits) {
        add(characterHits, person, [dialogNumber, numbers.get(nodeId), source]);
      }
    }
    return queue.map(nodeId => numbers.get(nodeId));
  });
  const characters = [...new Set([...characterHits.keys(), ...ownedDialogs.keys(), ...openingDialogs.keys(), ...companionTasks.keys()])].map(id => ({
    names: [...new Set(aliasesById[id])], companion: companions.has(id),
    owned: ownedDialogs.get(id) ?? [], openings: openingDialogs.get(id) ?? [], tasks: companionTasks.get(id) ?? [], hits: characterHits.get(id) ?? [],
  }));
  function encodeOccurrences(numbers) {
    const segments = [];
    let start = numbers[0];
    let end = start;
    for (const number of numbers.slice(1)) {
      if (number === end + 1) {
        end = number;
        continue;
      }
      segments.push(start === end ? start.toString(36) : start.toString(36) + '-' + end.toString(36));
      start = end = number;
    }
    segments.push(start === end ? start.toString(36) : start.toString(36) + '-' + end.toString(36));
    return segments.join(',');
  }
  const compressedFields = Object.fromEntries([...fields].map(([term, numbers]) => [term, encodeOccurrences(numbers)]));
  const index = { nodeIds, fields: compressedFields, dialogNodes, characters };
  const json = JSON.stringify(JSON.stringify(index)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  fs.writeFileSync(path.join(path.dirname(output), 'dialog.search.js'), 'globalThis.RT_DIALOG_SEARCH = JSON.parse(' + json + ');\n');
  return { searchableFields: fields.size, characterIdentities: characters.length };
}
