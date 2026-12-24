/**
 * Правки записей сайта при скачивании компендиума 2014.
 *
 * Сайт и система по-разному понимают два поля, и без перевода лист считает
 * одно и то же число дважды:
 *
 * - прибавки характеристик подрасы: сайт пишет их ПОЛНЫМИ, вместе с прибавками
 *   расы (высший эльф: +2 Ловкости и +1 Интеллекта), а система складывает расу
 *   и подрасу;
 * - `initiativeBonus` существа: сайт пишет туда модификатор Ловкости, а в
 *   системе это добавка СВЕРХ Ловкости.
 *
 * Урон атак существ, который сайт не разобрал, читает из описаний
 * `creatureAttackDamage.mjs`.
 */

import { fillCreatureAttackDamage } from './creatureAttackDamage.mjs';

/** Значение характеристики, если в записи его нет */
const DEFAULT_ABILITY_SCORE = 10;

/**
 * Помечает прибавки подрасы полными: по этой пометке система не прибавляет к
 * ним прибавки расы. Вычесть расу из числа нельзя: часть подрас прибавки не
 * дополняет, а заменяет — вариант человека вместо «+1 ко всему» выбирает две.
 *
 * @param record - запись расы или подрасы
 * @returns запись с пометкой либо та же запись, если помечать нечего
 */
function markFullAbilityIncreases(record) {
  if (!record.parentKey || !record.featData?.abilityScoreIncrease) {
    return record;
  }

  return { ...record, fullAbilityIncreases: true };
}

/**
 * Убирает модификатор Ловкости из добавки к инициативе существа. Трогает
 * только точное совпадение: если сайт начнёт отдавать ноль или настоящую
 * добавку другого размера, правка сама перестанет действовать.
 *
 * @param record - запись существа
 * @returns запись без лишней Ловкости либо та же запись
 */
function removeDexterityFromInitiative(record) {
  const { system } = record;
  const dexterity = system?.abilities?.dexterity ?? DEFAULT_ABILITY_SCORE;
  const modifier = Math.floor((dexterity - DEFAULT_ABILITY_SCORE) / 2);

  if (modifier === 0 || system?.initiativeBonus !== modifier) {
    return record;
  }

  return { ...record, system: { ...system, initiativeBonus: 0 } };
}

/**
 * Приводит запись сайта к тому, как её читает система. Исходная запись не
 * меняется.
 *
 * @param record - запись из выгрузки сайта
 * @returns запись для пака
 */
export function fixCompendiumRecord(record) {
  switch (record.type) {
    case 'species':
      return markFullAbilityIncreases(record);
    case 'creature':
      return fillCreatureAttackDamage(removeDexterityFromInitiative(record));
    default:
      return record;
  }
}
