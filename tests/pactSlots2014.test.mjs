import assert from 'node:assert/strict';

import { it } from 'vitest';

import { loadEngineBundle } from './helpers/engineBundle.mjs';

const engine = await loadEngineBundle(
  `export * from './src/engine/spellSlotTable.ts';
   export * from './src/engine/spellUtils.ts';`,
);

/**
 * Ячейки договора записи класса строкой «сколько×круг».
 *
 * @param {object} entry - запись класса
 * @returns {string} ячейки
 */
function pactOf(entry) {
  const { max, level } = engine.getPactSlotInfo([entry]);

  return `${max}x${level}`;
}

/** Монах со старого листа: компендиум записал его заклинателем договора */
const oldMonk = {
  classKey: 'monk',
  level: 5,
  casterType: 'pact',
  spellcastingAbility: 'constitution',
};

it('монах со старого листа остаётся без ячеек и характеристики', () => {
  const actor = { entityType: 'actor', system: { classes: [oldMonk] } };

  assert.equal(pactOf(oldMonk), '0x0');
  assert.equal(engine.getMaxSpellSlotLevel(actor), 0);
  assert.equal(engine.findSpellcastingAbility(actor), null);
});

it('монах не закрывает собой ячейки колдуна', () => {
  const warlock = { classKey: 'warlock', level: 3, casterType: 'pact' };

  assert.deepEqual(engine.getPactSlotInfo([oldMonk, warlock]), {
    max: 2,
    level: 2,
  });
});

it('шаман получает ячейки со 2 уровня, колдун — с 1', () => {
  const at = (classKey, level) =>
    pactOf({
      classKey,
      level,
      casterType: 'pact',
      spellcastingStartLevel: 1,
    });

  assert.equal(at('shaman', 1), '0x0');
  assert.equal(at('shaman', 2), '2x1');
  assert.equal(at('shaman', 11), '3x5');
  assert.equal(at('warlock', 1), '1x1');
});

it('подклассы с магией договора растут по своим таблицам', () => {
  const at = (classKey, subclassKey, level, saved = {}) =>
    pactOf({ classKey, subclassKey, level, ...saved });

  assert.equal(at('alternate_monk', 'wu_jen', 2), '0x0');
  assert.equal(at('alternate_monk', 'wu_jen', 4), '2x1');
  assert.equal(at('alternate_monk', 'wu_jen', 20), '2x4');
  assert.equal(at('blood_hunter', 'profane_soul', 4), '1x1');
  assert.equal(at('blood_hunter', 'profane_soul', 11), '2x3');
  assert.equal(at('commoner', 'old_timer', 7), '2x2');

  // Запись, сделанная уже с исправленным компендиумом
  assert.equal(
    at('blood_hunter', 'profane_soul', 5, {
      casterType: 'pact',
      spellcastingAbility: 'wisdom',
      spellcastingStartLevel: 3,
    }),
    '2x1',
  );
});

it('у подкласса с магией договора характеристика — Мудрость', () => {
  const actorAt = (level) => ({
    entityType: 'actor',
    system: {
      classes: [
        { classKey: 'blood_hunter', subclassKey: 'profane_soul', level },
      ],
    },
  });

  assert.equal(engine.findSpellcastingAbility(actorAt(2)), null);
  assert.equal(engine.findSpellcastingAbility(actorAt(3)), 'wisdom');
  assert.deepEqual(engine.getAvailableSpellLevels(actorAt(3), 1), [1]);
});
