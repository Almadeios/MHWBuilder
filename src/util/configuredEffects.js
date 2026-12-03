import definitions from '../data/skill-effects.json';
import options from '../data/effect-options.json';

export const configuredEffectNames = Object.keys(definitions);
export const hasConfiguredEffects = name => Object.hasOwn(definitions, name);
export const configuredResistanceSkills = Object.fromEntries(Object.entries(definitions)
    .filter(([, definition]) => definition.kind === 'skills' && definition.effects.some(effect => effect.field.startsWith('resistance_')))
    .map(([name, definition]) => [name, Math.max(...definition.effects.map(effect => effect.values.length))]));
export const resistanceSkillsForElements = elements => Object.fromEntries(Object.entries(configuredResistanceSkills)
    .filter(([name]) => definitions[name].effects.some(effect => elements.some(element => effect.field === `resistance_${element}`))));
export const hasConfiguredResistance = Object.values(definitions).some(definition =>
    definition.effects.some(effect => effect.field.startsWith('resistance_'))) ||
    ['Fire Resistance', 'Water Resistance', 'Thunder Resistance', 'Ice Resistance', 'Dragon Resistance', 'Defense Boost'].some(hasConfiguredEffects);

export const effectContext = (result = {}) => ({ skills: result.skills || {},
    setSkills: result.setSkillPoints || result.setSkills || {},
    groupSkills: result.groupSkillPoints || result.groupSkills || {}, conditions: result.conditions || {} });

export const applyConfiguredDefense = (defense, result = {}) => {
    const effects = evaluateConfiguredEffects(effectContext(result));
    const sum = field => effects.filter(effect => effect.field === field).reduce((total, effect) => total + effect.contribution, 0);
    const adjust = value => Math.floor(value * (1 + sum('defense_percent')) + sum('defense_flat'));
    return { ...defense, base: adjust(defense.base), upgraded: adjust(defense.upgraded) };
};

export const configuredConditionOptions = (skills = {}) => {
    const ids = new Set();
    for (const [name, definition] of Object.entries(definitions)) {
        if (!skills[name] && !skills[definition.skill]) { continue; }
        definition.effects.forEach(effect => {
            if (effect.condition !== 'always') { ids.add(effect.condition); }
        });
    }
    return [...ids].map(id => ({ id, displayLabel: options.conditions[id] }));
};

export const evaluateConfiguredEffects = ({ skills = {}, setSkills = {}, groupSkills = {},
    conditions = {}, elementType = 'None' } = {}) => Object.entries(definitions).flatMap(([name, definition]) => {
    let level = skills[name] || 0;
    if (definition.kind !== 'skills') {
        const points = (definition.kind === 'set-skills' ? setSkills : groupSkills)[name] || 0;
        level = definition.thresholds.filter(threshold => points >= threshold).length;
    }
    if (!level) { return []; }
    return definition.effects.filter(effect => !effect.element || effect.element === 'Any' || effect.element === elementType)
        .map(effect => {
            const active = effect.condition === 'always' || Boolean(conditions[effect.condition]) ||
                effect.condition === 'wound' && Boolean(conditions.weak_point_and_wound);
            const percentage = ['raw_percent', 'post_raw_percent', 'crit_bonus', 'element_percent', 'defense_percent'].includes(effect.field);
            const amount = effect.values[Math.min(level, effect.values.length) - 1] || 0;
            return { skill: name, sourceSkill: definition.skill, level, field: effect.field,
                condition: effect.condition === 'always' ? undefined : effect.condition,
                conditionLabel: options.conditions[effect.condition], active,
                contribution: active ? amount / (percentage ? 100 : 1) : 0 };
        });
});
