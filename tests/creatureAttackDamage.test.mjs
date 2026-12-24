import assert from 'node:assert/strict';

import { it } from 'vitest';

import { fixCompendiumRecord } from '../scripts/lib/compendiumFixes.mjs';
import { parseAttackDamage } from '../scripts/lib/creatureAttackDamage.mjs';

const ATTACK_INTRO =
  'Рукопашная атака оружием: +4 к попаданию, досягаемость 5 фт., одна цель.';

/**
 * Урон из текста попадания.
 *
 * @param {string} hitText - текст после «Попадание:»
 */
function parseHit(hitText) {
  return parseAttackDamage([`${ATTACK_INTRO} Попадание: ${hitText}`]);
}

/**
 * Существо с одной атакой после правок скачивания.
 *
 * @param {string} hitText - текст после «Попадание:»
 * @param {object[]} [damageParts] - урон, разобранный сайтом
 * @param {object} [overrides] - остальные поля атаки
 */
function fixAttack(hitText, damageParts, overrides = {}) {
  const record = {
    type: 'creature',
    system: {
      abilities: { dexterity: 10 },
      actions: [
        {
          name: 'Укус',
          description: [`${ATTACK_INTRO} Попадание: ${hitText}`],
          attackBonus: 4,
          ...(damageParts && { damageParts }),
          ...overrides,
        },
      ],
    },
  };

  return {
    original: record,
    fixed: fixCompendiumRecord(record),
  };
}

it('reads both word orders, minus signs and markup', () => {
  const slashing = [{ formula: '1к8+3', type: 'slashing' }];

  assert.deepEqual(parseHit('Рубящий урон 7 (1к8 + 3).'), slashing);
  assert.deepEqual(parseHit('7 (1к8 + 3) рубящего урона.'), slashing);

  assert.deepEqual(
    parseHit('7&nbsp;(1к8 + 3) режущего <b>урона</b>.'),
    slashing,
  );

  assert.deepEqual(parseHit('Колющий урон 2 (1к4 − 1).'), [
    { formula: '1к4-1', type: 'piercing' },
  ]);
});

it('reads flat damage without taking the type for a die', () => {
  assert.deepEqual(parseHit('1 колющего урона.'), [
    { formula: '1', type: 'piercing' },
  ]);

  assert.deepEqual(parseHit('4 дробящего урона.'), [
    { formula: '4', type: 'bludgeoning' },
  ]);
});

it('reads extra dice inside the brackets', () => {
  assert.deepEqual(parseHit('Рубящий урон 15 (1к12+4 плюс 1к8).'), [
    { formula: '1к12+4+1к8', type: 'slashing' },
  ]);
});

it('reads every unconditional part', () => {
  assert.deepEqual(
    parseHit(
      '20 (2к10 + 9) колющего урона, плюс 7 (2к6) урона некротической энергией и урон огнём 3 (1к6). Если цель — существо, она получает 10 (3к6) урона ядом.',
    ),
    [
      { formula: '2к10+9', type: 'piercing' },
      { formula: '2к6', type: 'necrotic' },
      { formula: '1к6', type: 'fire' },
    ],
  );
});

it('leaves conditional parts in the text', () => {
  const base = [{ formula: '1к6+2', type: 'piercing' }];

  for (const tail of [
    ' плюс 7 (2к6) урона огнём, если цель горит.',
    ', и 10 (3к6) урона ядом при провале спасброска.',
    ', или 6 (1к8 + 2) колющего урона при использовании двумя руками.',
    ', и цель становится схваченной.',
  ]) {
    assert.deepEqual(parseHit(`5 (1к6 + 2) колющего урона${tail}`), base);
  }

  assert.deepEqual(parseHit('Цель становится опутанной.'), []);
  assert.deepEqual(parseHit('1 колющего урона если в форме ворона.'), []);
});

