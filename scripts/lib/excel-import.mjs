import ExcelJS from 'exceljs';
import { namespaceFor, compileMaster } from './game-data.mjs';
import { rejectDuplicateRecord } from './editor-duplicates.mjs';

const scalarFields = ['type', 'rank', 'rarity', 'description', 'effect', 'defense', 'attack', 'affinity',
    'fireResistance', 'waterResistance', 'thunderResistance', 'iceResistance', 'dragonResistance', 'slot', 'icon', 'skill', 'pieces'];
const numericFields = new Set(['rarity', 'defense', 'attack', 'affinity', 'fireResistance', 'waterResistance',
    'thunderResistance', 'iceResistance', 'dragonResistance', 'slot', 'pieces']);
const arrayFields = ['slots', 'weaponSlots', 'setSkill', 'groupSkill', 'levels', 'piecesPerLevel'];
const numericArrays = new Set(['slots', 'weaponSlots', 'piecesPerLevel']);
const headers = ['Name', 'Copy from', 'Expansion', ...scalarFields, ...arrayFields, 'skills'];
const list = value => String(value).split('|').map(part => part.trim());

export async function createImportTemplate(master, kind, originalId) {
    const records = master.catalogs[kind];
    if (!Array.isArray(records) || !records.length) { throw new Error('Select a category with an existing entry to use as a template.'); }
    const source = records.find(record => record.id === originalId) || records[0];
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Items', { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });
    const relevant = headers.filter(header => ['Name', 'Copy from', 'Expansion'].includes(header) || Object.hasOwn(source.data, header));
    sheet.columns = relevant.map(header => ({ header, key: header, width: ['description', 'effect', 'levels', 'skills'].includes(header) ? 45 : 24 }));
    const sample = { Name: '', 'Copy from': source.name, Expansion: source.expansion };
    for (const key of relevant) {
        if (scalarFields.includes(key)) { sample[key] = source.data[key]; }
        if (arrayFields.includes(key)) { sample[key] = source.data[key].join(' | ') || '[clear]'; }
        if (key === 'skills') {
            const skills = Array.isArray(source.data.skills) ? source.data.skills.map(skill => [skill.name, skill.level]) : Object.entries(source.data.skills);
            sample[key] = skills.map(([name, level]) => `${name}=${level}`).join(' | ') || '[clear]';
        }
    }
    sheet.addRow(sample);
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF243C35' } };
    sheet.getRow(1).height = 28;
    sheet.getRow(2).alignment = { vertical: 'top', wrapText: true };
    sheet.getRow(2).height = 60;
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: relevant.length } };
    const guide = workbook.addWorksheet('Instructions');
    guide.columns = [{ width: 32 }, { width: 110 }];
    [
        ['Category', kind],
        ['1. Fill Items', 'One new entry per row. Fill Name and keep Copy from as the exact name of an existing entry in this category. Duplicate the sample row for more entries.'],
        ['2. Change properties', 'Copies with identical contents are rejected, even with a new name or expansion. Existing names cannot be overwritten.'],
        ['Blank cells', 'Blank cells keep the copied value. Use [clear] to empty text, slots, skills or other lists. Numeric values must be explicit numbers, including zero.'],
        ['Lists', 'Separate values with |, for example slots: 3 | 2 | 1. Keep exact skill and bonus names.'],
        ['Skills', 'Use Skill name=level | Another skill=level, for example Attack Boost=3 | Critical Eye=2.'],
        ['Skill levels', 'levels: description 1 | description 2. piecesPerLevel: 2 | 4. If the copied entry has Effects, keep its level count or configure it in the editor first.'],
        ['Preserved properties', 'Effects and complex weapon properties are copied from Copy from. Edit these in the visual editor after importing.'],
        ['Rank', 'Build searches currently use high rank only.'],
        ['3. Import', 'Save as .xlsx, choose Import Excel in the same editor category, review the preview, then confirm. Nothing is saved if any row is invalid.'],
        ['Limits', 'Up to 500 entries and 2 MB per workbook. Plain values only: formulas are not imported.'],
        ['Source', `Current local catalog: data/master/${master.config.catalogs[kind]}`]
    ].forEach(row => { const added = guide.addRow(row); added.alignment = { wrapText: true, vertical: 'top' }; added.height = 44; });
    guide.getColumn(1).font = { bold: true };
    const reference = workbook.addWorksheet('Available names', { views: [{ state: 'frozen', ySplit: 1 }] });
    reference.columns = [{ header: 'Copy from', key: 'source', width: 42 },
        { header: 'Skill name', key: 'skill', width: 38 }, { header: 'Max level', key: 'level', width: 14 },
        { header: 'Set bonus', key: 'set', width: 38 }, { header: 'Group bonus', key: 'group', width: 38 }];
    const length = Math.max(records.length, master.catalogs.skills.length, master.catalogs['set-skills'].length, master.catalogs['group-skills'].length);
    for (let index = 0; index < length; index++) {
        reference.addRow({ source: records[index]?.name, skill: master.catalogs.skills[index]?.name,
            level: master.catalogs.skills[index]?.data.levels.length,
            set: master.catalogs['set-skills'][index]?.name, group: master.catalogs['group-skills'][index]?.name });
    }
    reference.getRow(1).font = { bold: true };
    return workbook.xlsx.writeBuffer();
}

