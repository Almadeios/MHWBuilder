// Compare catalog contents, excluding record identity and release metadata.
// Only collections whose order has no gameplay meaning are sorted.
function canonical(value, key = '') {
    if (Array.isArray(value)) {
        const items = value.map(item => canonical(item));
        if (['skills', 'slots', 'weaponSlots', 'setSkill', 'groupSkill'].includes(key)) {
            items.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        }
        return items;
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.keys(value).sort().map(name => [name, canonical(value[name], name)]));
    }
    return value;
}

const contents = record => JSON.stringify(canonical(record.data));

export function rejectDuplicateRecord(records, record, originalId) {
    const signature = contents(record);
    const original = originalId === null ? undefined : records.find(item => item.id === originalId);
    // Existing identical records can still receive metadata-only edits.
    // Do not make historic duplicates prevent unrelated maintenance.
    if (original && contents(original) === signature) { return; }
    const match = records.find(item => item.id !== originalId && contents(item) === signature);
    if (match) {
        throw new Error(`This entry has the same contents as "${match.name}". Change its properties before saving; a different name or expansion alone does not make a new entry.`);
    }
}
