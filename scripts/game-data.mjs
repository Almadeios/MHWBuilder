import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileMaster, equalData, namespaceFor, validateMaster } from './lib/game-data.mjs';
import { requireEditableGame } from './lib/game-profiles.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const json = value => `${JSON.stringify(value, null, 2)}\n`;
export function loadMaster(directory = path.join(root, 'data/master')) {
    const config = readJson(path.join(directory, 'config.json'));
    const load = name => readJson(path.join(directory, name));
    const catalogs = {};
    for (const [kind, filename] of Object.entries(config.catalogs)) {
        if (path.basename(filename) !== filename || !filename.endsWith('.json')) { throw new Error(`Invalid catalog path: ${filename}`); }
        catalogs[kind] = load(filename);
    }
    return { config, catalogs, ids: load('ids.json'), compatibility: load('compatibility.json'),
        rules: load('charm-rules.json'), conditions: load('conditions.json'),
        defenseLevels: load('defense-levels.json'), internalBlacklist: load('internal-blacklist.json') };
}

export function outputChanges(outputs, directory) {
    return Object.entries(outputs).flatMap(([name, next]) => {
        const file = path.join(directory, name);
        const previous = fs.existsSync(file) ? readJson(file) : undefined;
        if (equalData(previous, next)) { return []; }
        if (previous === undefined || Array.isArray(next) || Array.isArray(previous)) {
            return [{ file: name, added: previous === undefined ? ['(new file)'] : [], changed: ['(list)'], removed: [] }];
        }
        return [{ file: name,
            added: Object.keys(next).filter(key => !(key in previous)),
            removed: Object.keys(previous).filter(key => !(key in next)),
            changed: Object.keys(next).filter(key => key in previous && !equalData(previous[key], next[key])) }];
    });
}

// Stage every file before replacing any of them. Restore originals if a replacement fails.
export function writeBatch(entries) {
    const staged = [];
    try {
        for (const [file, value] of entries) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            const temporary = `${file}.data-stage`;
            const original = fs.existsSync(file) ? fs.readFileSync(file) : null;
            const descriptor = fs.openSync(temporary, 'wx');
            staged.push({ file, temporary, original, applied: false });
            try { fs.writeFileSync(descriptor, json(value)); } finally { fs.closeSync(descriptor); }
        }
        for (const entry of staged) { fs.renameSync(entry.temporary, entry.file); entry.applied = true; }
    } catch (error) {
        for (const entry of staged.filter(item => item.applied)) {
            if (entry.original === null) { fs.unlinkSync(entry.file); } else { fs.writeFileSync(entry.file, entry.original); }
        }
        throw error;
    } finally {
        for (const entry of staged) { if (fs.existsSync(entry.temporary)) { fs.unlinkSync(entry.temporary); } }
    }
}

export function cloneRecord(master, { kind, from, name, expansion }) {
    const records = master.catalogs[kind];
    if (!records) { throw new Error(`Unknown catalog: ${kind}`); }
    const source = records.find(record => record.name === from);
    if (!source) { throw new Error(`Cannot find "${from}" in ${kind}`); }
    if (!name?.trim() || name.trim() !== name) { throw new Error('Supply a nonempty, trimmed --name'); }
    const ns = namespaceFor(kind);
    if (master.ids[ns][name] !== undefined || Object.entries(master.catalogs)
        .some(([type, items]) => namespaceFor(type) === ns && items.some(record => record.name === name))) {
        throw new Error(`Name "${name}" is already used or reserved`);
    }
    if (!master.config.expansions.includes(expansion || source.expansion)) { throw new Error('Unknown expansion; add it to config.json first'); }
    const ids = Object.values(master.ids[ns]).concat(Object.entries(master.catalogs)
        .filter(([type]) => namespaceFor(type) === ns).flatMap(([, items]) => items.map(record => record.id)));
    const record = { ...structuredClone(source), id: Math.max(0, ...ids) + 1, name, expansion: expansion || source.expansion };
    if (ns === 'skill') { record.mechanicsStatus = 'review-required'; }
    records.push(record);
    const validation = validateMaster(master);
    if (validation.errors.length) { records.pop(); throw new Error(validation.errors.join('\n')); }
    return record;
}

