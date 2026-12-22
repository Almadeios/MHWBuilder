const $ = selector => document.querySelector(selector);
const armorTypes = ['head', 'chest', 'arms', 'waist', 'legs'];
const basicTypes = [...armorTypes, 'talisman', 'decoration', 'skills', 'set-skills', 'group-skills'];
const labels = { head: 'Armor · Head', chest: 'Armor · Chest', arms: 'Armor · Arms', waist: 'Armor · Waist', legs: 'Armor · Legs',
    talisman: 'Charms', decoration: 'Decorations', skills: 'Skills', 'set-skills': 'Set bonuses', 'group-skills': 'Group bonuses',
    'charm-rules': 'Charm generation rules' };
let master;
let revision;
let token;
let kind = 'head';
let draft;
let originalId = null;
let dirty = false;
let busy = false;
let ruleGroup = '1';
let ruleTemplate = 0;
let resolveLegacy = false;
let effectOptions;
let skillIcons = [];
let canImportExcel = false;
let pendingExcel = null;
let editorGame = 'mhw';
let canDeleteEntry = false;
const restartEditorMessage = 'The editor server needs a restart to delete entries. In its terminal press Ctrl+C, run npm run data:editor again, then refresh this page. The entry has not been deleted.';

const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) { node.textContent = text; }
    if (className) { node.className = className; }
    return node;
};
const copy = value => structuredClone(value);
const titleCase = text => text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
const mark = () => { dirty = true; $('#dirty').textContent = 'Unsaved changes'; };
const message = (text, error = false) => {
    $('#message').hidden = !text;
    $('#message').textContent = text;
    $('#message').className = error ? 'error' : '';
};
const button = (text, action, className) => {
    const node = el('button', text, className); node.type = 'button'; node.addEventListener('click', action); return node;
};
const section = (title, help) => {
    const node = el('section', undefined, 'card'); node.append(el('h3', title));
    if (help) { node.append(el('p', help, 'help')); }
    $('#form').append(node); return node;
};
let inputId = 0;
function field(parent, label, value, update, options = {}) {
    const wrapper = el('div', undefined, `field${options.wide ? ' wide' : ''}`);
    const id = `field-${++inputId}`;
    const caption = el('label', label); caption.htmlFor = id;
    const input = document.createElement(options.choices ? 'select' : options.multiline ? 'textarea' : 'input');
    input.id = id;
    if (options.choices) {
        options.choices.forEach(choice => {
            const [key, text] = Array.isArray(choice) ? choice : [choice, titleCase(String(choice))];
            const item = el('option', text); item.value = key; input.append(item);
        });
    } else if (!options.multiline) {
        input.type = options.number ? 'number' : 'text';
        if (options.number) { input.step = options.step || '1'; }
    }
    if (options.min !== undefined) { input.min = options.min; }
    if (options.max !== undefined) { input.max = options.max; }
    if (options.list) { input.setAttribute('list', options.list); }
    input.value = value ?? '';
    input.disabled = Boolean(options.disabled);
    input.addEventListener(options.choices ? 'change' : 'input', () => {
        update(options.number ? input.value === '' ? '' : Number(input.value) : input.value); mark();
    });
    wrapper.append(caption, input); parent.append(wrapper); return input;
}
const dataField = (parent, key, options = {}) => field(parent, options.label || titleCase(key), draft.data[key],
    value => { draft.data[key] = value; }, options);
