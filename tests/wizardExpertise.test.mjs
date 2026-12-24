import assert from 'node:assert/strict';

import { describe, it } from 'vitest';

import { loadEngineBundle } from './helpers/engineBundle.mjs';

/**
 * Мастер класса: пулы выборов видят владения, которые выдаст он сам, а
 * «Компетентность» поднимает выбранный навык до компетентности — раньше выбор
 * ложился простым владением.
 */

const engine = await loadEngineBundle("export * from './src/engine/index.ts';");

/** Выбор «Компетентности» плута */
const expertiseChoice = {
  key: 'expertise',
  type: 'skill',
  count: 2,
  grants: 'expertise',
  onlyIfProficient: true,
};

/**
 * Лист с заданными владениями.
 *
 * @param proficiencies - поля владений поверх пустых
 */
function sheetWith(proficiencies) {
  return {
    id: 'actor-1',
    system: {
      proficiencies: {
        armor: [],
        weapons: [],
        tools: [],
        languages: [],
        savingThrows: [],
        skills: {},
        ...proficiencies,
      },
    },
  };
}

describe('withPendingGrantedProficiencies', () => {
  it('дописывает все виды владений без повторов, не трогая исходный лист', () => {
    const original = sheetWith({
      weapons: ['dagger'],
      tools: ['thieves-tools'],
      skills: { stealth: 'expertise' },
    });

    const actor = engine.withPendingGrantedProficiencies(original, [
      {
        skillProficiencies: ['stealth', 'acrobatics'],
        weaponProficiencies: ['dagger', 'martial:finesse'],
        toolProficiencies: ['thieves-tools', 'lute'],
        languages: ['Эльфийский'],
        savingThrowProficiencies: ['dexterity'],
        armorProficiencies: ['leather'],
      },
      null,
      undefined,
    ]);

    assert.deepEqual(original.system.proficiencies.weapons, ['dagger']);

    assert.deepEqual(original.system.proficiencies.skills, {
      stealth: 'expertise',
    });

    const proficiencies = actor.system.proficiencies;

    // Компетентность не понижается до владения
    assert.deepEqual(proficiencies.skills, {
      stealth: 'expertise',
      acrobatics: 'proficient',
    });

    // Ключ по свойству ложится конкретными видами
    assert.deepEqual(proficiencies.weapons, [
      'dagger',
      'rapier',
      'scimitar',
      'shortsword',
      'whip',
    ]);

    assert.deepEqual(proficiencies.tools, ['thieves-tools', 'lute']);
    assert.deepEqual(proficiencies.languages, ['Эльфийский']);
    assert.deepEqual(proficiencies.savingThrows, ['dexterity']);
    assert.deepEqual(proficiencies.armor, ['leather']);
  });

  it('без новых владений возвращает тот же лист', () => {
    const original = sheetWith({ weapons: ['dagger'] });

    assert.equal(
      engine.withPendingGrantedProficiencies(original, [
        { weaponProficiencies: [] },
        null,
      ]),
      original,
    );
  });

  it('«не владеете» не предлагает выданное мастером', () => {
    const toolChoice = {
      key: 'tool',
      type: 'tool',
      count: 1,
      onlyIfNotProficient: true,
      options: [
        { value: 'lute', name: 'Лютня' },
        { value: 'drum', name: 'Барабан' },
      ],
    };

    const actor = engine.withPendingGrantedProficiencies(sheetWith({}), [
      { toolProficiencies: ['lute'] },
    ]);

    assert.deepEqual(
      engine
        .resolveFeatChoicePool(toolChoice, actor)
        .map((option) => option.value),
      ['drum'],
    );
  });
});

describe('ответ «Компетентности» ложится компетентностью', () => {
  it('выбранные навыки получают expertise, остальные не трогаются', () => {
    const actor = sheetWith({
      skills: { acrobatics: 'proficient', stealth: 'proficient' },
    });

    const proficiencies = structuredClone(actor.system.proficiencies);

    engine.applyFeatChoiceSelections(
      proficiencies,
      { type: 'feat', choices: [expertiseChoice] },
      { expertise: ['stealth'] },
      actor,
    );

    assert.deepEqual(proficiencies.skills, {
      acrobatics: 'proficient',
      stealth: 'expertise',
    });
  });
});

describe('ответы вида в пуле его черты', () => {
  it('«Одарённый» не предлагает навык, названный «Умелостью»', () => {
    const skillfulData = {
      type: 'feat',
      choices: [{ key: 'skill', type: 'skill', count: 1 }],
    };

    const skilledChoice = {
      key: 'skilled',
      type: 'skill',
      count: 3,
      onlyIfNotProficient: true,
      options: [
        { value: 'stealth', name: 'Скрытность' },
        { value: 'insight', name: 'Проницательность' },
      ],
    };

    const actor = engine.withPendingGrantedProficiencies(sheetWith({}), [
      engine.featChoiceSelectionsAsGrant(skillfulData, { skill: ['stealth'] }),
    ]);

    assert.deepEqual(
      engine
        .resolveFeatChoicePool(skilledChoice, actor)
        .map((option) => option.value),
      ['insight'],
    );
  });
});
