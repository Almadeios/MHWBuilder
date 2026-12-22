import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { loadMaster, outputChanges, writeBatch } from './game-data.mjs';
import { compileMaster, namespaceFor } from './lib/game-data.mjs';
import { rejectDuplicateRecord } from './lib/editor-duplicates.mjs';
import { createImportTemplate, prepareExcelImport } from './lib/excel-import.mjs';
import { gameProfiles, getGameProfile, requireEditableGame } from './lib/game-profiles.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.join(root, 'scripts/editor');
const iconDirectory = path.join(root, 'public/images/icons');
const iconFiles = () => fs.readdirSync(iconDirectory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.png')).map(entry => entry.name).sort();
const token = randomBytes(32).toString('hex');
const port = 4190;
const origin = `http://127.0.0.1:${port}`;
const imports = new Map();
const revision = master => createHash('sha256').update(JSON.stringify(master)).digest('hex');
const send = (response, status, value) => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(value));
};
const readBody = async request => {
    let body = '';
    for await (const chunk of request) {
        body += chunk;
        if (Buffer.byteLength(body) > 4 * 1024 * 1024) { throw new Error('This edit is too large. Save a smaller batch.'); }
    }
    const edit = JSON.parse(body);
    const requestedGame = request.headers['x-editor-game'] || new URL(request.url, origin).searchParams.get('game') || 'mhw';
    if (edit.game !== undefined && edit.game !== requestedGame) { throw new Error('Game selection changed. Reload the editor.'); }
    return edit;
};

