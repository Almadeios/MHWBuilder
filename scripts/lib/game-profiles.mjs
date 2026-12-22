import fs from 'node:fs';

export const gameProfiles = JSON.parse(fs.readFileSync(new URL('../../src/data/game-profiles.json', import.meta.url), 'utf8'));
export const getGameProfile = (id = 'mhw') => {
    if (!Object.hasOwn(gameProfiles, id)) { throw new Error(`Unknown game: ${id}`); }
    return gameProfiles[id];
};
export const requireEditableGame = (id = 'mhw') => {
    const profile = getGameProfile(id);
    if (profile.status !== 'ready' || profile.ruleset !== 'mhw' || id !== 'mhw') {
        throw new Error(`${profile.label} is in preparation. Its own catalog format and rules must be implemented before editing or generating data.`);
    }
    return profile;
};
