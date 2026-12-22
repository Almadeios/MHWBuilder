import games from '../data/game-profiles.json';

// Legacy unprefixed keys belong exclusively to MHW. Never migrate or delete
// them on game selection; future MHWA data uses its own namespace.
export const gameStorageKey = (game, key) => {
    if (!Object.hasOwn(games, game)) { throw new Error(`Unknown game: ${game}`); }
    return `${games[game].storagePrefix}${key}`;
};

export const readGameData = (game, key, fallback = null) => {
    try {
        const value = localStorage.getItem(gameStorageKey(game, key));
        return value === null ? fallback : JSON.parse(value);
    } catch { return fallback; }
};

export const writeGameData = (game, key, value) => {
    try {
        localStorage.setItem(gameStorageKey(game, key), JSON.stringify(value));
        return true;
    } catch { return false; }
};

export const selectedGameKey = 'builder:selected-game';
export const getInitialGame = () => {
    const params = new URLSearchParams(window.location.search);
    const explicitGame = params.get('game');
    if (Object.hasOwn(games, explicitGame)) { return explicitGame; }
    // Old links contain base-game IDs and must always open the base game.
    if (params.has('set') || params.has('skills') || params.has('sf')) { return 'mhw'; }
    try {
        const stored = localStorage.getItem(selectedGameKey);
        return Object.hasOwn(games, stored) ? stored : 'mhw';
    } catch { return 'mhw'; }
};
