import assert from 'node:assert/strict';

import { it } from 'vitest';

import { fixCompendiumRecord } from '../scripts/lib/compendiumFixes.mjs';

/**
 * Существо выгрузки сайта.
 *
 * @param {number} dexterity - значение Ловкости
 * @param {number} initiativeBonus - добавка к инициативе из выгрузки
 */
function createCreature(dexterity, initiativeBonus) {
  return {
    type: 'creature',
    id: 'goblin',
    system: { abilities: { dexterity }, initiativeBonus },
  };
}

it('subrace increases are marked as full', () => {
  const subrace = {
    type: 'species',
    key: 'elf-high',
    parentKey: 'elf',
    featData: { abilityScoreIncrease: { fixed: { dexterity: 2 } } },
  };

  assert.equal(fixCompendiumRecord(subrace).fullAbilityIncreases, true);
  assert.equal('fullAbilityIncreases' in subrace, false);
});

it('race and subrace without increases stay as they are', () => {
  const race = {
    type: 'species',
    key: 'elf',
    featData: { abilityScoreIncrease: { fixed: { dexterity: 2 } } },
  };

  const subrace = { type: 'species', key: 'human-gur', parentKey: 'human' };

  assert.equal(fixCompendiumRecord(race), race);
  assert.equal(fixCompendiumRecord(subrace), subrace);
});

it('monk is not a caster, shaman casts from level 2', () => {
  const monk = {
    type: 'class',
    key: 'monk',
    spellcasting: { type: 'pact', ability: 'constitution', startLevel: 1 },
  };

  const shaman = {
    type: 'class',
    key: 'shaman',
    spellcasting: { type: 'pact', ability: 'wisdom', startLevel: 1 },
  };

  const warlock = { ...shaman, key: 'warlock' };

  assert.equal(fixCompendiumRecord(monk).spellcasting, null);
  assert.equal(fixCompendiumRecord(shaman).spellcasting.startLevel, 2);
  assert.equal(fixCompendiumRecord(warlock), warlock);
});

it('pact subclasses become casters, already marked ones stay', () => {
  const marked = { key: 'wu_jen', spellcasting: { type: 'third' } };
  const other = { key: 'open_hand' };

  const fixed = fixCompendiumRecord({
    type: 'class',
    key: 'blood_hunter',
    subclasses: [{ key: 'profane_soul' }, marked, other],
  });

  assert.deepEqual(fixed.subclasses[0].spellcasting, {
    type: 'pact',
    ability: 'wisdom',
    startLevel: 3,
  });

  assert.equal(fixed.subclasses[1], marked);
  assert.equal(fixed.subclasses[2], other);
});

it('dexterity is removed from the creature initiative bonus', () => {
  for (const [dexterity, bonus] of [
    [14, 2],
    [7, -2],
  ]) {
    const fixed = fixCompendiumRecord(createCreature(dexterity, bonus));

    assert.equal(fixed.system.initiativeBonus, 0);
    assert.equal(fixed.system.abilities.dexterity, dexterity);
  }
});

it('a real initiative bonus and other records are left alone', () => {
  const alert = createCreature(14, 5);
  const spell = { type: 'spell', id: 'fireball' };

  assert.equal(fixCompendiumRecord(alert), alert);
  assert.equal(fixCompendiumRecord(spell), spell);
});
