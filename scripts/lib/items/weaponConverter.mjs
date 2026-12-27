/**
 * Оружие сайта в записи системы.
 */

import weaponBaseTypes from '../../../src/engine/weapon-base-types.json' with { type: 'json' };
import { createItemEnvelope } from './itemFields.mjs';
import { siteMarkupToHtml, siteMarkupToText } from './siteMarkup.mjs';

const WEAPON_BASE_KEYS = new Set(weaponBaseTypes.map(({ key }) => key));

/** Книги, оружие которых и есть базовые виды системы */
const BASE_SOURCES = new Set(['phb', 'dmg', 'tp']);

/** Виды системы, которые сайт называет иначе */
const BASE_TYPE_ALIASES = new Map([
  ['automatic-pistol', 'semiautomatic-pistol'],
  ['rifle-hunting', 'hunting-rifle'],
  ['antim-atter-rifle', 'antimatter-rifle'],
  ['katar', 'punch-knife-katar'],
]);

/** Свойства оружия: название на сайте → ключ системы */
const PROPERTY_KEYS = new Map([
  ['боеприпас', 'ammunition'],
  ['фехтовальное', 'finesse'],
  ['тяжёлое', 'heavy'],
  ['лёгкое', 'light'],
  ['перезарядка', 'loading'],
  ['досягаемость', 'reach'],
  ['особое', 'special'],
  ['метательное', 'thrown'],
  ['двуручное', 'two-handed'],
  ['универсальное', 'versatile'],
  ['боекомплект', 'reload'],
  ['магазин', 'reload'],
  ['очередь', 'burst-fire'],
]);

/** Типы урона по названиям в описаниях */
const DAMAGE_TYPE_WORDS = [
  ['piercing', /колющ/],
  ['slashing', /рубящ/],
  ['bludgeoning', /дробящ/],
  ['necrotic', /некротич/],
  ['radiant', /излучен/],
];

const NO_DAMAGE = 'NO_DAMAGE';
const MELEE_REACH = 5;
const LONG_REACH = 10;

/** Оружие со своим боеприпасом; остальное стреляет пулями */
const AMMUNITION_BY_NAME = [
  ['bolts', /crossbow/],
  ['blowgun-needles', /blowgun/],
  ['arrows', /bow/],
  ['sling-bullets', /sling|hoopak/],
];

const DEFAULT_AMMUNITION = 'bullets';

/** Оружие на батареях: своего вида боеприпаса в системе у него нет */
const ENERGY_WEAPON = /laser|antim/;

/**
 * Базовый вид оружия системы по английскому названию.
 *
 * @param envelope - конверт записи
 * @param envelope.nameEn - английское название
 * @param envelope.sourceKey - ключ книги
 * @returns ключ вида либо `undefined`
 */
function findWeaponBaseType({ nameEn, sourceKey }) {
  if (!BASE_SOURCES.has(sourceKey)) {
    return undefined;
  }

  // «Crossbow, light» → «light crossbow»
  const key = nameEn
    .split(/,\s*/)
    .reverse()
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z]+/g, '-');

  const baseType = BASE_TYPE_ALIASES.get(key) ?? key;

  return WEAPON_BASE_KEYS.has(baseType) ? baseType : undefined;
}

/**
 * Каким боеприпасом стреляет оружие.
 *
 * @param nameEn - английское название
 * @returns вид боеприпаса либо `undefined`
 */
function findAmmunitionType(nameEn) {
  const name = nameEn.toLowerCase();

  if (ENERGY_WEAPON.test(name)) {
    return undefined;
  }

  return (
    AMMUNITION_BY_NAME.find(([, pattern]) => pattern.test(name))?.[0]
    ?? DEFAULT_AMMUNITION
  );
}

/**
 * Собирает запись оружия из уже разобранных полей.
 *
 * @param envelope - конверт записи
 * @param combat - боевые поля сайта
 * @returns запись оружия
 */
function buildWeapon(envelope, combat) {
  const properties = [
    ...new Set(
      combat.propertyNames
        .map((name) => PROPERTY_KEYS.get(name.toLowerCase()))
        .filter(Boolean),
    ),
  ];

  // Свойства домашних книг («Скрытое», «Пороховое») системе незнакомы: они
  // остаются строкой описания
  const unknownNames = combat.propertyNames.filter(
    (name) => !PROPERTY_KEYS.has(name.toLowerCase()),
  );

  if (combat.special && !properties.includes('special')) {
    properties.push('special');
  }

  const isRanged = combat.isRanged;

  return {
    type: 'weapon',
    typeLabel: 'Оружие',
    section: 'weapons',
    ...envelope,
    description: [
      envelope.description,
      unknownNames.length > 0
        ? `<p><strong>Другие свойства:</strong> ${unknownNames.join(', ')}.</p>`
        : '',
    ].join(''),
    baseType: findWeaponBaseType(envelope),
    weaponCategory: combat.category,
    rangeType: isRanged ? 'ranged' : 'melee',
    damageParts: combat.formula
      ? [
          {
            formula: combat.formula,
            type: combat.damageType,
            ...(properties.includes('versatile') && combat.twoHandedFormula
              ? { versatileFormula: combat.twoHandedFormula }
              : {}),
          },
        ]
      : [],
    weaponProperties: isRanged ? [...properties, 'range'] : properties,
    ...(isRanged
      ? {}
      : { reach: properties.includes('reach') ? LONG_REACH : MELEE_REACH }),
    ...(combat.range ? { range: combat.range } : {}),
    ...(properties.includes('ammunition')
      ? { ammunitionType: findAmmunitionType(envelope.nameEn) }
      : {}),
    ...(combat.special ? { special: combat.special } : {}),
    proficiencyMode: 'auto',
  };
}

