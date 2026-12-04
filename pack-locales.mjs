import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { runInNewContext } from 'node:vm';

export function packLocale(directory, id, strings) {
  const payload = gzipSync(JSON.stringify(strings)).toString('base64');
  const script = 'globalThis.RT_DIALOG_LOCALE_PAYLOADS ??= Object.create(null);\n'
    + 'globalThis.RT_DIALOG_LOCALE_PAYLOADS[' + JSON.stringify(id) + '] = ' + JSON.stringify(payload) + ';\n';
  fs.writeFileSync(path.join(directory, id + '.packed.js'), script);
}

if (process.argv[2] === '--from-scripts') {
  const directory = process.argv[3] ?? 'locales';
  for (const file of fs.readdirSync(directory).filter(file => /^[a-z]{2}[A-Z]{2}\.js$/.test(file))) {
    const id = path.basename(file, '.js');
    const scope = {};
    runInNewContext(fs.readFileSync(path.join(directory, file), 'utf8'), scope);
    packLocale(directory, id, scope.RT_DIALOG_LOCALES[id]);
  }
}
