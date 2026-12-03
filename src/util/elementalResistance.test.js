import { buildSearchCacheKey, configureSearchDecorations, extendPriorResults,
    groupEquivalentArmorCandidates, searchAndSpeed, test as fitBuild } from './logic';
import { normalizeResistanceTargets, totalResistances } from './elementalResistance';
import HEAD from '../data/compact/head.json';
import TALISMANS from '../data/compact/talisman.json';

const emptySet = (slots = [1, 1, 1], skills = {}, base = [0, 0, 0, 0, 0]) => ({
    names: [], slots, weaponSlots: [], skills, baseResistances: base, setSkills: {}, groupSkills: {}
});
const jewels = [
    { name: 'Test Dragon', type: 'armor', size: 1, skills: { 'Dragon Resistance': 1 }, amount: 3 },
    { name: 'Test Fire', type: 'armor', size: 1, skills: { 'Fire Resistance': 1 }, amount: 3 },
    { name: 'Test Health', type: 'armor', size: 1, skills: { 'Health Boost': 1 }, amount: 1 },
    { name: 'Test Defense', type: 'armor', size: 1, skills: { 'Defense Boost': 1 }, amount: 1 }
];
const configure = (customs = jewels) => {
    const all = configureSearchDecorations({ customDecorations: customs });
    return Object.fromEntries(customs.map(deco => [deco.name, all[deco.name]]));
};

describe('elemental resistance search', () => {
    it('normalizes blank targets without losing an explicit zero', () => {
        expect(normalizeResistanceTargets({ Dragon: 0, Fire: '', Water: '20', Ice: 'bad' }))
            .toEqual({ Dragon: 0, Water: 20 });
        expect(totalResistances([0, 0, 0, 0, -5], { 'Dragon Resistance': 8, 'Defense Boost': 6 }).Dragon).toBe(20);
    });
    it('fits resistance jewels jointly with requested skills and honors finite inventory', () => {
        const decos = configure();
        const params = { elementalResistances: { Dragon: 20 } };
        const result = fitBuild(emptySet([1, 1, 1, 1]), decos, { 'Health Boost': 1 }, params);
        expect(result.elementalResistances.Dragon).toBe(20);
        expect(result.decoNames).toHaveLength(4);
        expect(fitBuild(emptySet(), decos, { 'Health Boost': 1 }, params)).toBeNull();
        expect(fitBuild(emptySet([1, 1, 1, 1]), configure(jewels.map(j => ({ ...j, amount: 1 }))), {}, params)).toBeNull();
    });
    it('checks negative base resistances, multiple elements, no jewels, and reserved slots', () => {
        const decos = configure();
        expect(fitBuild(emptySet(), decos, {}, { elementalResistances: { Dragon: 20, Fire: 6 } })).toBeNull();
        expect(fitBuild(emptySet(), {}, {}, { elementalResistances: { Dragon: 20 } })).toBeNull();
        expect(fitBuild(emptySet([], {}, [0, 0, 0, 0, -1]), decos, {},
            { elementalResistances: { Dragon: 0 } })).toBeNull();
        expect(fitBuild(emptySet(), decos, {}, { elementalResistances: { Dragon: 20 },
            recommendationSlots: { armor: [1] } })).toBeNull();
    });
    it('can use Defense Boost to reach a resistance threshold', () => {
        const result = fitBuild(emptySet([1], { 'Defense Boost': 3 }, [0, 0, 0, 0, 17]), configure(jewels.filter(j => j.name === 'Test Defense')), {},
            { elementalResistances: { Dragon: 20 } });
        expect(result.decoNames).toEqual(['Test Defense']);
        expect(result.elementalResistances.Dragon).toBe(20);
    });
    it('does not merge armor with different resistances when filtering', () => {
        const piece = resistance => ['head', {}, [], [1], 10, [0, 0, 0, 0, resistance], 'high', []];
        const entries = [['weak', piece(-3)], ['strong', piece(3)]];
        expect(groupEquivalentArmorCandidates(entries, {}, {}, {}, null, true).representatives).toHaveLength(2);
        expect(buildSearchCacheKey({ elementalResistances: { Dragon: 0 } }))
            .not.toBe(buildSearchCacheKey({ elementalResistances: {} }));
    });
    it('returns only builds meeting the minimum through the full optimizer', async() => {
        const [name, head] = Object.entries(HEAD).find(([, piece]) => piece[6] === 'high' && piece[3].length >= 1);
        const params = { mandatoryArmor: [name], blacklistedArmorTypes: ['chest', 'arms', 'waist', 'legs', 'talisman'],
            customDecorations: [{ name: 'Test Dragon 3', type: 'armor', size: 1, skills: { 'Dragon Resistance': 3 }, amount: 1 }],
            elementalResistances: { Dragon: head[5][4] + 20 }, limit: 1, findOne: true };
        const response = await searchAndSpeed(params);
        expect(response.results).toHaveLength(1);
        expect(response.results[0].elementalResistances.Dragon).toBeGreaterThanOrEqual(params.elementalResistances.Dragon);
        expect(response.results[0].skills['Dragon Resistance']).toBeGreaterThanOrEqual(3);
        const impossible = await searchAndSpeed({ ...params, elementalResistances: { Dragon: 100 } });
        expect(impossible.results).toHaveLength(0);
    });
    it('finds a resistance-only build without pinning equipment', async() => {
        const response = await searchAndSpeed({ elementalResistances: { Dragon: 20 },
            limit: 1, findOne: true, maxSearchMs: 12000, useOnlyOwnedTalismans: true });
        expect(response.results.length).toBeGreaterThan(0);
        expect(response.results[0].elementalResistances.Dragon).toBeGreaterThanOrEqual(20);
    }, 20000);
    it('excludes multiple custom charms and does not reuse blacklisted prior results', async() => {
        const params = { customTalismans: [
            { name: 'Owned A', skills: { 'Fire Resistance': 1 }, slots: [] },
            { name: 'Owned B', skills: { 'Fire Resistance': 1 }, slots: [] },
            { name: 'Owned C', skills: { 'Fire Resistance': 1 }, slots: [] }
        ], useOnlyOwnedTalismans: true, skills: { 'Fire Resistance': 1 },
        blacklistedArmorTypes: ['head', 'chest', 'arms', 'waist', 'legs'],
        blacklistedArmor: [...Object.keys(TALISMANS), 'Owned A', 'Owned B'], findOne: true, limit: 1 };
        const response = await searchAndSpeed(params);
        expect(response.results[0].armorNames[5]).toBe('Owned C');
        expect(extendPriorResults(response.results, { ...params, blacklistedArmor: ['Owned C'] })).toEqual([]);
    });
});
