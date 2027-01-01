import assert from 'node:assert/strict';

import { it } from 'vitest';

import { loadEngineBundle } from './helpers/engineBundle.mjs';

const engine = await loadEngineBundle(
  `export * from './src/engine/spellSlotTable.ts';`,
);

/**
 * Запись класса листа.
 *
 * @param {string} classKey - ключ класса
 * @param {number} level - уровень в классе
 * @param {string} casterType - тип заклинателя
 * @returns {object} запись класса
 */
function entry(classKey, level, casterType) {
  return { classKey, level, casterType };
}

it('паладин 2014 на 1 уровне без ячеек', () => {
  assert.deepEqual(
    engine.getSpellSlots('half', 1),
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  );
});

it('паладин 2014 получает ячейки со 2 уровня', () => {
  assert.deepEqual(
    engine.getSpellSlots('half', 2),
    [2, 0, 0, 0, 0, 0, 0, 0, 0],
  );

  assert.deepEqual(
    engine.getSpellSlots('half', 5),
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
  );

  assert.deepEqual(
    engine.getSpellSlots('half', 20),
    [4, 3, 3, 3, 2, 0, 0, 0, 0],
  );
});

it('в мультиклассе половинный заклинатель округляет вниз', () => {
  const classes = [entry('paladin', 5, 'half'), entry('ranger', 3, 'half')];

  assert.equal(
    engine.getMulticlassCasterLevel(
      classes,
      engine.buildCasterTypeMap(classes),
    ),
    3,
  );
});

it('паладин 1 уровня не добавляет ячеек волшебнику', () => {
  const classes = [entry('wizard', 3, 'full'), entry('paladin', 1, 'half')];

  assert.deepEqual(
    engine.computeSpellSlots(classes, engine.buildCasterTypeMap(classes)),
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
  );
});

/**
 * Ячейки листа с этими классами.
 *
 * @param {...object} classes - записи классов
 * @returns {number[]} ячейки по кругам
 */
function slotsOf(...classes) {
  return engine.computeSpellSlots(classes, engine.buildCasterTypeMap(classes));
}

it('изобретатель получает две ячейки на 1 уровне, дальше идёт по общей таблице', () => {
  assert.deepEqual(
    slotsOf(entry('artificer', 1, 'half')),
    [2, 0, 0, 0, 0, 0, 0, 0, 0],
  );

  assert.deepEqual(
    slotsOf(entry('artificer', 2, 'half')),
    [2, 0, 0, 0, 0, 0, 0, 0, 0],
  );

  assert.deepEqual(
    slotsOf(entry('artificer', 5, 'half')),
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
  );

  assert.deepEqual(
    slotsOf(entry('paladin', 1, 'half')),
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  );
});

it('изобретатель в мультиклассе округляет половину уровня вверх', () => {
  // Волшебник 3 + изобретатель 1 — заклинатель 4 уровня
  assert.deepEqual(
    slotsOf(entry('wizard', 3, 'full'), entry('artificer', 1, 'half')),
    [4, 3, 0, 0, 0, 0, 0, 0, 0],
  );

  // Изобретатель 3 + паладин 3: 2 + 1
  assert.deepEqual(
    slotsOf(entry('artificer', 3, 'half'), entry('paladin', 3, 'half')),
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
  );
});

it('уровень начала магии из записи листа важнее ключа класса', () => {
  const copy = {
    ...entry('artificer-copy', 1, 'half'),
    spellcastingStartLevel: 1,
  };

  assert.deepEqual(slotsOf(copy), [2, 0, 0, 0, 0, 0, 0, 0, 0]);

  assert.deepEqual(
    slotsOf({ ...copy, classKey: 'artificer', spellcastingStartLevel: 2 }),
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  );
});

const prepared = await loadEngineBundle(
  `export * from './src/engine/preparedSpells.ts';`,
);

/** Класс без колонки подготовки — как жрец, друид, волшебник и паладин 2014. */
const noPreparedColumn = () => ({ tableColumns: [], levelTable: [] });

it('жрец 2014 готовит модификатор Мудрости плюс уровень', () => {
  assert.equal(
    prepared.getClassPreparedValue(
      [{ level: 3, casterType: 'full', spellcastingAbility: 'wisdom' }],
      noPreparedColumn,
      'spells',
      { wisdom: 3 },
    ),
    6,
  );
});

it('паладин 2014 готовит Харизму плюс половину уровня и только со 2 уровня', () => {
  const paladin = (level) => [
    { level, casterType: 'half', spellcastingAbility: 'charisma' },
  ];

  assert.equal(
    prepared.getClassPreparedValue(paladin(1), noPreparedColumn, 'spells', {
      charisma: 3,
    }),
    null,
  );

  assert.equal(
    prepared.getClassPreparedValue(paladin(5), noPreparedColumn, 'spells', {
      charisma: 3,
    }),
    5,
  );
});

it('изобретатель готовит заклинания с 1 уровня, половина уровня округляется вниз', () => {
  const artificerDefinition = () => ({
    tableColumns: [],
    levelTable: [],
    spellcasting: { type: 'half', ability: 'intelligence', startLevel: 1 },
  });

  const limitAt = (level, intelligence) =>
    prepared.getClassPreparedValue(
      [{ level, casterType: 'half', spellcastingAbility: 'intelligence' }],
      artificerDefinition,
      'spells',
      { intelligence },
    );

  assert.equal(limitAt(1, 3), 3);
  assert.equal(limitAt(2, 3), 4);
  assert.equal(limitAt(3, 3), 4);
  assert.equal(limitAt(1, 0), 1);
});

it('паладин с записью класса из компендиума на 1 уровне не готовит', () => {
  assert.equal(
    prepared.getClassPreparedValue(
      [{ level: 1, casterType: 'half', spellcastingAbility: 'charisma' }],
      () => ({
        tableColumns: [],
        levelTable: [],
        spellcasting: { type: 'half', ability: 'charisma', startLevel: 2 },
      }),
      'spells',
      { charisma: 3 },
    ),
    null,
  );
});

it('формула подготовки не опускается ниже одного', () => {
  assert.equal(
    prepared.getClassPreparedValue(
      [{ level: 1, casterType: 'full', spellcastingAbility: 'intelligence' }],
      noPreparedColumn,
      'spells',
      { intelligence: -1 },
    ),
    1,
  );
});

it('следопыт 2014 берёт предел из колонки «Известные заклинания»', () => {
  assert.equal(
    prepared.getClassPreparedValue(
      [{ level: 3, casterType: 'half', spellcastingAbility: 'wisdom' }],
      () => ({
        tableColumns: [{ key: 'spellsKnown', label: 'Известные заклинания' }],
        levelTable: [
          { level: 2, spellsKnown: '2' },
          { level: 3, spellsKnown: '3' },
        ],
      }),
      'spells',
      { wisdom: 3 },
    ),
    3,
  );
});