const server = http.createServer(async(request, response) => {
    try {
        if (request.headers.host !== `127.0.0.1:${port}` ||
            request.headers.origin && request.headers.origin !== origin) {
            send(response, 403, { error: 'Open the editor through its localhost address.' }); return;
        }
        const pathname = new URL(request.url, origin).pathname;
        const game = getGameProfile(request.headers['x-editor-game'] || new URL(request.url, origin).searchParams.get('game') || 'mhw');
        const masterDirectory = path.join(root, game.masterDirectory);
        if (pathname.startsWith('/api/') && pathname !== '/api/catalog') { requireEditableGame(game.id); }
        if (request.method === 'GET' && pathname === '/api/catalog') {
            if (game.status !== 'ready') {
                send(response, 200, { game, games: gameProfiles, token, master: null, capabilities: {} }); return;
            }
            requireEditableGame(game.id);
            const master = loadMaster(masterDirectory);
            const effectOptions = JSON.parse(fs.readFileSync(path.join(root, 'src/data/effect-options.json'), 'utf8'));
            send(response, 200, { game, games: gameProfiles, master, revision: revision(master), token, effectOptions,
                icons: iconFiles().map(file => file.slice(0, -4)), capabilities: { deleteEntry: true, deleteAllCatalogs: true, excelImport: true } }); return;
        }
        if (request.method === 'GET' && pathname === '/api/excel-template') {
            const query = new URL(request.url, origin).searchParams;
            const master = loadMaster(masterDirectory);
            const kind = query.get('kind');
            if (!Object.hasOwn(master.catalogs, kind)) { throw new Error('Choose a catalog category.'); }
            const buffer = await createImportTemplate(master, kind, Number(query.get('id')));
            response.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': 'attachment; filename="builder-import.xlsx"', 'Cache-Control': 'no-store' });
            response.end(Buffer.from(buffer)); return;
        }
        if (request.method === 'POST' && ['/api/excel-preview', '/api/excel-apply'].includes(pathname)) {
            if (request.headers['x-editor-token'] !== token) { send(response, 403, { error: 'Reload the editor and try again.' }); return; }
            const edit = await readBody(request);
            const current = loadMaster(masterDirectory);
            if (edit.revision !== revision(current)) { throw new Error('Data changed. Reload the editor and preview the Excel file again.'); }
            for (const [key, pending] of imports) { if (pending.expires < Date.now()) { imports.delete(key); } }
            if (pathname === '/api/excel-preview') {
                if (!Object.hasOwn(current.catalogs, edit.kind) || typeof edit.file !== 'string') { throw new Error('Choose a category and .xlsx file.'); }
                const prepared = await prepareExcelImport(current, edit.kind, Buffer.from(edit.file, 'base64'));
                if (edit.revision !== revision(loadMaster(masterDirectory))) { throw new Error('Data changed during import. Reload and try again.'); }
                const changes = outputChanges(prepared.outputs, path.join(root, game.runtimeDirectory));
                const importId = randomBytes(24).toString('hex');
                if (imports.size >= 10) { imports.delete(imports.keys().next().value); }
                imports.set(importId, { ...prepared, game: game.id, kind: edit.kind, revision: edit.revision, changes, expires: Date.now() + 15 * 60 * 1000 });
                send(response, 200, { importId, added: prepared.added, changes, warnings: prepared.warnings }); return;
            }
            const pending = imports.get(edit.importId);
            if (!pending || pending.game !== game.id || pending.revision !== edit.revision) { throw new Error('This preview expired. Import and preview the file again.'); }
            const { master, kind, outputs, ids, changes } = pending;
            writeBatch([
                [path.join(masterDirectory, master.config.catalogs[kind]), master.catalogs[kind]],
                [path.join(masterDirectory, 'config.json'), master.config],
                [path.join(masterDirectory, 'ids.json'), ids],
                ...changes.map(change => [path.join(root, game.runtimeDirectory, change.file), outputs[change.file]])
            ]);
            imports.delete(edit.importId);
            const saved = loadMaster(masterDirectory);
            send(response, 200, { master: saved, revision: revision(saved), added: pending.added, kind }); return;
        }
        if (request.method === 'POST' && ['/api/preview', '/api/save', '/api/delete'].includes(pathname)) {
            if (request.headers['x-editor-token'] !== token) { send(response, 403, { error: 'Reload the editor and try again.' }); return; }
            const edit = await readBody(request);
            const master = loadMaster(masterDirectory);
            if (edit.revision !== revision(master)) {
                send(response, 409, { error: 'Data changed outside this window. Copy your edits before reloading to avoid overwriting newer changes.' }); return;
            }
            const sources = [];
            let savedId = null;
            if (pathname === '/api/delete') {
                const records = Object.hasOwn(master.catalogs, edit.kind) && master.catalogs[edit.kind];
                if (!Array.isArray(records)) {
                    throw new Error('Choose a catalog entry to delete.');
                }
                const index = records.findIndex(record => record.id === edit.originalId);
                if (index < 0) { throw new Error('Cannot find this entry. Reload the editor.'); }
                const removed = records[index];
                const references = [];
                if (namespaceFor(edit.kind) === 'skill') {
                    for (const [catalog, entries] of Object.entries(master.catalogs)) {
                        for (const item of entries) {
                            const data = item.data;
                            const usesSkill = Array.isArray(data.skills) ? data.skills.some(skill => skill.name === removed.name) :
                                Object.hasOwn(data.skills || {}, removed.name);
                            if (usesSkill || data.setSkill?.includes(removed.name) || data.groupSkill?.includes(removed.name)) {
                                references.push(`${catalog}: ${item.name}`);
                            }
                        }
                    }
                    for (const [group, entries] of Object.entries(master.rules.groups)) {
                        if (entries.some(entry => entry.skill === removed.name)) { references.push(`Charm rules: group ${group}`); }
                    }
                }
                if (references.length) {
                    throw new Error(`Cannot delete "${removed.name}" yet. Remove it from these entries first:\n${references.join('\n')}`);
                }
                records.splice(index, 1);
                // Keep the permanent ID reserved so old builds cannot resolve to another item.
                const reserved = `${namespaceFor(edit.kind)}:${removed.name}`;
                if (!master.compatibility.reservedMissingNames.includes(reserved)) {
                    master.compatibility.reservedMissingNames.push(reserved);
                }
                delete master.compatibility.searchOverrides[removed.name];
                if (namespaceFor(edit.kind) === 'skill') {
                    delete master.compatibility.iconOverrides[removed.name];
                }
                if (namespaceFor(edit.kind) === 'equipment' && master.internalBlacklist.includes(removed.name)) {
                    master.internalBlacklist = master.internalBlacklist.filter(name => name !== removed.name);
                    sources.push([path.join(masterDirectory, 'internal-blacklist.json'), master.internalBlacklist]);
                }
                sources.push([path.join(masterDirectory, master.config.catalogs[edit.kind]), records],
                    [path.join(masterDirectory, 'compatibility.json'), master.compatibility]);
            } else if (edit.kind === 'charm-rules') {
                if (!edit.rules || typeof edit.rules !== 'object') { throw new Error('Missing charm rules.'); }
                master.rules = edit.rules;
                sources.push([path.join(masterDirectory, 'charm-rules.json'), master.rules]);
            } else {
                const records = Object.hasOwn(master.catalogs, edit.kind) && master.catalogs[edit.kind];
                if (!Array.isArray(records) || !edit.record || typeof edit.record !== 'object') { throw new Error('Choose a valid catalog and item.'); }
                const record = structuredClone(edit.record);
                const ns = namespaceFor(edit.kind);
                rejectDuplicateRecord(records, record, edit.originalId);
                if (edit.originalId === null) {
                    if (master.ids[ns][record.name] !== undefined) { throw new Error('That name is already in use. Give the new item a unique name.'); }
                    const used = Object.values(master.ids[ns]).concat(Object.entries(master.catalogs)
                        .filter(([kind]) => namespaceFor(kind) === ns).flatMap(([, items]) => items.map(item => item.id)));
                    record.id = Math.max(0, ...used) + 1;
                    if (ns === 'skill') { record.mechanicsStatus = 'review-required'; }
                    records.push(record);
                } else {
                    const index = records.findIndex(item => item.id === edit.originalId);
                    if (index < 0 || record.id !== edit.originalId) { throw new Error('Cannot find the original item. Reload this page.'); }
                    records[index] = record;
                }
                if (typeof record.expansion === 'string' && record.expansion.trim() && !master.config.expansions.includes(record.expansion)) {
                    master.config.expansions.push(record.expansion);
                    sources.push([path.join(masterDirectory, 'config.json'), master.config]);
                }
                // Only resolve legacy search overrides explicitly, never silently when editing unrelated fields.
                if (edit.resolveLegacy && master.compatibility.searchOverrides[record.name]) {
                    delete master.compatibility.searchOverrides[record.name];
                    sources.push([path.join(masterDirectory, 'compatibility.json'), master.compatibility]);
                }
                sources.push([path.join(masterDirectory, master.config.catalogs[edit.kind]), records]);
                savedId = record.id;
            }
            const { outputs, ids, warnings } = compileMaster(master);
            const changes = outputChanges(outputs, path.join(root, game.runtimeDirectory));
            if (pathname === '/api/preview') { send(response, 200, { changes, warnings }); return; }
            writeBatch([...sources, [path.join(masterDirectory, 'ids.json'), ids],
                ...changes.map(change => [path.join(root, game.runtimeDirectory, change.file), outputs[change.file]])]);
            const saved = loadMaster(masterDirectory);
            send(response, 200, { master: saved, revision: revision(saved), changes, warnings, savedId }); return;
        }
        if (request.method === 'GET' && pathname.startsWith('/skill-icons/')) {
            const file = decodeURIComponent(pathname.slice('/skill-icons/'.length));
            if (!iconFiles().includes(file)) { send(response, 404, { error: 'Icon not found' }); return; }
            response.writeHead(200, { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff' });
            response.end(fs.readFileSync(path.join(iconDirectory, file))); return;
        }
        const files = { '/': ['index.html', 'text/html'], '/editor.js': ['editor.js', 'text/javascript'],
            '/editor.css': ['editor.css', 'text/css'] };
        if (request.method === 'GET' && Object.hasOwn(files, pathname)) {
            const [file, type] = files[pathname];
            response.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'" });
            response.end(fs.readFileSync(path.join(assets, file))); return;
        }
        send(response, 404, { error: 'Not found' });
    } catch (error) { send(response, 400, { error: error.message }); }
});
server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. If the editor is running, open ${origin}.` : error.message);
    process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
    console.log(`\nMHW Game Data Editor\n${origin}\n\nKeep this terminal open. Press Ctrl+C to stop.\n`);
    if (!process.argv.includes('--no-open')) {
        const command = process.platform === 'win32' ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
        const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', origin] : [origin];
        execFile(command, args, { windowsHide: true }, () => {});
    }
});
