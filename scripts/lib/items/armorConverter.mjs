/**
 * Доспехи и щиты сайта в записи системы.
 */

import armorBaseTypes from '../../../src/engine/armor-base-types.json' with { type: 'json' };
import { createItemEnvelope } from './itemFields.mjs';

const ARMOR_BASE_KEYS = new Set(armorBaseTypes.map(({ key }) => key));

/** Сколько Ловкости добавляет средний доспех */
const MEDIUM_MAX_DEXTERITY = 2;

/**
 * Предел модификатора Ловкости к КД.
 *
 * @param category - категория доспеха
 * @returns предел; `null` — без предела
 */
function getMaxDexterity(category) {
  if (category === 'light') {
    return null;
  }

  return category === 'medium' ? MEDIUM_MAX_DEXTERITY : 0;
}

/**
 * Базовый вид доспеха системы: «Padded Armor» → `padded`.
 *
 * @param nameEn - английское название
 * @returns ключ вида либо `undefined`
 */
function findArmorBaseType(nameEn) {
  const key = nameEn
    .toLowerCase()
    .replace(/\s+armor$/, '')
    .replace(/[^a-z]+/g, '-');

  return ARMOR_BASE_KEYS.has(key) ? key : undefined;
}

/**
 * Запись доспеха или щита.
 *
 * @param entry - карточка `{ url, card }`
 * @param origin - адрес сайта
 * @returns запись системы
 */
export function convertArmor(entry, origin) {
  const { card } = entry;
  const envelope = createItemEnvelope(entry, { origin, srcSection: 'armors' });
  const category = card.typeRaw.toLowerCase();

  return {
    type: 'equipment',
    typeLabel: 'Снаряжение',
    section: 'armor',
    ...envelope,
    baseType: findArmorBaseType(envelope.nameEn),
    equipmentCategory: category,
    baseArmorAC: card.armorClassRaw,
    maxDexBonus: getMaxDexterity(category),
    stealthDisadvantage: Boolean(card.disadvantage),
    strengthRequirement: card.requirement ?? 0,
  };
}
