import { isDeepStrictEqual } from 'node:util';
import fs from 'node:fs';
const effectOptions = JSON.parse(fs.readFileSync(new URL('../../src/data/effect-options.json', import.meta.url), 'utf8'));

export const ARMOR_TYPES = ['head', 'chest', 'arms', 'waist', 'legs'];
export const WEAPON_TYPES = ['bow', 'charge blade', 'dual blades', 'great sword', 'gunlance', 'hammer',
    'heavy bowgun', 'hunting horn', 'insect glaive', 'lance', 'light bowgun', 'long sword', 'switch axe', 'sword & shield'];
export const CATALOG_TYPES = [...ARMOR_TYPES, 'talisman', 'decoration', 'skills', 'set-skills', 'group-skills', ...WEAPON_TYPES];
const ELEMENTS = ['fire', 'water', 'thunder', 'ice', 'dragon'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positiveInteger = value => Number.isInteger(value) && value > 0;
export const namespaceFor = kind => WEAPON_TYPES.includes(kind) ? 'weapon' :
    ARMOR_TYPES.includes(kind) || kind === 'talisman' ? 'equipment' : kind === 'decoration' ? 'decoration' : 'skill';
export const equalData = isDeepStrictEqual;

export function validateMaster(master) {
    const errors = [];
    const warnings = [];
    const fail = (where, message) => errors.push(`${where}: ${message}`);
    const { config, catalogs, ids, rules, compatibility } = master;
    if (config.schemaVersion !== 1) { fail('config.schemaVersion', 'only version 1 is supported'); }
    for (const key of ['expansions', 'ranks']) {
        if (!Array.isArray(config[key]) || !config[key].length || config[key].some(v => typeof v !== 'string' || !v.trim()) ||
            new Set(config[key]).size !== config[key].length) { fail(`config.${key}`, 'must contain unique, nonempty names'); }
    }
    for (const key of ['maxSlots', 'maxSlotSize', 'maxRarity']) {
        if (!positiveInteger(config.limits?.[key])) { fail(`config.limits.${key}`, 'must be a positive integer'); }
    }
    for (const kind of Object.keys(catalogs)) {
        if (!CATALOG_TYPES.includes(kind)) { fail(kind, 'unknown catalog type'); }
    }
    for (const kind of CATALOG_TYPES) {
        if (!Array.isArray(catalogs[kind])) { fail(kind, 'catalog must be an array'); } else if (catalogs[kind].some(record => !object(record) || !object(record.data))) {
            fail(kind, 'every record must be an object with a data object');
        }
    }
    if (errors.length) { return { errors, warnings }; }
    const all = Object.entries(catalogs).flatMap(([kind, records]) => records.map(record => ({ kind, record })));
    const names = new Map();
    const identities = new Map();
    for (const ns of ['equipment', 'skill', 'decoration', 'weapon']) {
        if (!object(ids[ns])) { fail(`ids.${ns}`, 'missing ID registry'); continue; }
        const used = new Set();
        for (const [name, id] of Object.entries(ids[ns])) {
            if (!positiveInteger(id) || used.has(id)) { fail(`ids.${ns}.${name}`, 'invalid or duplicate permanent ID'); }
            used.add(id);
        }
    }
    const regularSkills = new Map(catalogs.skills.map(record => [record.name, record.data?.levels?.length]));
    const setNames = new Set(catalogs['set-skills'].map(record => record.name));
    const groupNames = new Set(catalogs['group-skills'].map(record => record.name));
    const skillMap = (skills, where) => {
        if (!object(skills)) { fail(where, 'must be a skill-name to level object'); return; }
        for (const [name, level] of Object.entries(skills)) {
            if (!regularSkills.has(name)) { fail(where, `unknown skill "${name}"`); } else if (!positiveInteger(level) || level > regularSkills.get(name)) {
                fail(where, `${name} level must be between 1 and ${regularSkills.get(name)}`);
            }
        }
    };
    const slots = (value, where) => {
        if (!Array.isArray(value) || value.length > config.limits.maxSlots ||
            value.some(v => !positiveInteger(v) || v > config.limits.maxSlotSize)) {
            fail(where, `expected up to ${config.limits.maxSlots} slots, sizes 1–${config.limits.maxSlotSize}`);
        }
    };
    for (const { kind, record } of all) {
        const where = `${kind} / ${record?.name || '(unnamed)'}`;
        if (!object(record) || !object(record.data)) { fail(where, 'record and data must be objects'); continue; }
        const { id, name, expansion, data } = record;
        const ns = namespaceFor(kind);
        if (data.effects !== undefined) {
            const count = kind === 'group-skills' ? 1 : data.levels?.length;
            if (ns !== 'skill' || !Array.isArray(data.effects)) {
                fail(where, 'effects must be an array on a skill or bonus');
            } else {
                data.effects.forEach((effect, index) => {
                    if (effect?.field?.startsWith('defense_') || effect?.field?.startsWith('resistance_')) {
                        if (effect.condition !== 'always') { fail(where, 'defense and resistance effects must be unconditional'); }
                    }
                    if (!object(effect) || !Object.hasOwn(effectOptions.fields, effect.field) ||
                        !Object.hasOwn(effectOptions.conditions, effect.condition) ||
                        !Array.isArray(effect.values) || effect.values.length !== count ||
                        effect.values.some(value => !Number.isFinite(value)) ||
                        effect.element !== undefined && !['Any', 'Fire', 'Water', 'Thunder', 'Ice', 'Dragon'].includes(effect.element)) {
                        fail(where, `effect ${index + 1}: choose a supported effect and condition, with one numeric amount per level`);
                    }
                });
            }
        }
        if (ns === 'skill') {
            if (!['legacy', 'review-required', 'implemented'].includes(record.mechanicsStatus)) {
                fail(where, 'mechanicsStatus must be legacy, review-required or implemented');
            } else if (record.mechanicsStatus === 'review-required' && data.effects === undefined) {
                warnings.push(`${where}: search metadata is available; effects need implementation/review in the app`);
            }
        }
        if (typeof name !== 'string' || !name.trim() || name.trim() !== name) { fail(where, 'name must be nonempty and trimmed'); }
        const nameKey = `${ns}:${name}`;
        if (names.has(nameKey)) { fail(where, `duplicate name in ${ns}`); }
        names.set(nameKey, true);
        if (!positiveInteger(id)) { fail(where, 'id must be a positive integer'); }
        const identity = `${ns}:${id}`;
        if (identities.has(identity)) { fail(where, `duplicate permanent ID ${identity}`); }
        identities.set(identity, name);
        const registeredName = Object.keys(ids[ns] || {}).find(key => ids[ns][key] === id);
        if (registeredName && registeredName !== name) {
            fail(where, `ID ${id} belongs to "${registeredName}"; renames require a saved-data migration`);
        }
        if (ids[ns]?.[name] !== undefined && ids[ns][name] !== id) { fail(where, 'cannot change an existing permanent ID'); }
        if (!(config.expansions || []).includes(expansion)) { fail(where, `unknown expansion "${expansion}"`); }
        if (data.rarity !== undefined && (!positiveInteger(data.rarity) || data.rarity > config.limits.maxRarity)) {
            fail(where, `rarity must be between 1 and ${config.limits.maxRarity}`);
        }
        if (kind === 'skills') {
            if (!Array.isArray(data.levels) || !data.levels.length || data.levels.some(v => typeof v !== 'string' || !v.trim())) {
                fail(where, 'levels must contain a description for every skill level');
            }
            if (!['armor', 'weapon'].includes(data.type)) { fail(where, 'skill type must be armor or weapon'); }
            if (typeof data.icon !== 'string' || !data.icon) { fail(where, 'missing icon'); }
        } else if (kind === 'set-skills' || kind === 'group-skills') {
            if (typeof data.skill !== 'string' || !data.skill) { fail(where, 'missing bonus effect name'); }
            if (kind === 'set-skills') {
                if (!Array.isArray(data.levels) || !data.levels.length || !Array.isArray(data.piecesPerLevel) ||
                    data.piecesPerLevel.length !== data.levels.length ||
                    data.piecesPerLevel.some((v, i, values) => !positiveInteger(v) || i > 0 && v <= values[i - 1])) {
                    fail(where, 'one increasing positive piece threshold is required per level');
                }
                if (data.piecesPerLevel?.some((v, i) => v !== (i + 1) * 2)) {
                    warnings.push(`${where}: current optimizer assumes set thresholds 2/4; runtime work required`);
                }
            } else if (!positiveInteger(data.pieces)) { fail(where, 'pieces must be a positive integer'); } else if (data.pieces !== 3) { warnings.push(`${where}: current optimizer assumes group threshold 3`); }
        } else {
            if (WEAPON_TYPES.includes(kind)) {
                if (!Array.isArray(data.skills) || data.skills.some(s => !object(s))) { fail(where, 'weapon skills must be name/level entries'); } else {
                    if (new Set(data.skills.map(s => s.name)).size !== data.skills.length) { fail(where, 'duplicate weapon skill'); }
                    skillMap(Object.fromEntries(data.skills.map(s => [s.name, s.level])), where);
                }
                slots(data.slots, where);
                if (!Number.isFinite(data.attack) || data.attack < 0 || !Number.isFinite(data.affinity)) {
                    fail(where, 'attack and affinity must be numeric; attack cannot be negative');
                }
            } else { skillMap(data.skills, where); }
            if (ARMOR_TYPES.includes(kind)) {
                slots(data.slots, where);
                if (!config.ranks.includes(data.rank)) { fail(where, `unknown rank "${data.rank}"`); }
                for (const element of ELEMENTS) {
                    if (!Number.isInteger(data[`${element}Resistance`])) { fail(where, `missing or invalid ${element}Resistance`); }
                }
                for (const [field, known] of [['setSkill', setNames], ['groupSkill', groupNames]]) {
                    if (!Array.isArray(data[field]) || data[field].some(name => !known.has(name))) { fail(where, `unknown or invalid ${field}`); }
                }
                if (data.rank === 'master') { warnings.push(`${where}: master rank is stored, but the app currently searches high rank`); }
            }
            if (ARMOR_TYPES.includes(kind) || WEAPON_TYPES.includes(kind)) {
                if (!Number.isFinite(data.defense) || data.defense < 0) { fail(where, 'defense must be a nonnegative number'); }
            }
            if (kind === 'decoration') {
                if (!['armor', 'weapon'].includes(data.type)) { fail(where, 'decoration type must be armor or weapon'); }
                if (!positiveInteger(data.slot) || data.slot > config.limits.maxSlotSize) { fail(where, 'invalid decoration slot size'); }
            } else if (data.type !== kind) { fail(where, `type must be "${kind}"`); }
            if (kind === 'talisman' && (data.slots !== undefined || data.weaponSlots !== undefined)) {
                slots(data.slots || [], where); slots(data.weaponSlots || [], where);
            }
        }
    }
    for (const [ns, entries] of Object.entries(ids)) {
        for (const name of Object.keys(entries)) {
            const key = `${ns}:${name}`;
            if (!names.has(key) && !compatibility.reservedMissingNames.includes(key)) {
                fail(`ids.${ns}.${name}`, 'published records cannot be deleted; hide equipment with internal-blacklist.json instead');
            }
        }
    }
    for (const [name, overrides] of Object.entries(compatibility.searchOverrides || {})) {
        if (!names.has(`equipment:${name}`)) { fail('compatibility', `override references missing armor "${name}"`); }
        for (const [field, value] of Object.entries(overrides)) {
            if (!['defense', ...ELEMENTS.map(e => `${e}Resistance`)].includes(field) || !Number.isFinite(value)) {
                fail(`compatibility / ${name}`, `unsupported override ${field}`);
            }
        }
    }
    if (!Array.isArray(master.conditions) || master.conditions.some(condition => !object(condition) ||
        typeof condition.id !== 'string' || !condition.id || typeof condition.displayLabel !== 'string' ||
        typeof condition.default !== 'boolean') ||
        new Set(master.conditions.map(condition => condition.id)).size !== master.conditions.length) {
        fail('conditions', 'conditions need unique IDs, labels and boolean defaults');
    }
    if (!Array.isArray(master.internalBlacklist) || master.internalBlacklist.some(name => !names.has(`equipment:${name}`))) {
        fail('internal-blacklist', 'entries must reference known equipment');
    }
    if (!object(master.defenseLevels) || Object.values(master.defenseLevels).some(value => !Number.isInteger(value) || value < 0)) {
        fail('defense-levels', 'values must be nonnegative integers');
    }
    if (!object(rules.groups) || !Array.isArray(rules.templates)) { fail('charm-rules', 'groups and templates are required'); } else {
        for (const [group, entries] of Object.entries(rules.groups)) {
            if (!Array.isArray(entries)) { fail(`charm group ${group}`, 'must be an array'); continue; }
            for (const entry of entries) {
                if (!object(entry)) { fail(`charm group ${group}`, 'expected skill/maxLevel object'); continue; }
                skillMap({ [entry.skill]: entry.maxLevel }, `charm group ${group}`);
            }
        }
        rules.templates.forEach((template, index) => {
            const where = `charm template ${index + 1}`;
            if (!Array.isArray(template.skillGroups) || template.skillGroups.some(group => !rules.groups[group])) {
                fail(where, 'references an unknown skill group');
            }
            if (typeof template.rarity !== 'string' || !(/^RARE\[\d+\]$/).test(template.rarity)) { fail(where, 'invalid rarity label'); }
            if (!Array.isArray(template.slotCombos) || template.slotCombos.some(combo => !Array.isArray(combo) ||
                combo.length > config.limits.maxSlots || combo.some(slot => slot !== 0 &&
                    !(positiveInteger(slot) && slot <= config.limits.maxSlotSize) &&
                    !(typeof slot === 'string' && (/^W[1-4]$/).test(slot))))) { fail(where, 'invalid slot combination'); }
        });
    }
    return { errors, warnings };
}

const ordered = (entries, order = []) => {
    const map = new Map(entries);
    const result = {};
    for (const name of order) { if (map.has(name)) { result[name] = map.get(name); map.delete(name); } }
    for (const [name, value] of map) { result[name] = value; }
    return result;
};

export function compileMaster(master) {
    const validation = validateMaster(master);
    if (validation.errors.length) { throw new Error(validation.errors.join('\n')); }
    const { catalogs, compatibility } = master;
    const outputs = {};
    outputs['skill-effects.json'] = Object.fromEntries(['skills', 'set-skills', 'group-skills'].flatMap(kind =>
        catalogs[kind].filter(record => Array.isArray(record.data.effects)).map(record => [record.name, {
            kind, skill: record.data.skill || record.name,
            thresholds: kind === 'set-skills' ? record.data.piecesPerLevel : kind === 'group-skills' ? [record.data.pieces] : [],
            effects: record.data.effects
        }])));
    const ids = structuredClone(master.ids);
    const output = (path, entries) => { outputs[path] = ordered(entries, compatibility.outputOrder[path]); };
    const armor = ARMOR_TYPES.flatMap(kind => catalogs[kind]);
    for (const [kind, records] of Object.entries(catalogs)) {
        const detailed = [];
        const compact = [];
        const weapon = WEAPON_TYPES.includes(kind);
        for (const record of records) {
            const { name, id } = record;
            ids[namespaceFor(kind)][name] = id;
            const data = structuredClone(record.data);
            let value;
            if (ARMOR_TYPES.includes(kind)) {
                const search = { ...data, ...compatibility.searchOverrides[name] };
                value = [search.type, search.skills, search.groupSkill, search.slots, search.defense,
                    ELEMENTS.map(e => search[`${e}Resistance`]), search.rank, search.setSkill];
            } else if (kind === 'talisman') {
                value = [data.type, data.skills];
                if (data.slots || data.weaponSlots) {
                    value = [data.type, data.skills, [], data.slots || [], 0, [0, 0, 0, 0, 0],
                        data.rank || 'high', [], data.weaponSlots || []];
                }
            } else if (kind === 'decoration') { value = [data.type, data.skills, data.slot]; } else if (kind === 'skills') { value = data.levels.length; } else if (kind === 'set-skills' || kind === 'group-skills') {
                const field = kind === 'set-skills' ? 'setSkill' : 'groupSkill';
                const omitted = compatibility.omittedArmorLinks[name] || [];
                data.armor = armor.filter(item => item.data[field].includes(name) && !omitted.includes(item.name)).map(item => item.name);
                // Preserve existing list order for a neutral migration.
                data.armor.sort((a, b) => {
                    const order = compatibility.outputOrder[`armor-links/${name}`] || [];
                    const left = order.indexOf(a); const right = order.indexOf(b);
                    return (left < 0 ? Infinity : left) - (right < 0 ? Infinity : right);
                });
                value = kind === 'set-skills' ? [data.skill, data.levels.length, data.piecesPerLevel] : [data.skill, 1, data.pieces];
            } else if (weapon) {
                value = [data.type, Object.fromEntries(data.skills.map(s => [s.name, s.level])), data.slots, data.defense, data.rarity];
            }
            detailed.push([name, data]); compact.push([name, value]);
        }
        const detailPath = `detailed/${weapon ? 'weapons/' : ''}${kind}.json`;
        output(`compact/${kind}.json`, compact);
        output(detailPath, detailed);
        if (weapon) { outputs[detailPath] = Object.entries(outputs[detailPath]).map(([name, data]) => ({ ...data, name })); }
    }
    for (const [ns, file] of [['equipment', 'armor'], ['skill', 'skill'], ['decoration', 'deco']]) {
        outputs[`ids/${file}-ids.json`] = ids[ns];
    }
    outputs['compact/armor-skills.json'] = Object.keys(ordered(catalogs.skills
        .filter(r => r.data.type === 'armor' && !compatibility.unlistedArmorSkills.includes(r.name)).map(r => [r.name, true]),
    compatibility.outputOrder['compact/armor-skills.json']));
    output('compact/set-map.json', [...catalogs['set-skills'], ...catalogs['group-skills']].map(r => [r.name, r.data.skill]));
    output('skills/skill-icon-map.json', Object.entries({ ...Object.fromEntries(catalogs.skills
        .filter(r => !compatibility.omittedIcons.includes(r.name)).map(r => [r.name, r.data.icon])), ...compatibility.iconOverrides }));
    outputs['talisman-generator/rules.json'] = master.rules;
    outputs['conditions.json'] = master.conditions;
    outputs['compact/defense-levels.json'] = master.defenseLevels;
    outputs['internal-blacklist.json'] = master.internalBlacklist;
    return { outputs, ids, warnings: validation.warnings };
}
