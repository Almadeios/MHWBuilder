import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloneRecord, loadMaster, outputChanges, readJson, writeBatch } from './game-data.mjs';
import { compileMaster, validateMaster } from './lib/game-data.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const original = loadMaster();
const fresh = () => structuredClone(original);
const errors = master => validateMaster(master).errors.join('\n');

test('migration reproduces every owned runtime file without data changes', () => {
    assert.deepEqual(validateMaster(original).errors, []);
    const { outputs } = compileMaster(original);
    assert.ok(Object.keys(outputs).length >= 50);
    for (const [name, generated] of Object.entries(outputs)) {
        assert.deepEqual(generated, readJson(path.join(root, 'src/data', name)), name);
    }
    assert.deepEqual(outputChanges(outputs, path.join(root, 'src/data')), []);
});

test('cloning armor allocates an ID, updates both formats and derives bonus membership', () => {
    const master = fresh();
    const source = master.catalogs.head.find(record => record.data.setSkill.length);
    const created = cloneRecord(master, { kind: 'head', from: source.name, name: 'Pipeline Test Helm' });
    created.data.skills = { 'Dragon Resistance': 3 };
    created.data.dragonResistance = 7;
    const { outputs, ids } = compileMaster(master);
    const compact = outputs['compact/head.json'][created.name];
    assert.equal(compact[5][4], 7);
    assert.deepEqual(compact[1], { 'Dragon Resistance': 3 });
    assert.equal(outputs['detailed/head.json'][created.name].dragonResistance, 7);
    assert.equal(outputs['ids/armor-ids.json'][created.name], created.id);
    assert.ok(outputs['detailed/set-skills.json'][source.data.setSkill[0]].armor.includes(created.name));
    assert.deepEqual(Object.entries(original.ids.equipment), Object.entries(ids.equipment).slice(0, Object.keys(original.ids.equipment).length));
    assert.equal(original.catalogs.head.some(record => record.name === created.name), false);
});

test('new skills update search levels, display data, icons and permanent IDs', () => {
    const master = fresh();
    const skill = cloneRecord(master, { kind: 'skills', from: 'Fire Resistance', name: 'Pipeline Skill' });
    skill.data.levels = ['First effect', 'Second effect'];
    const { outputs } = compileMaster(master);
    assert.equal(outputs['compact/skills.json'][skill.name], 2);
    assert.deepEqual(outputs['detailed/skills.json'][skill.name].levels, skill.data.levels);
    assert.ok(outputs['compact/armor-skills.json'].includes(skill.name));
    assert.equal(outputs['skills/skill-icon-map.json'][skill.name], skill.data.icon);
    assert.equal(outputs['ids/skill-ids.json'][skill.name], skill.id);
});

test('weapons, decorations and charms compile from one record', () => {
    const master = fresh();
    const weapon = cloneRecord(master, { kind: 'long sword', from: 'Hope Edge I', name: 'Pipeline Blade' });
    weapon.data.skills = [{ name: 'Attack Boost', level: 2 }];
    const charm = cloneRecord(master, { kind: 'talisman', from: master.catalogs.talisman[0].name, name: 'Pipeline Charm' });
    charm.data.slots = [2]; charm.data.weaponSlots = [1];
    const deco = cloneRecord(master, { kind: 'decoration', from: 'Adapt Jewel 1', name: 'Pipeline Jewel' });
    deco.data.skills = { 'Dragon Resistance': 2 };
    const { outputs } = compileMaster(master);
    assert.deepEqual(outputs['compact/long sword.json'][weapon.name][1], { 'Attack Boost': 2 });
    assert.ok(outputs['detailed/weapons/long sword.json'].some(item => item.name === weapon.name));
    assert.deepEqual(outputs['compact/talisman.json'][charm.name][8], [1]);
    assert.deepEqual(outputs['compact/decoration.json'][deco.name][1], { 'Dragon Resistance': 2 });
});

test('duplicate IDs, duplicate names and published renames/deletions are rejected', () => {
    for (const mutate of [
        master => { master.catalogs.head[1].id = master.catalogs.head[0].id; },
        master => { master.catalogs.head[1].name = master.catalogs.head[0].name; },
        master => { master.catalogs.head[0].name = 'Unexpected rename'; },
        master => { master.catalogs.head.shift(); }
    ]) {
        const master = fresh(); mutate(master);
        assert.notEqual(errors(master), '');
        assert.throws(() => compileMaster(master));
    }
});

test('bad references and impossible stat shapes fail with the item name', () => {
    for (const mutate of [
        record => { record.data.skills = { 'Typo Skill': 1 }; },
        record => { record.data.skills = { 'Fire Resistance': 4 }; },
        record => { delete record.data.dragonResistance; },
        record => { record.data.slots = [0, 9]; },
        record => { record.data.setSkill = ['Missing Bonus']; },
        record => { record.expansion = 'not-registered'; }
    ]) {
        const master = fresh(); mutate(master.catalogs.head[0]);
        assert.ok(errors(master).includes(master.catalogs.head[0].name));
    }
    const broken = fresh(); broken.catalogs.head[0] = null;
    assert.match(errors(broken), /every record must be an object/);
});

test('charm rule references and levels are validated', () => {
    const master = fresh();
    master.rules.templates[0].skillGroups.push('missing');
    master.rules.groups['1'][0].maxLevel = 999;
    assert.match(errors(master), /unknown skill group/);
    assert.match(errors(master), /level must be between/);
});

test('expansion metadata is accepted while unsupported runtime mechanics are flagged', () => {
    const master = fresh(); master.config.expansions.push('test-expansion');
    const created = cloneRecord(master, { kind: 'head', from: master.catalogs.head[0].name,
        name: 'Expansion Helm', expansion: 'test-expansion' });
    created.data.rank = 'master';
    master.catalogs['set-skills'][0].data.piecesPerLevel = [3, 5];
    const validation = validateMaster(master);
    assert.deepEqual(validation.errors, []);
    assert.ok(validation.warnings.some(message => message.includes('master rank')));
    assert.ok(validation.warnings.some(message => message.includes('thresholds')));
});

test('preview detects added/edited/deleted output records without writing', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mhw-data-test-'));
    try {
        const file = path.join(directory, 'data.json');
        fs.writeFileSync(file, '{"old":1,"edit":1}\n');
        const before = fs.readFileSync(file);
        const changes = outputChanges({ 'data.json': { edit: 2, added: 3 } }, directory);
        assert.deepEqual(changes[0], { file: 'data.json', added: ['added'], removed: ['old'], changed: ['edit'] });
        assert.deepEqual(fs.readFileSync(file), before);
        writeBatch([[file, { edit: 2, added: 3 }]]);
        assert.deepEqual(outputChanges({ 'data.json': { edit: 2, added: 3 } }, directory), []);
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a staging failure leaves every original output untouched', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mhw-data-test-'));
    try {
        const one = path.join(directory, 'one.json'); const two = path.join(directory, 'two.json');
        fs.writeFileSync(one, '{"original":true}');
        fs.writeFileSync(`${two}.data-stage`, 'other process');
        assert.throws(() => writeBatch([[one, { changed: true }], [two, {}]]));
        assert.deepEqual(readJson(one), { original: true });
        assert.equal(fs.existsSync(`${one}.data-stage`), false);
        assert.equal(fs.readFileSync(`${two}.data-stage`, 'utf8'), 'other process');
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
