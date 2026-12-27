/**
 * Собирает из карточек сайта записи предметов компендиума.
 */

import { convertArmor } from './armorConverter.mjs';
import { convertGear } from './gearConverter.mjs';
import { cleanName, toItemSlug } from './itemFields.mjs';
import { convertMagicItem } from './magicItemConverter.mjs';
import { siteMarkupToHtml } from './siteMarkup.mjs';
import {
  convertGearWeapon,
  convertWeapon,
  isWeaponStatLine,
} from './weaponConverter.mjs';

/**
 * Ключ для поиска одного предмета в двух разделах: «Crossbow, light» и «Light
 * Crossbow», «Studded Leather» и «Studded Leather Armor» — одно и то же.
 *
 * @param card - карточка сайта
 * @returns слова английского названия по алфавиту
 */
function toDuplicateKey(card) {
  return card.name.eng
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((word) => word && word !== 'armor')
    .sort()
    .join(' ');
}

/**
 * Проверяет, что идентификаторы не повторяются: записи с общим ключом затёрли
 * бы друг друга на диске.
 *
 * @param items - записи компендиума
 */
function assertUniqueIds(items) {
  const seen = new Set();

  for (const { id } of items) {
    if (seen.has(id)) {
      throw new Error(`Два предмета с одним идентификатором: ${id}`);
    }

    seen.add(id);
  }
}

/**
 * Превращает карточки сайта в записи компендиума.
 *
 * Оружие и доспехи сайт повторяет в «Снаряжении» — там лежит их описание, а
 * характеристики только в своём разделе. Повторы сливаются в одну запись.
 *
 * @param cards - карточки по разделам: `weapons`, `armors`, `items`, `magicItems`
 * @param origin - адрес сайта
 * @returns записи и адреса страниц-повторов: путь повтора → путь записи
 */
export function convertSiteItems(cards, origin) {
  const gearByKey = new Map(
    cards.items.map((entry) => [toDuplicateKey(entry.card), entry]),
  );

  const aliases = new Map();
  const duplicates = new Set();

  /**
   * Находит в «Снаряжении» повтор предмета и запоминает его адрес.
   *
   * @param entry - карточка оружия или доспеха
   * @param path - путь записи, которая остаётся
   * @returns карточка повтора либо `undefined`
   */
  const takeDuplicate = (entry, path) => {
    const duplicate = gearByKey.get(toDuplicateKey(entry.card));

    if (duplicate) {
      duplicates.add(duplicate);
      aliases.set(`/items/${toItemSlug(duplicate.url)}`, path);
    }

    return duplicate;
  };

  const weapons = cards.weapons.map((entry) => {
    const duplicate = takeDuplicate(entry, `/weapons/${toItemSlug(entry.url)}`);

    return convertWeapon(entry, {
      origin,
      gearDescription: siteMarkupToHtml(
        duplicate?.card.description?.filter(
          (block) => !isWeaponStatLine(block),
        ),
        origin,
      ),
    });
  });

  const armors = cards.armors.map((entry) => {
    takeDuplicate(entry, `/armors/${toItemSlug(entry.url)}`);

    return convertArmor(entry, origin);
  });

  const gearEntries = cards.items.filter((entry) => !duplicates.has(entry));

  const gearNames = new Map(
    gearEntries.map((entry) => {
      const srcUrl = toItemSlug(entry.url);

      return [srcUrl, { srcUrl, name: cleanName(entry.card.name.rus) }];
    }),
  );

  // Строка «Урон: 2к8 колющий» в описании есть только у оружия
  const gear = gearEntries.map(
    (entry) =>
      convertGearWeapon(entry, origin)
      ?? convertGear(entry, {
        origin,
        findItem: (slug) => gearNames.get(slug),
      }),
  );

  const plainItems = [...weapons, ...armors, ...gear];

  const magicItems = cards.magicItems.flatMap((entry) =>
    convertMagicItem(entry, { origin, items: plainItems }),
  );

  const items = [...plainItems, ...magicItems];

  assertUniqueIds(items);

  return { items, aliases };
}

/**
 * Источники предметов, которых ещё нет в словаре компендиума.
 *
 * @param cards - карточки по разделам
 * @param sources - словарь источников выгрузки
 * @returns словарь, дополненный недостающими книгами
 */
export function addItemSources(cards, sources) {
  const known = new Map(sources.map((source) => [source.key, source]));

  for (const { card } of Object.values(cards).flat()) {
    const { shortName, name } = card.source;
    const key = shortName.toLowerCase();

    if (!known.has(key)) {
      known.set(key, { key, name, abbreviation: shortName });
    }
  }

  return [...known.values()];
}