function main(args) {
    const command = args.shift() || 'validate';
    if (!['validate', 'preview', 'generate', 'check', 'clone', 'help'].includes(command)) { throw new Error(`Unknown command: ${command}`); }
    if (command === 'help') {
        console.log('Game defaults to MHW. Use --game mhw explicitly if needed; MHWA authoring is not enabled yet.');
        console.log('data:validate | data:preview | data:generate | data:check\ndata:clone -- --kind head --from "Hope Mask" --name "New Mask" [--expansion base]');
        return;
    }
    const options = {};
    // Some npm/PowerShell combinations strip option names but preserve their values.
    // Also support an explicit positional form: clone head "Hope Mask" "New Mask".
    if (command === 'clone' && args.length && !args[0].startsWith('--')) {
        if (args.length < 3 || args.length > 4) {
            throw new Error('Use: npm run data:clone -- head "Existing name" "New name" [expansion]');
        }
        [options.kind, options.from, options.name, options.expansion] = args.splice(0);
    }
    while (args.length) {
        const key = args.shift();
        if (!['--game', '--kind', '--from', '--name', '--expansion'].includes(key) || !args.length) { throw new Error(`Unknown or incomplete option: ${key}`); }
        options[key.slice(2)] = args.shift();
    }
    if (command !== 'clone' && Object.keys(options).some(key => key !== 'game')) { throw new Error('Catalog options are only supported by clone'); }
    const profile = requireEditableGame(options.game || 'mhw');
    const directory = path.join(root, profile.masterDirectory);
    const master = loadMaster(directory);
    const validation = validateMaster(master);
    for (const message of validation.warnings) { console.warn(`Warning: ${message}`); }
    if (validation.errors.length) { throw new Error(validation.errors.join('\n')); }
    if (command === 'clone') {
        const record = cloneRecord(master, options);
        writeBatch([[path.join(directory, master.config.catalogs[options.kind]), master.catalogs[options.kind]]]);
        console.log(`Created "${record.name}" (permanent ID ${record.id}) in data/master/${master.config.catalogs[options.kind]}.\nEdit its data, then run npm run data:preview. App files have not been changed.`);
        return;
    }
    const count = Object.values(master.catalogs).reduce((sum, records) => sum + records.length, 0);
    console.log(`Validated ${count} records in ${Object.keys(master.catalogs).length} catalogs.`);
    console.log(`Preserving ${Object.keys(master.compatibility.searchOverrides).length} documented legacy search/display differences.`);
    if (command === 'validate') { return; }
    const { outputs, ids } = compileMaster(master);
    const changes = outputChanges(outputs, path.join(root, profile.runtimeDirectory));
    for (const change of changes) {
        console.log(`${change.file}: +${change.added.length} added, ~${change.changed.length} changed, -${change.removed.length} removed`);
        for (const [label, names] of [['+', change.added], ['~', change.changed], ['-', change.removed]]) {
            names.slice(0, 10).forEach(name => console.log(`  ${label} ${name}`));
            if (names.length > 10) { console.log(`  ... ${names.length - 10} more`); }
        }
    }
    const registryChanged = !equalData(ids, master.ids);
    if (registryChanged) { console.log('data/master/ids.json: new permanent IDs will be reserved'); }
    if (!changes.length && !registryChanged) { console.log('Generated data is up to date.'); return; }
    if (command === 'check') { throw new Error('Generated data is stale. Review npm run data:preview, then run npm run data:generate.'); }
    if (command === 'preview') { console.log('Preview only; no files were written.'); return; }
    writeBatch([
        ...changes.map(change => [path.join(root, profile.runtimeDirectory, change.file), outputs[change.file]]),
        ...registryChanged ? [[path.join(directory, 'ids.json'), ids]] : []
    ]);
    console.log(`Generated ${changes.length} files. Existing unchanged files were left untouched.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try { main(process.argv.slice(2)); } catch (error) { console.error(`Game data error:\n${error.message}`); process.exitCode = 1; }
}