/**
 * Категория владения. Экзотическое оружие домашней книги не простое и не
 * воинское: владение им персонаж получает отдельно, поэтому категории нет.
 *
 * @param typeRaw - вид оружия сайта (`WAR_MELE`)
 * @returns категория системы либо `undefined`
 */
function findWeaponCategory(typeRaw) {
  if (typeRaw.startsWith('SIMPLE')) {
    return 'simple';
  }

  return typeRaw.startsWith('WAR') ? 'martial' : undefined;
}

/**
 * Запись оружия из раздела «Оружие» сайта.
 *
 * @param entry - карточка `{ url, card }`
 * @param context - окружение
 * @param context.origin - адрес сайта
 * @param context.gearDescription - описание того же предмета из «Снаряжения»
 * @returns запись системы
 */
export function convertWeapon(entry, { origin, gearDescription }) {
  const { card } = entry;
  const envelope = createItemEnvelope(entry, { origin, srcSection: 'weapons' });
  const hasDamage = card.damageType !== NO_DAMAGE && card.numberDice;
  const die = card.damageDice?.replace('d', 'к') ?? '';

  return buildWeapon(
    {
      ...envelope,
      description: envelope.description || (gearDescription ?? ''),
    },
    {
      category: findWeaponCategory(card.typeRaw),
      isRanged: card.typeRaw.endsWith('RANGED'),
      // Духовая трубка наносит ровно 1 урон: кости у неё нет
      formula: hasDamage ? `${card.numberDice}${die}` : '',
      damageType: card.damageType.toLowerCase(),
      twoHandedFormula: card.twoHandDamageDice?.replace('d', '1к'),
      propertyNames: (card.properties ?? []).map(({ name }) => name),
      range: card.minDistance
        ? { normal: card.minDistance, long: card.maxDistance }
        : undefined,
      special: siteMarkupToText(card.special),
    },
  );
}

/** Боевая строка описания: «Урон: 2к8 колющий» */
const DAMAGE_LINE = /^Урон: (\d+к\d+) (.+)$/;

/** Строка свойств: «Свойства: Боеприпас (дис. 40/120), Двуручное» */
const PROPERTIES_LINE = /^Свойства: (.+)$/;

/** Боевая строка в любом виде: у «Снаряжения» урон бывает и без типа */
const STAT_LINE = /^(?:Урон|Свойства):/;

const RANGE_PATTERN = /дис\.\s*(\d+)\/(\d+)/;

/**
 * Боевые ли это строки описания, которые запись хранит полями.
 *
 * @param block - абзац описания
 * @returns `true` для строк «Урон: …» и «Свойства: …»
 */
export function isWeaponStatLine(block) {
  return STAT_LINE.test(siteMarkupToText([block]));
}

/**
 * Категория владения оружием из «Снаряжения». Огнестрельное — воинское, а у
 * экзотического категории нет, как и в разделе «Оружие».
 *
 * @param categories - категории сайта
 * @returns категория системы либо `undefined`
 */
function findGearWeaponCategory(categories) {
  if (categories.includes('SIMPLE_WEAPON')) {
    return 'simple';
  }

  return categories.includes('EXOTIC_WEAPON') ? undefined : 'martial';
}

/**
 * Дальнобойное ли оружие из «Снаряжения». Лазерной винтовке сайт категорий не
 * дал — её выдаёт свойство «Боеприпас».
 *
 * @param categories - категории сайта
 * @param propertiesText - строка свойств
 * @returns `true` для дальнобойного
 */
function isRangedGearWeapon(categories, propertiesText) {
  return (
    categories.includes('RANGE_WAPON')
    || categories.includes('FIRE_WEAPON')
    || propertiesText.includes('Боеприпас')
  );
}

/**
 * Запись оружия, которое сайт завёл только в «Снаряжении» (револьвер, яклва):
 * урон и свойства у него записаны текстом описания.
 *
 * @param entry - карточка `{ url, card }`
 * @param origin - адрес сайта
 * @returns запись системы либо `undefined`, если урона в описании нет
 */
export function convertGearWeapon(entry, origin) {
  const { card } = entry;

  const lines = (card.description ?? []).map((block) =>
    siteMarkupToText([block]),
  );

  const damage = lines.map((line) => DAMAGE_LINE.exec(line)).find(Boolean);

  if (!damage) {
    return undefined;
  }

  const propertiesText =
    lines.map((line) => PROPERTIES_LINE.exec(line)?.[1]).find(Boolean) ?? '';

  const range = RANGE_PATTERN.exec(propertiesText);
  const categories = card.categoriesRaw ?? [];

  return buildWeapon(
    {
      ...createItemEnvelope(entry, { origin, srcSection: 'items' }),
      description: siteMarkupToHtml(
        card.description.filter((block) => !isWeaponStatLine(block)),
        origin,
      ),
    },
    {
      category: findGearWeaponCategory(categories),
      isRanged: isRangedGearWeapon(categories, propertiesText),
      formula: damage[1],
      damageType: DAMAGE_TYPE_WORDS.find(([, pattern]) =>
        pattern.test(damage[2]),
      )?.[0],
      propertyNames: propertiesText
        .replace(/\([^)]*\)/g, '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
      range: range
        ? { normal: Number(range[1]), long: Number(range[2]) }
        : undefined,
      special: '',
    },
  );
}