it('fills an attack without damage and leaves the source record alone', () => {
  const { original, fixed } = fixAttack('Рубящий урон 5 (1к6 + 2).');

  assert.deepEqual(fixed.system.actions[0].damageParts, [
    { formula: '1к6+2', type: 'slashing' },
  ]);

  assert.equal('damageParts' in original.system.actions[0], false);
});

it('restores the type and the part lost by the site', () => {
  const { fixed } = fixAttack(
    'Колющий урон 8 (1к10 + 3) плюс урон электричеством 3 (1к6).',
    [{ formula: '1к10+3', type: 'lightning' }],
  );

  assert.deepEqual(fixed.system.actions[0].damageParts, [
    { formula: '1к10+3', type: 'piercing' },
    { formula: '1к6', type: 'lightning' },
  ]);
});

it('skips the alternative and reads the part after it', () => {
  const longsword = { formula: '1к8+1', type: 'slashing' };
  const radiant = { formula: '4к6', type: 'radiant' };

  for (const alternative of [
    ' или 6 (1к10 + 1) рубящего урона, если используется двумя руками,',
    ', либо, если находится в увеличенном состоянии, 10 (2к8 + 1) рубящего урона,',
    ' (колющего в облике паука)',
  ]) {
    assert.deepEqual(
      parseHit(
        `5 (1к8 + 1) рубящего урона${alternative} плюс 14 (4к6) урона излучением.`,
      ),
      [longsword, radiant],
    );
  }

  assert.deepEqual(
    parseHit(
      '5 (1к8 + 1) рубящего урона плюс 14 (4к6) урона излучением, или 10 (2к8 + 1) рубящего урона плюс 28 (8к6) урона излучением при увеличенном размере.',
    ),
    [longsword, radiant],
  );

  assert.deepEqual(
    parseHit(
      '5 (1к8 + 1) рубящего урона или 6 (1к10 + 1) рубящего урона, если используется двумя руками, плюс 14 (4к6) урона излучением, если цель — нежить.',
    ),
    [longsword],
  );
});

it('drops conditional damage the site adds to every hit', () => {
  const base = { formula: '1к6+4', type: 'piercing' };

  for (const [tail, extra] of [
    [
      '. Если бык переместился, цель получает ещё 7 (2к6) колющего урона.',
      { formula: '2к6', type: 'piercing' },
    ],
    [
      ', и цель схвачена. До окончания захвата она получает 7 (1к6 + 4) колющего урона в начале каждого хода.',
      base,
    ],
  ]) {
    const { fixed } = fixAttack(`7 (1к6 + 4) колющего урона${tail}`, [
      base,
      extra,
    ]);

    assert.deepEqual(fixed.system.actions[0].damageParts, [base]);
  }
});

it('keeps damage that matches the text or cannot be read from it', () => {
  const same = fixAttack('7 (1к6 + 4) колющего урона.', [
    { formula: '1к6+4', type: 'piercing' },
  ]);

  assert.equal(same.fixed, same.original);

  const unknownType = fixAttack('10 (3к6) урона случайного типа.', [
    { formula: '3к6' },
  ]);

  assert.equal(unknownType.fixed, unknownType.original);
});

it('does not touch actions without an attack roll', () => {
  const { original, fixed } = fixAttack(
    'Рубящий урон 5 (1к6 + 2).',
    undefined,
    { attackBonus: undefined },
  );

  assert.equal(fixed, original);
});

it('fills legendary attacks', () => {
  const record = {
    type: 'creature',
    system: {
      legendary: {
        count: 3,
        actions: [
          {
            description: ['Попадание: 5 (1к6 + 2) колющего урона.'],
            attackBonus: 4,
          },
        ],
      },
    },
  };

  const { legendary } = fixCompendiumRecord(record).system;

  assert.equal(legendary.count, 3);

  assert.deepEqual(legendary.actions[0].damageParts, [
    { formula: '1к6+2', type: 'piercing' },
  ]);
});