function slotsEditor(parent, key, label) {
    const grid = el('div', undefined, 'grid');
    const data = draft.data;
    const current = [...draft.data[key] || []];
    for (let index = 0; index < master.config.limits.maxSlots; index++) {
        field(grid, `${label} ${index + 1}`, current[index] || 0, value => {
            current[index] = Number(value); data[key] = current.filter(v => v > 0);
        }, { choices: [[0, 'No slot'], ...Array.from({ length: master.config.limits.maxSlotSize }, (_, i) => [i + 1, `Level ${i + 1}`])] });
    }
    parent.append(grid);
}
function skillRows(parent, rows, update, { nameKey = 'name', levelKey = 'level' } = {}) {
    rows.forEach((row, index) => {
        const line = el('div', undefined, 'row');
        const name = el('input'); name.value = row[nameKey]; name.setAttribute('list', 'skill-options');
        name.className = 'grow'; name.setAttribute('aria-label', `Skill ${index + 1}`);
        name.addEventListener('change', () => {
            if (rows.some((other, otherIndex) => otherIndex !== index && other[nameKey] === name.value)) {
                message('That skill is already on this item. Adjust its existing level instead.', true);
                name.value = rows[index][nameKey]; return;
            }
            rows[index][nameKey] = name.value; update(rows); mark();
        });
        const level = el('input'); level.type = 'number'; level.min = 1; level.value = row[levelKey];
        level.className = 'level'; level.setAttribute('aria-label', `Level for skill ${index + 1}`);
        level.addEventListener('input', () => { rows[index][levelKey] = Number(level.value); update(rows); mark(); });
        line.append(name, level, button('Remove', () => { rows.splice(index, 1); update(rows); mark(); renderForm(); }, 'remove'));
        parent.append(line);
    });
    parent.append(button('+ Add skill', () => {
        const unused = master.catalogs.skills.find(skill => !rows.some(row => row[nameKey] === skill.name));
        if (!unused) { return; }
        rows.push({ [nameKey]: unused.name, [levelKey]: 1 }); update(rows); mark(); renderForm();
    }, 'subtle'));
}
function bonusRows(parent, key, source, label) {
    const values = draft.data[key] || [];
    values.forEach((value, index) => {
        const row = el('div', undefined, 'row');
        const select = el('select'); select.setAttribute('aria-label', `${label} ${index + 1}`);
        master.catalogs[source].forEach(record => { const option = el('option', record.name); option.value = record.name; select.append(option); });
        select.value = value;
        select.addEventListener('change', () => { draft.data[key][index] = select.value; mark(); });
        row.append(select, button('Remove', () => { draft.data[key].splice(index, 1); mark(); renderForm(); }, 'remove')); parent.append(row);
    });
    parent.append(button(`+ Add ${label.toLowerCase()}`, () => {
        const unused = master.catalogs[source].find(record => !values.includes(record.name));
        if (unused) { draft.data[key] = [...values, unused.name]; mark(); renderForm(); }
    }, 'subtle'));
}
function renderList() {
    const container = $('#entries'); container.replaceChildren();
    if (kind === 'charm-rules') {
        $('#count').textContent = 'Groups and legal charm templates'; $('#new').disabled = true;
        container.append(el('p', 'Choose skill groups and slot combinations using the forms on the right.', 'help')); return;
    }
    $('#new').disabled = false;
    const query = $('#search').value.toLowerCase();
    const records = master.catalogs[kind].filter(record => record.name.toLowerCase().includes(query));
    $('#count').textContent = `${records.length} entries`;
    records.forEach(record => {
        const item = button(record.name, () => selectRecord(record), `entry${originalId === record.id ? ' active' : ''}`);
        item.append(el('small', [record.data.rank, record.expansion, record.data.rarity ? `Rarity ${record.data.rarity}` : ''].filter(Boolean).join(' · ')));
        container.append(item);
    });
    if (!records.length) { container.append(el('p', 'No matching entries.', 'empty')); }
}
function canDiscard() { return !busy && (!dirty || window.confirm('Discard unsaved changes?')); }
function selectRecord(record) {
    if (!canDiscard()) { return; }
    draft = copy(record); originalId = record.id; dirty = false; resolveLegacy = false;
    message(''); renderList(); renderForm();
}
function freshRecord() {
    const data = { type: kind, rarity: 1, skills: {} };
    if (armorTypes.includes(kind)) {
        Object.assign(data, { rank: 'high', defense: 0, description: '', slots: [], setSkill: [], groupSkill: [],
            fireResistance: 0, waterResistance: 0, thunderResistance: 0, iceResistance: 0, dragonResistance: 0 });
    } else if (kind === 'talisman') { data.effect = ''; }
    else if (kind === 'decoration') { Object.assign(data, { type: 'armor', slot: 1, description: '' }); }
    else if (kind === 'skills') { return { name: '', expansion: 'base', mechanicsStatus: 'review-required',
        data: { type: 'armor', icon: 'defense', description: '', levels: [''] } }; }
    else if (kind === 'set-skills') { return { name: '', expansion: 'base', mechanicsStatus: 'review-required',
        data: { skill: '', description: '', levels: [''], piecesPerLevel: [2] } }; }
    else if (kind === 'group-skills') { return { name: '', expansion: 'base', mechanicsStatus: 'review-required',
        data: { skill: '', description: '', effect: '', pieces: 3 } }; }
    else { Object.assign(data, { attack: 0, defense: 0, affinity: 0, slots: [], skills: [], elemental: [],
        sharpness: [0, 0, 0, 0, 0, 0], materials: [] }); }
    return { name: '', expansion: 'base', data };
}
function newRecord(duplicate = false) {
    if (!master || kind === 'charm-rules' || !canDiscard()) { return; }
    draft = duplicate ? { ...copy(draft), name: `${draft.name} Copy` } : freshRecord();
    delete draft.id;
    if (draft.mechanicsStatus) { draft.mechanicsStatus = 'review-required'; }
    originalId = null; resolveLegacy = false; mark(); message(''); renderList(); renderForm();
    $('#form input').focus();
}
function recursiveFields(parent, value, update, label) {
    if (Array.isArray(value)) {
        const group = el('div', undefined, 'template'); group.append(el('h3', label));
        value.forEach((child, index) => {
            const row = el('div');
            recursiveFields(row, child, next => { value[index] = next; update(value); }, `Entry ${index + 1}`);
            row.append(button('Remove entry', () => { value.splice(index, 1); update(value); mark(); renderForm(); }, 'remove'));
            group.append(row);
        });
        group.append(button('+ Add entry', () => {
            const examples = label === 'Materials' ? { name: '', amount: 1 } : label === 'Elemental' ? { name: 'Fire', value: 0 } : '';
            value.push(value.length ? copy(value[0]) : examples); update(value); mark(); renderForm();
        }, 'subtle')); parent.append(group);
    } else if (value && typeof value === 'object') {
        const group = el('div', undefined, 'template'); group.append(el('h3', label));
        Object.entries(value).forEach(([key, child]) => recursiveFields(group, child,
            next => { value[key] = next; update(value); }, titleCase(key)));
        parent.append(group);
    } else if (typeof value === 'boolean') {
        field(parent, label, String(value), next => update(next === 'true'), { choices: [['true', 'Yes'], ['false', 'No']] });
    } else { field(parent, label, value, update, { number: typeof value === 'number' }); }
}
function renderForm() {
    $('#form').replaceChildren(); inputId = 0;
    $('#dirty').textContent = dirty ? 'Unsaved changes' : 'Saved in this workspace';
    $('#kind-label').textContent = labels[kind] || `Weapon · ${titleCase(kind)}`;
    $('#duplicate').hidden = kind === 'charm-rules';
    $('#excel-tools').hidden = kind === 'charm-rules';
    $('#excel-help').hidden = kind === 'charm-rules';
    $('#delete').hidden = originalId === null || kind === 'charm-rules';
    if (kind === 'charm-rules') { $('#title').textContent = 'Charm generation rules'; renderRules(); return; }
    $('#title').textContent = originalId === null ? draft.name || 'New entry' : draft.name;
    const weapon = !basicTypes.includes(kind);
    const general = section('Identity', originalId === null ? 'Give this entry a unique name. Its ID is assigned when you save.' :
        'Published names are kept stable to protect saved builds. Use Duplicate to make a new variant, then change its properties. Identical copies cannot be saved, even with a different name or expansion.');
    const grid = el('div', undefined, 'grid'); general.append(grid);
    field(grid, 'Name', draft.name, value => { draft.name = value; $('#title').textContent = value || 'New entry'; }, { disabled: originalId !== null });
    field(grid, 'Expansion', draft.expansion, value => { draft.expansion = value; }, { list: 'expansion-options' });
    if (draft.data.rarity !== undefined) { dataField(grid, 'rarity', { number: true, min: 1, max: master.config.limits.maxRarity }); }
    if (armorTypes.includes(kind)) { dataField(grid, 'rank', { choices: master.config.ranks }); }
    if (['skills', 'decoration'].includes(kind)) { dataField(grid, 'type', { choices: [['armor', 'Armor'], ['weapon', 'Weapon']] }); }
    if (draft.mechanicsStatus === 'review-required' && draft.data.effects === undefined) {
        general.append(el('p', 'Add Effects below to apply supported damage bonuses. Descriptions alone do not change calculations. Special mechanics still require code.', 'warning'));
    }
    if (armorTypes.includes(kind)) {
        general.append(el('p', 'The current build search uses High rank armor only. Low and Master entries are saved, but will not appear in build search results. Choose High only if that is the correct rank for this piece.', 'help'));
    }
    if ('description' in draft.data) { dataField(general, 'description', { multiline: true }); }
    if ('effect' in draft.data) { dataField(general, 'effect', { multiline: true }); }
    const legacy = master.compatibility.searchOverrides[draft.name];
    if (legacy && originalId !== null) {
        general.append(el('p', `This legacy entry has different search stats: ${Object.entries(legacy).map(([key, value]) => `${titleCase(key)} ${value}`).join(', ')}.`, 'warning'));
        const row = el('div', undefined, 'check'); const check = el('input'); check.type = 'checkbox'; check.id = 'resolve-legacy'; check.checked = resolveLegacy;
        check.addEventListener('change', () => { resolveLegacy = check.checked; mark(); });
        const label = el('label', 'Use the stats in this form for search too'); label.htmlFor = check.id; row.append(check, label); general.append(row);
    }
    if (armorTypes.includes(kind) || weapon) {
        const stats = section('Stats'); const fields = el('div', undefined, 'grid'); stats.append(fields);
        dataField(fields, 'defense', { number: true, min: 0 });
        if (weapon) { dataField(fields, 'attack', { number: true, min: 0 }); dataField(fields, 'affinity', { number: true }); }
        else { ['fire', 'water', 'thunder', 'ice', 'dragon'].forEach(element => dataField(fields, `${element}Resistance`, { number: true })); }
    }
    if (armorTypes.includes(kind) || weapon || kind === 'talisman') {
        const slots = section('Decoration slots'); slotsEditor(slots, 'slots', weapon ? 'Weapon slot' : 'Armor slot');
        if (kind === 'talisman') { slotsEditor(slots, 'weaponSlots', 'Weapon slot'); }
    }
    if (kind === 'decoration') { dataField(general, 'slot', { label: 'Required slot size', number: true, min: 1, max: master.config.limits.maxSlotSize }); }
    if (draft.data.skills) {
        const skills = section('Skills', 'Choose a skill by name, then set the number of levels this item grants.');
        const rows = weapon ? copy(draft.data.skills) : Object.entries(draft.data.skills).map(([name, level]) => ({ name, level }));
        skillRows(skills, rows, values => { draft.data.skills = weapon ? values : Object.fromEntries(values.map(row => [row.name, row.level])); });
    }
    if (armorTypes.includes(kind)) {
        const bonuses = section('Set and group bonuses'); bonusRows(bonuses, 'setSkill', 'set-skills', 'Set bonus');
        bonusRows(bonuses, 'groupSkill', 'group-skills', 'Group bonus');
    }
    if (kind === 'skills') { renderIconPicker(general); }
    if (['set-skills', 'group-skills'].includes(kind)) { dataField(general, 'skill', { label: 'Bonus effect name' }); }
    if (kind === 'group-skills') { dataField(general, 'pieces', { label: 'Required pieces', number: true, min: 1 }); }
    if (Array.isArray(draft.data.levels)) {
        const levels = section('Skill levels', 'One description per level. The maximum level updates automatically.');
        draft.data.levels.forEach((text, index) => {
            field(levels, `Level ${index + 1}`, text, value => { draft.data.levels[index] = value; }, { multiline: true });
            if (kind === 'set-skills') { field(levels, `Pieces for level ${index + 1}`, draft.data.piecesPerLevel[index],
                value => { draft.data.piecesPerLevel[index] = value; }, { number: true, min: 1 }); }
        });
        levels.append(button('+ Add level', () => {
            draft.data.levels.push(''); if (kind === 'set-skills') { draft.data.piecesPerLevel.push(draft.data.levels.length * 2); }
            draft.data.effects?.forEach(effect => effect.values.push(0));
            mark(); renderForm();
        }, 'subtle'));
        if (draft.data.levels.length > 1) { levels.append(button('Remove last level', () => {
            draft.data.levels.pop(); draft.data.piecesPerLevel?.pop(); draft.data.effects?.forEach(effect => effect.values.pop()); mark(); renderForm();
        }, 'remove')); }
    }
    if (['skills', 'set-skills', 'group-skills'].includes(kind)) { renderEffects(); }
    if (weapon) {
        const extras = section('Weapon details', 'Crafting information and weapon-specific properties are preserved when you duplicate an entry.');
        const handled = ['type', 'rarity', 'skills', 'slots', 'defense', 'attack', 'affinity', 'description', 'effect'];
        Object.entries(draft.data).filter(([key]) => !handled.includes(key)).forEach(([key, value]) =>
            recursiveFields(extras, value, next => { draft.data[key] = next; }, titleCase(key)));
    }
}
function renderIconPicker(parent) {
    const picker = el('div', undefined, 'field'); parent.append(picker);
    picker.append(el('h3', 'Skill icon'));
    if (!skillIcons.length) {
        picker.append(el('p', 'Restart the editor server and refresh this page to load the available icon images.', 'warning'));
        return;
    }
    const iconImage = name => {
        const img = el('img'); img.src = `/skill-icons/${encodeURIComponent(name + '.png')}`;
        img.alt = ''; img.width = 32; img.height = 32; img.loading = 'lazy'; return img;
    };
    const selected = el('div', undefined, 'row'); picker.append(selected);
    const renderSelected = () => {
        selected.replaceChildren();
        if (skillIcons.includes(draft.data.icon)) { selected.append(iconImage(draft.data.icon)); }
        selected.append(el('span', `Selected: ${draft.data.icon || 'None'}${skillIcons.includes(draft.data.icon) ? '' : ' (image unavailable)'}`));
    };
    renderSelected();
    const details = el('details'); picker.append(details);
    details.append(el('summary', 'Choose an icon'));
    const choices = el('div', undefined, 'icon-choices');
    const renderChoices = query => {
        choices.replaceChildren();
        const matches = skillIcons.filter(name => name.toLowerCase().includes(query.toLowerCase().trim()));
        matches.forEach(name => {
            const choice = button('', () => {
                draft.data.icon = name; mark(); renderSelected(); renderChoices(query);
            }, 'icon-choice');
            choice.setAttribute('aria-label', `Use icon ${name}`);
            choice.setAttribute('aria-pressed', String(draft.data.icon === name));
            choice.append(iconImage(name), el('span', name)); choices.append(choice);
        });
        if (!matches.length) { choices.append(el('p', 'No icons match this name.', 'help')); }
    };
    field(details, 'Find an icon', '', renderChoices);
    details.append(choices); renderChoices('');
}
function renderEffects() {
    const panel = section('Effects', 'Amounts are totals at each level, not cumulative. Affinity uses percentage points. Percentage effects use 5 for 5%. Critical damage adds to the normal 125% critical multiplier.');
    if (draft.data.effects === undefined) {
        panel.append(el('p', 'Built-in mechanics remain active until you configure effects. Configured effects replace the built-in damage rules for this entry: include all its damage effects.', 'help'));
        panel.append(button('Configure effects', () => { draft.data.effects = []; mark(); renderForm(); }, 'subtle'));
        return;
    }
    panel.append(el('p', 'Configured rules are active. An empty list gives no damage bonus. Defense and resistance effects are unconditional. Configured resistance skills replace their built-in resistance effects. Complex mechanics such as explosions still need custom code.', 'help'));
    draft.data.effects.forEach((effect, index) => {
        const row = el('div', undefined, 'card'); panel.append(row);
        field(row, 'Effect', effect.field, value => {
            effect.field = value;
            if (value.startsWith('element_')) { effect.element = 'Any'; } else { delete effect.element; }
            if (value.startsWith('defense_') || value.startsWith('resistance_')) { effect.condition = 'always'; }
            renderForm();
        }, { choices: Object.entries(effectOptions.fields) });
        const defensive = effect.field.startsWith('defense_') || effect.field.startsWith('resistance_');
        field(row, 'Condition', effect.condition, value => { effect.condition = value; }, {
            choices: Object.entries(effectOptions.conditions).filter(([key]) => !defensive || key === 'always') });
        if (effect.field.startsWith('element_')) {
            field(row, 'Weapon element', effect.element || 'Any', value => { effect.element = value; }, { choices: ['Any', 'Fire', 'Water', 'Thunder', 'Ice', 'Dragon'] });
        }
        const values = el('div', undefined, 'grid'); row.append(values);
        effect.values.forEach((amount, level) => {
            const threshold = kind === 'set-skills' ? draft.data.piecesPerLevel[level] : draft.data.pieces;
            const label = kind === 'skills' ? `Level ${level + 1} amount` : `${threshold} pieces: amount`;
            field(values, label, amount, value => { effect.values[level] = value; }, { number: true, step: 'any' });
        });
        row.append(button('Remove effect', () => { draft.data.effects.splice(index, 1); mark(); renderForm(); }, 'remove'));
    });
    panel.append(button('+ Add effect', () => {
        draft.data.effects.push({ field: 'flat_raw', condition: 'always', values: Array(kind === 'group-skills' ? 1 : draft.data.levels.length).fill(0) });
        mark(); renderForm();
    }, 'subtle'));
    panel.append(button('Use built-in mechanics instead', () => {
        if (!window.confirm('Remove configured effects and use this entry’s built-in mechanics, if any?')) { return; }
        delete draft.data.effects; mark(); renderForm();
    }, 'remove'));
}
function renderRules() {
    const groups = section('Skill groups', 'Each group defines which skills a generated charm can roll and their maximum levels.');
    const toolbar = el('div', undefined, 'rule-toolbar');
    const groupSelect = el('select'); groupSelect.setAttribute('aria-label', 'Skill group');
    Object.keys(draft.groups).forEach(key => { const option = el('option', `Group ${key}`); option.value = key; groupSelect.append(option); });
    if (!draft.groups[ruleGroup]) { ruleGroup = Object.keys(draft.groups)[0]; }
    groupSelect.value = ruleGroup; groupSelect.addEventListener('change', () => { ruleGroup = groupSelect.value; renderForm(); });
    toolbar.append(groupSelect, button('+ New group', () => {
        ruleGroup = String(Math.max(0, ...Object.keys(draft.groups).map(Number).filter(Number.isFinite)) + 1);
        draft.groups[ruleGroup] = []; mark(); renderForm();
    }));
    if (Object.hasOwn(draft.groups, ruleGroup)) {
        toolbar.append(button('Delete group', () => {
            const usedBy = draft.templates.flatMap((template, index) => template.skillGroups.some(group => String(group) === ruleGroup) ? [index + 1] : []);
            if (usedBy.length) { message(`Remove group ${ruleGroup} from templates ${usedBy.join(', ')} before deleting it.`, true); return; }
            if (!window.confirm(`Delete charm skill group ${ruleGroup}? Click Save to app to apply the change.`)) { return; }
            delete draft.groups[ruleGroup]; ruleGroup = Object.keys(draft.groups)[0] || '1'; mark(); renderForm();
        }, 'remove'));
    }
    groups.append(toolbar);
    skillRows(groups, copy(draft.groups[ruleGroup] || []), values => { draft.groups[ruleGroup] = values; }, { nameKey: 'skill', levelKey: 'maxLevel' });
    const templates = section('Legal charm templates', 'Choose the skill groups, rarity and allowed slot combinations for a charm.');
    const select = el('select'); select.setAttribute('aria-label', 'Charm template');
    draft.templates.forEach((template, index) => { const option = el('option', `Template ${index + 1} · ${template.rarity} · Groups ${template.skillGroups.join(', ')}`);
        option.value = index; select.append(option); });
    ruleTemplate = Math.min(ruleTemplate, draft.templates.length - 1); select.value = ruleTemplate;
    select.addEventListener('change', () => { ruleTemplate = Number(select.value); renderForm(); });
    templates.append(select);
    const template = draft.templates[ruleTemplate];
    if (template) {
        field(templates, 'Rarity', template.rarity, value => { template.rarity = value; },
            { choices: Array.from({ length: master.config.limits.maxRarity }, (_, i) => [`RARE[${i + 1}]`, `Rarity ${i + 1}`]) });
        template.skillGroups.forEach((group, index) => {
            const row = el('div', undefined, 'row');
            field(row, `Skill roll ${index + 1}`, group, value => { template.skillGroups[index] = Number(value); },
                { choices: Object.keys(draft.groups).map(key => [key, `Group ${key}`]) });
            row.append(button('Remove', () => { template.skillGroups.splice(index, 1); mark(); renderForm(); }, 'remove')); templates.append(row);
        });
        templates.append(button('+ Add skill roll', () => { template.skillGroups.push(Number(Object.keys(draft.groups)[0])); mark(); renderForm(); }, 'subtle'));
        templates.append(el('h3', 'Allowed slot combinations'));
        template.slotCombos.forEach((combo, index) => {
            const row = el('div', undefined, 'row');
            for (let slot = 0; slot < master.config.limits.maxSlots; slot++) {
                const choices = [[0, 'None']];
                for (let size = 1; size <= master.config.limits.maxSlotSize; size++) { choices.push([size, `Armor ${size}`], [`W${size}`, `Weapon ${size}`]); }
                field(row, `Slot ${slot + 1}`, combo[slot] || 0, value => {
                    while (combo.length <= slot) { combo.push(0); }
                    combo[slot] = value.startsWith('W') ? value : Number(value);
                }, { choices });
            }
            row.append(button('Remove', () => { template.slotCombos.splice(index, 1); mark(); renderForm(); }, 'remove')); templates.append(row);
        });
        templates.append(button('+ Add combination', () => { template.slotCombos.push([0, 0]); mark(); renderForm(); }, 'subtle'));
    }
    const actions = el('div', undefined, 'section-actions');
    actions.append(button('+ Duplicate template', () => {
        draft.templates.push(template ? copy(template) : { rarity: 'RARE[5]', skillGroups: [Number(Object.keys(draft.groups)[0])], slotCombos: [[1, 0]] });
        ruleTemplate = draft.templates.length - 1; mark(); renderForm();
    }));
    if (template) { actions.append(button('Delete template', () => { draft.templates.splice(ruleTemplate, 1); mark(); renderForm(); }, 'remove')); }
    templates.append(actions);
}
function refreshLists() {
    document.querySelectorAll('datalist').forEach(node => node.remove());
    for (const [id, values] of [['skill-options', master.catalogs.skills.map(item => item.name)], ['expansion-options', master.config.expansions]]) {
        const list = el('datalist'); list.id = id;
        values.forEach(value => { const option = el('option'); option.value = value; list.append(option); }); document.body.append(list);
    }
}
async function submit(preview = false, remove = false) {
    if (busy || !master) { return; }
    if (remove && !canDeleteEntry) { message(restartEditorMessage, true); return; }
    busy = true;
    const lockedControls = [...document.querySelectorAll('button, input, select, textarea')].map(node => [node, node.disabled]);
    lockedControls.forEach(([node]) => { node.disabled = true; });
    const payload = { game: editorGame, kind, revision, originalId, resolveLegacy, ...kind === 'charm-rules' ? { rules: draft } : { record: draft } };
    try {
        const response = await fetch(remove ? '/api/delete' : preview ? '/api/preview' : '/api/save', { method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Editor-Token': token, 'X-Editor-Game': editorGame }, body: JSON.stringify(payload) });
        const result = await response.json();
        if (!response.ok) { throw new Error(remove && response.status === 404 ? restartEditorMessage : result.error || 'Unable to save.'); }
        if (preview) {
            const container = $('#preview-content'); container.replaceChildren();
            container.append(el('p', `${result.changes.length} builder files will be updated. Your master entry will also be saved.`));
            result.changes.forEach(change => {
                container.append(el('strong', change.file));
                container.append(el('p', `Added: ${change.added.join(', ') || 'none'} · Updated: ${change.changed.join(', ') || 'none'} · Removed: ${change.removed.join(', ') || 'none'}`));
            });
            result.warnings.forEach(warning => container.append(el('p', warning, 'warning')));
            $('#preview-dialog').showModal();
        } else {
            master = result.master; revision = result.revision; dirty = false; resolveLegacy = false;
            originalId = remove ? master.catalogs[kind][0]?.id ?? null : result.savedId;
            draft = kind === 'charm-rules' ? copy(master.rules) : copy(master.catalogs[kind].find(record => record.id === originalId) || freshRecord());
            if (remove) { $('#search').value = ''; }
            $('#preview-dialog').close(); refreshLists(); renderList(); renderForm();
            const savedMessage = result.changes.length ? `Saved to app. ${result.changes.length} builder files updated.` :
                'Saved. Builder files already match these values; no update was needed.';
            const rankMessage = armorTypes.includes(kind) && draft.data.rank !== 'high' ?
                '\nThis piece is saved, but build searches currently include High rank armor only.' : '';
            message(remove ? `Entry deleted. ${result.changes.length} builder files updated. Reload the builder to use the updated catalog.` :
                `${savedMessage}${rankMessage}\n${result.warnings.join('\n')}`.trim());
        }
    } catch (error) { $('#preview-dialog').close(); message(error.message, true); }
    finally {
        busy = false;
        lockedControls.forEach(([node, wasDisabled]) => { if (node.isConnected) { node.disabled = wasDisabled; } });
        $('#new').disabled = kind === 'charm-rules';
    }
}
$('#form').addEventListener('submit', event => event.preventDefault());
const requireExcelServer = () => {
    if (canImportExcel) { return true; }
    message('Restart the editor terminal with Ctrl+C, run npm run data:editor, then refresh this page to enable Excel import.', true);
    return false;
};
async function excelAction(action) {
    if (busy) { return; }
    busy = true;
    const controls = [...document.querySelectorAll('button, input, select, textarea')].map(node => [node, node.disabled]);
    controls.forEach(([node]) => { node.disabled = true; });
    try { await action(); }
    catch (error) { message(error.message, true); $('#excel-dialog').close(); }
    finally {
        busy = false;
        controls.forEach(([node, disabled]) => { if (node.isConnected) { node.disabled = disabled; } });
    }
}
async function excelRequest(endpoint, payload) {
    const response = await fetch(endpoint, { method: 'POST', headers: {
        'Content-Type': 'application/json', 'X-Editor-Token': token, 'X-Editor-Game': editorGame },
        body: JSON.stringify({ ...payload, revision, game: editorGame }) });
    const result = await response.json();
    if (!response.ok) { throw new Error(result.error || 'Excel import failed.'); }
    return result;
}
$('#excel-template').addEventListener('click', () => {
    if (!requireExcelServer()) { return; }
    excelAction(async () => {
        const response = await fetch(`/api/excel-template?game=${editorGame}&kind=${encodeURIComponent(kind)}&id=${originalId || ''}`);
        if (!response.ok) { throw new Error((await response.json()).error); }
        const url = URL.createObjectURL(await response.blob());
        const link = el('a'); link.href = url; link.download = `${kind}-import.xlsx`; document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        message('Template downloaded. It uses the saved entry as its starting point. Fill Name and change properties in Items, then import the .xlsx file.');
    });
});
$('#excel-import').addEventListener('click', () => {
    if (!requireExcelServer() || !canDiscard()) { return; }
    $('#excel-file').value = ''; $('#excel-file').click();
});
$('#excel-file').addEventListener('change', event => {
    const file = event.target.files[0]; if (!file) { return; }
    excelAction(async () => {
        pendingExcel = null;
        if (!file.name.toLowerCase().endsWith('.xlsx') || file.size > 2 * 1024 * 1024) { throw new Error('Choose an .xlsx file smaller than 2 MB.'); }
        const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader(); reader.onerror = () => reject(new Error('Cannot read this file.'));
            reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file);
        });
        message('Reading Excel and preparing the import…');
        const result = await excelRequest('/api/excel-preview', { kind, file: base64 });
        pendingExcel = result.importId;
        const preview = $('#excel-preview'); preview.replaceChildren();
        preview.append(el('p', `${result.added.length} new entries will be added to ${labels[kind] || kind}. Nothing has been saved yet.`));
        const entries = el('ul'); result.added.forEach(item => entries.append(el('li', `Row ${item.row}: ${item.name}`))); preview.append(entries);
        result.warnings.forEach(warning => preview.append(el('p', warning, 'warning')));
        $('#excel-dialog').showModal(); message('');
    });
});
$('#excel-cancel').addEventListener('click', () => { pendingExcel = null; $('#excel-dialog').close(); });
$('#excel-dialog').addEventListener('cancel', () => { pendingExcel = null; });
$('#excel-apply').addEventListener('click', () => {
    if (!pendingExcel) { return; }
    excelAction(async () => {
        const result = await excelRequest('/api/excel-apply', { importId: pendingExcel });
        master = result.master; revision = result.revision; kind = result.kind; dirty = false; resolveLegacy = false;
        draft = copy(master.catalogs[kind].find(record => record.name === result.added[0].name)); originalId = draft.id;
        pendingExcel = null; $('#excel-dialog').close(); $('#search').value = '';
        refreshLists(); renderList(); renderForm(); message(`Imported ${result.added.length} entries. Reload the builder to use the updated data.`);
    });
});
$('#new').addEventListener('click', () => newRecord());
$('#duplicate').addEventListener('click', () => newRecord(true));
$('#delete').addEventListener('click', () => {
    if (busy || originalId === null) { return; }
    if (!canDeleteEntry) { message(restartEditorMessage, true); return; }
    const name = master.catalogs[kind].find(record => record.id === originalId)?.name;
    if (window.confirm(`Delete "${name}" from the editor and builder? Saved builds using it may no longer load correctly. Any unsaved edits to this entry will be discarded.`)) {
        submit(false, true);
    }
});
$('#search').addEventListener('input', () => { if (master) { renderList(); } });
$('#save').addEventListener('click', () => submit());
$('#preview').addEventListener('click', () => submit(true));
$('#confirm-save').addEventListener('click', () => submit());
$('#close-preview').addEventListener('click', () => $('#preview-dialog').close());
$('#category').addEventListener('change', event => {
    if (!canDiscard()) { event.target.value = kind; return; }
    kind = event.target.value; dirty = false; resolveLegacy = false; $('#search').value = ''; message('');
    if (kind === 'charm-rules') { draft = copy(master.rules); originalId = null; }
    else { const record = master.catalogs[kind][0]; draft = record ? copy(record) : freshRecord(); originalId = record?.id ?? null; }
    renderList(); renderForm();
});
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
async function loadGame(game) {
    busy = true;
    document.querySelectorAll('button, input, select, textarea').forEach(node => { node.disabled = true; });
    try {
        const response = await fetch(`/api/catalog?game=${game}`);
        if (!response.ok) { throw new Error('Could not load catalogs. Keep the editor terminal open and reload.'); }
        const result = await response.json();
        if (result.game?.id !== game) { throw new Error('Restart the editor server, then refresh this page to enable separate game catalogs.'); }
        editorGame = game; $('#game').value = game;
        try { localStorage.setItem('editor:selected-game', game); } catch { /* Selection still works for this session. */ }
        master = result.master; revision = result.revision; token = result.token; effectOptions = result.effectOptions;
        dirty = false; resolveLegacy = false; pendingExcel = null; originalId = null; draft = null;
        $('#preview-dialog').close(); $('#excel-dialog').close(); message('');
        $('#category').replaceChildren(); $('#entries').replaceChildren(); $('#form').replaceChildren(); $('#search').value = '';
        document.querySelectorAll('datalist').forEach(node => node.remove());
        skillIcons = result.icons || [];
        canImportExcel = Boolean(result.capabilities?.excelImport);
        canDeleteEntry = Boolean(result.capabilities?.deleteAllCatalogs);
        const ready = Boolean(master && result.game.status === 'ready');
        for (const id of ['duplicate', 'preview', 'save', 'delete', 'excel-tools', 'excel-help']) { $(`#${id}`).hidden = !ready; }
        $('#new').disabled = !ready; $('#category').disabled = !ready; $('#search').disabled = !ready;
        if (!ready) {
            $('#kind-label').textContent = 'MHWA'; $('#title').textContent = 'Ascendance · In preparation';
            $('#dirty').textContent = ''; $('#count').textContent = 'Catalog not available yet';
            const panel = section('Waiting for confirmed data and rules',
                'MHWA has its own workspace. Armor, weapons, skills, decorations and charm rules will be enabled when their formats and behavior are confirmed.');
            panel.append(el('p', 'No MHW equipment or charm rules are copied into MHWA. Shared decorations have not been assumed. Switch to MHW to maintain the base game.', 'help'));
            return;
        }
        document.querySelectorAll('button, input, select, textarea').forEach(node => { node.disabled = false; });
        Object.keys(master.catalogs).concat('charm-rules').forEach(key => {
            const option = el('option', labels[key] || `Weapon · ${titleCase(key)}`); option.value = key; $('#category').append(option);
        });
        kind = 'head'; const record = master.catalogs[kind][0];
        draft = record ? copy(record) : freshRecord(); originalId = record?.id ?? null;
        refreshLists(); renderList(); renderForm();
    } catch (error) {
        $('#title').textContent = 'Unable to open your data'; message(error.message, true);
    } finally { busy = false; $('#game').disabled = false; }
}
$('#game').addEventListener('change', event => {
    if (!canDiscard()) { event.target.value = editorGame; return; }
    loadGame(event.target.value);
});
let initialEditorGame = 'mhw';
try { if (localStorage.getItem('editor:selected-game') === 'mhwa') { initialEditorGame = 'mhwa'; } } catch { /* Use MHW. */ }
await loadGame(initialEditorGame);