export async function prepareExcelImport(master, kind, buffer) {
    if (!Array.isArray(master.catalogs[kind])) { throw new Error('Choose a catalog category first.'); }
    if (buffer.length > 2 * 1024 * 1024) { throw new Error('Use a workbook smaller than 2 MB.'); }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.getWorksheet('Items');
    if (!sheet) { throw new Error('Missing Items sheet. Download the Excel template first.'); }
    if (sheet.rowCount > 1001 || sheet.columnCount > 64) { throw new Error('Workbook too large. Use at most 500 populated entry rows.'); }
    const valueAt = cell => {
        const value = cell.value;
        if (value === null || value === undefined) { return ''; }
        if (typeof value !== 'string' && typeof value !== 'number') { throw new Error(`${cell.address}: use plain text or numbers, not formulas or objects.`); }
        return typeof value === 'string' ? value.trim() : value;
    };
    const columns = [];
    sheet.getRow(1).eachCell((cell, index) => {
        const name = valueAt(cell);
        if (!headers.includes(name) || columns.includes(name)) { throw new Error(`Unknown or repeated column: ${name}`); }
        columns[index] = name;
    });
    if (!columns.includes('Name') || !columns.includes('Copy from')) { throw new Error('Name and Copy from columns are required.'); }
    const added = [];
    const errors = [];
    const ns = namespaceFor(kind);
    let nextId = Math.max(0, ...Object.values(master.ids[ns]), ...Object.entries(master.catalogs)
        .filter(([catalog]) => namespaceFor(catalog) === ns).flatMap(([, entries]) => entries.map(entry => entry.id))) + 1;
    const names = new Set(Object.keys(master.ids[ns]).map(name => name.toLowerCase()));
    const originalRecords = structuredClone(master.catalogs[kind]);
    for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex++) {
        try {
            const row = {};
            sheet.getRow(rowIndex).eachCell((cell, index) => {
                const value = valueAt(cell);
                if (!columns[index] && value !== '') { throw new Error(`Column ${index} has no header.`); }
                if (columns[index]) { row[columns[index]] = value; }
            });
            if (!Object.values(row).some(value => value !== '')) { continue; }
            const name = String(row.Name || '').trim();
            if (!name) { throw new Error('Name is required. Fill or delete the sample row.'); }
            if (names.has(name.toLowerCase())) { throw new Error(`Name already exists or is reserved: ${name}`); }
            const source = originalRecords.find(record => record.name === row['Copy from']);
            if (!source) { throw new Error(`Copy from must match an existing ${kind} entry: ${row['Copy from'] || '(blank)'}`); }
            const record = structuredClone(source);
            record.name = name; record.id = nextId++;
            if (row.Expansion !== undefined && row.Expansion !== '') { record.expansion = String(row.Expansion); }
            for (const key of scalarFields) {
                if (row[key] === undefined || row[key] === '') { continue; }
                if (numericFields.has(key)) {
                    const number = Number(row[key]);
                    if (!Number.isFinite(number)) { throw new Error(`${key} must be a number.`); }
                    record.data[key] = number;
                } else { record.data[key] = row[key] === '[clear]' ? '' : String(row[key]); }
            }
            for (const key of arrayFields) {
                if (row[key] === undefined || row[key] === '') { continue; }
                record.data[key] = row[key] === '[clear]' ? [] : list(row[key]);
                if (numericArrays.has(key)) {
                    if (record.data[key].some(value => value === '' || !Number.isFinite(Number(value)))) { throw new Error(`${key} requires numbers separated by |.`); }
                    record.data[key] = record.data[key].map(Number);
                }
            }
            if (row.skills !== undefined && row.skills !== '') {
                const pairs = row.skills === '[clear]' ? [] : list(row.skills).map(part => {
                    const split = part.lastIndexOf('=');
                    const skill = part.slice(0, split).trim(); const level = Number(part.slice(split + 1));
                    if (split < 1 || !skill || !Number.isInteger(level) || level < 1) { throw new Error(`Invalid skill: ${part}. Use Name=level.`); }
                    return [skill, level];
                });
                if (new Set(pairs.map(([skill]) => skill)).size !== pairs.length) { throw new Error('Repeated skill in the same row.'); }
                record.data.skills = Array.isArray(source.data.skills) ? pairs.map(([skill, level]) => ({ name: skill, level })) : Object.fromEntries(pairs);
            }
            if (ns === 'skill') { record.mechanicsStatus = 'review-required'; }
            rejectDuplicateRecord(master.catalogs[kind], record, null);
            master.catalogs[kind].push(record);
            if (!master.config.expansions.includes(record.expansion)) { master.config.expansions.push(record.expansion); }
            names.add(name.toLowerCase()); added.push({ row: rowIndex, name });
        } catch (error) { errors.push(`Row ${rowIndex}: ${error.message}`); }
    }
    if (errors.length) { throw new Error(errors.slice(0, 30).join('\n')); }
    if (!added.length || added.length > 500) { throw new Error('Import between 1 and 500 entries.'); }
    let compiled;
    try { compiled = compileMaster(master); }
    catch (error) {
        throw new Error(`No entries were saved. Fix these data errors before importing:\n${error.message}\n\nExcel rows:\n${added.map(item => `${item.name}: row ${item.row}`).join('\n')}`);
    }
    return { master, added, ...compiled };
}
