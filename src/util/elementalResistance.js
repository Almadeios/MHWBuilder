import { configuredResistanceSkills, evaluateConfiguredEffects, hasConfiguredEffects } from './configuredEffects';
export const ELEMENTS = ['Fire', 'Water', 'Thunder', 'Ice', 'Dragon'];
export const RESISTANCE_BONUSES = [0, 6, 12, 20];
export const normalizeResistanceTargets = value => Object.fromEntries(ELEMENTS
    .filter(element => value?.[element] !== '' && value?.[element] !== null && value?.[element] !== undefined &&
        Number.isFinite(Number(value[element])))
    .map(element => [element, Math.trunc(Number(value[element]))]));
export const hasResistanceTargets = params => Object.keys(params.elementalResistances || {}).length > 0;
export const resistanceSkills = params => hasResistanceTargets(params) ? {
    ...Object.fromEntries(Object.keys(params.elementalResistances).map(element => [`${element} Resistance`, 3])),
    'Defense Boost': 7,
    ...configuredResistanceSkills
} : {};
export const defenseResistanceBonus = level => {
    if (level >= 6) { return 5; }
    return level >= 4 ? 3 : 0;
};
export const totalResistances = (base = [], skills = {}, bonuses = {}) => {
    const effects = evaluateConfiguredEffects({ ...bonuses, skills });
    return Object.fromEntries(ELEMENTS.map((element, index) => [element, (base[index] || 0) +
        (hasConfiguredEffects(`${element} Resistance`) ? 0 : RESISTANCE_BONUSES[Math.min(3, skills[`${element} Resistance`] || 0)]) +
        (hasConfiguredEffects('Defense Boost') ? 0 : defenseResistanceBonus(skills['Defense Boost'] || 0)) +
        effects.filter(effect => effect.field === `resistance_${element}`).reduce((total, effect) => total + effect.contribution, 0)
    ]));
};
export const sumPieceResistances = pieces => ELEMENTS.map((_, index) =>
    pieces.reduce((sum, piece) => sum + (piece?.[5]?.[index] || 0), 0));
// Keep resistance-relevant skills as well as base stats when compacting search states.
export const resistanceStateKey = pieces => JSON.stringify([
    sumPieceResistances(pieces),
    [...ELEMENTS.map(element => `${element} Resistance`), 'Defense Boost', ...Object.keys(configuredResistanceSkills)].map(skill =>
        pieces.reduce((sum, piece) => sum + (piece?.[1]?.[skill] || 0), 0)),
    pieces.map(piece => [piece?.[2], piece?.[7]])
]);
