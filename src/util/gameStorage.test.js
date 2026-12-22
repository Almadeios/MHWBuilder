import { getInitialGame, gameStorageKey, readGameData, selectedGameKey, writeGameData } from './gameStorage';

beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/MHWBuilder/');
});

test('keeps existing MHW inventory, builds, blacklist and charms separate from MHWA', () => {
    for (const key of ['decoInventory', 'savedSets', 'blacklistedArmor', 'customTalismans']) {
        const legacy = { source: 'mhw', key };
        localStorage.setItem(key, JSON.stringify(legacy));
        expect(readGameData('mhw', key)).toEqual(legacy);
        expect(readGameData('mhwa', key)).toBeNull();
        expect(writeGameData('mhwa', key, { source: 'mhwa' })).toBe(true);
        expect(readGameData('mhw', key)).toEqual(legacy);
        expect(readGameData('mhwa', key)).toEqual({ source: 'mhwa' });
    }
});

test('remembers the game but treats legacy shared IDs as MHW', () => {
    expect(getInitialGame()).toBe('mhw');
    localStorage.setItem(selectedGameKey, 'mhwa');
    expect(getInitialGame()).toBe('mhwa');
    window.history.replaceState({}, '', '/MHWBuilder/?set=123');
    expect(getInitialGame()).toBe('mhw');
    window.history.replaceState({}, '', '/MHWBuilder/?game=mhwa&set=123');
    expect(getInitialGame()).toBe('mhwa');
});

test('rejects unknown storage namespaces', () => {
    expect(() => gameStorageKey('unknown', 'savedSets')).toThrow('Unknown game');
});
