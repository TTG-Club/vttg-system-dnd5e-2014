/**
 * На чём основан магический предмет: «Язык пламени» — любой меч, «Доспех +1» —
 * любой доспех. От основы зависят урон, класс доспеха и вес, без них предмет на
 * листе бесполезен.
 *
 * Основу сайт указывает тремя способами: ссылкой на предмет, словами («любой
 * меч») или только в описании. Последние перечислены здесь по одному.
 */

import { toItemSlug } from './itemFields.mjs';

const SWORDS = ['longsword', 'shortsword', 'greatsword', 'rapier', 'scimitar'];

const SLASHING_SWORDS = ['longsword', 'greatsword', 'scimitar'];
const AXES = ['battleaxe', 'handaxe', 'greataxe'];
const BOWS = ['longbow', 'shortbow'];
const CROSSBOWS = ['crossbow_light', 'crossbow_hand', 'crossbow_heavy'];
const FIREARMS = ['pistol', 'musket'];
const POLEARMS = ['glaive', 'halberd', 'pike'];
const FIST_WEAPONS = ['brass_knuckles', 'knuckle_knives', 'katar'];

const BLUDGEONING = [
  'mace',
  'warhammer',
  'maul',
  'flail',
  'club',
  'greatclub',
  'light_hammer',
  'quarterstaff',
];

const AMMUNITION = [
  'arrows',
  'crossbow_bolt',
  'sling_bullets',
  'blowgun_needles',
];

/** Книга, из которой берутся основы для «любое оружие» и «любой доспех» */
const BASE_SOURCE = 'phb';

/**
 * Основы предметов, у которых сайт указал их только в описании. Пустой список —
 * основы нет: предмет сам по себе.
 */
const BASES_BY_SLUG = new Map([
  ['demon_armor', ['plate_armor']],
  ['armor_of_the_valiant_soul', ['scale_mail_armor']],
  ['starcrossed_bow', [...BOWS, ...CROSSBOWS]],
  ['grasping_whip', ['whip']],
  ['agony', ['whip']],
  ['death_of_vampires', ['whip']],
  ['saint_markovias_thighbone', ['mace']],
  ['baleful_talon', ['dagger']],
  ['red_wizard_blade', ['dagger']],
  ['polymorph_blade', SWORDS],
  ['gamblers_blade', SWORDS],
  ['bloodshed_blade', SWORDS],
  ['blade_of_the_medusa', SWORDS],
  ['delerium-forged_blade', SWORDS],
  ['comet_smasher', BLUDGEONING],
  ['condemner', ['crossbow_hand']],
  ['demonbone_polearm', POLEARMS],
  ['true-ice_shards', ['rapier']],
  ['cataclysm_bolts', ['crossbow_bolt']],
  ['hardened_delerium-tipped_arrows', ['arrows']],
  ['sling_bullets_of_althemone', ['sling_bullets']],
  ['bloodseeker_ammunition', AMMUNITION],
  ['demon_skin', []],
  ['arm_blade', []],
  ['tinkertop_boltblaster_1000', []],
]);

/** Слова сайта об основе оружия: первое совпадение решает */
const WEAPON_PHRASES = [
  [/мечи? или топор/, [...SWORDS, ...AXES]],
  [/меч.*рубящ/, SLASHING_SWORDS],
  [/меч/, SWORDS],
  [/топор/, AXES],
  [/арбалет/, CROSSBOWS],
  [/лук/, BOWS],
  [/огнестрел/, FIREARMS],
  [/кастеты, ножи/, FIST_WEAPONS],
  [/ножи-кастеты/, ['knuckle_knives']],
  [/кастет/, ['brass_knuckles']],
  [/катар/, ['katar']],
  [/рапира/, ['rapier']],
  [/цеп/, ['flail']],
  [/кнут/, ['whip']],
  [/дубина/, ['club']],
];

/** Доспех, который такой магии не поддаётся: «кроме шкурного» */
const EXCEPT_HIDE = /шкур/;

/** Категории доспехов по словам сайта */
const ARMOR_PHRASES = [
  ['light', /л[её]гк/],
  ['medium', /средн/],
  ['heavy', /тяж[её]л/],
];

/**
 * Слаги обычных предметов нужного вида в порядке сайта.
 *
 * @param items - обычные предметы
 * @param matches - подходит ли предмет
 * @returns слаги предметов основной книги
 */
function listBaseSlugs(items, matches) {
  return items
    .filter((item) => item.sourceKey === BASE_SOURCE && matches(item))
    .map((item) => item.srcUrl);
}

/**
 * Основы магического оружия по словам сайта.
 *
 * @param phrase - уточнение («любой меч»)
 * @param typeRaw - вид предмета сайта
 * @param items - обычные предметы
 * @returns слаги основ
 */
function findWeaponBases(phrase, typeRaw, items) {
  const found = WEAPON_PHRASES.find(([pattern]) => pattern.test(phrase));

  if (found) {
    return found[1];
  }

  if (/дробящ/.test(phrase)) {
    return BLUDGEONING;
  }

  const isMeleeOnly = /рукопашн/.test(phrase);
  const isAnyWeapon = typeRaw === 'WEAPON' || /любо/.test(phrase);

  return isAnyWeapon || isMeleeOnly
    ? listBaseSlugs(
        items,
        (item) =>
          item.type === 'weapon'
          && item.damageParts.length > 0
          && (!isMeleeOnly || item.rangeType === 'melee'),
      )
    : [];
}

/**
 * Основы магического доспеха по словам сайта.
 *
 * @param phrase - уточнение («средний или тяжёлый»)
 * @param items - обычные предметы
 * @returns слаги основ
 */
function findArmorBases(phrase, items) {
  const categories = ARMOR_PHRASES.filter(([, pattern]) =>
    pattern.test(phrase),
  ).map(([category]) => category);

  const allowed =
    categories.length > 0 ? categories : ['light', 'medium', 'heavy'];

  const armors = listBaseSlugs(
    items,
    (item) =>
      item.section === 'armor'
      && allowed.includes(item.equipmentCategory)
      && !(EXCEPT_HIDE.test(phrase) && item.baseType === 'hide'),
  );

  return /щит/.test(phrase) ? [...armors, 'shield'] : armors;
}

/**
 * Обычные предметы, на которых основан магический.
 *
 * @param card - карточка магического предмета
 * @param slug - её слаг
 * @param items - все обычные предметы компендиума
 * @returns записи основ; пусто — предмет сам по себе
 */
export function findMagicItemBases(card, slug, items) {
  const bySlug = new Map(items.map((item) => [item.srcUrl, item]));
  const phrase = (card.special ?? []).join(' ').toLowerCase();
  const linked = (card.detailType ?? []).map(({ url }) => toItemSlug(url));

  const slugs = (() => {
    if (BASES_BY_SLUG.has(slug)) {
      return BASES_BY_SLUG.get(slug);
    }

    if (linked.length > 0) {
      return linked;
    }

    switch (card.typeRaw) {
      case 'SHIELD':
        return ['shield'];
      case 'ARMOR':
        return findArmorBases(phrase, items);
      case 'AMMUNITION':
        return /стрела/.test(phrase) ? ['arrows'] : AMMUNITION;
      case 'WEAPON':
      case 'MELE_WEAPON':
      case 'RANGED_WEAPON':
        return findWeaponBases(phrase, card.typeRaw, items);
      default:
        return [];
    }
  })();

  return slugs.flatMap((base) => bySlug.get(base) ?? []);
}
