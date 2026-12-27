/**
 * Магические предметы сайта в записи системы.
 */

import {
  createItemEnvelope,
  NO_RARITY,
  roundNumber,
  toKebab,
} from './itemFields.mjs';
import { findMagicItemBases } from './magicItemBases.mjs';
import { siteMarkupToHtml, siteMarkupToText } from './siteMarkup.mjs';

/** Вид магического предмета сайта → раздел и категория системы */
const KINDS = {
  RING: { section: 'rings', equipmentCategory: 'ring' },
  WAND: { section: 'wands', equipmentCategory: 'wand' },
  ROD: { section: 'wands', equipmentCategory: 'wand' },
  STAFF: { section: 'wands', equipmentCategory: 'wand' },
  POTION: { section: 'potions', equipmentCategory: 'potion' },
  SCROLL: { section: 'wondrous', equipmentCategory: 'wondrous' },
  SUBJECT: { section: 'wondrous', equipmentCategory: 'wondrous' },
  AMMUNITION: { section: 'gear', equipmentCategory: 'adventurer-equipment' },
  ARMOR: { section: 'armor', equipmentCategory: 'wondrous' },
  SHIELD: { section: 'armor', equipmentCategory: 'shield' },
};

const WEAPON_KINDS = ['WEAPON', 'MELE_WEAPON', 'RANGED_WEAPON'];
const ARMOR_KINDS = ['ARMOR', 'SHIELD'];

/** Предметы, которые применяют один раз */
const CONSUMABLE_KINDS = ['POTION', 'SCROLL', 'AMMUNITION'];

/**
 * Предметы, вид которых сайт указал неверно: кольцо записано боеприпасом, а
 * усиление любого оружия — рукопашным
 */
const KIND_FIXES = new Map([
  ['sages_signet', 'RING'],
  ['enhanced_weapon', 'WEAPON'],
]);

/**
 * Цена предмета в золоте по редкости. Руководство мастера 2014 даёт только
 * промежутки (необычный — от 101 до 500 зм), здесь — круглые числа из них
 */
const RARITY_PRICES = {
  'common': 100,
  'uncommon': 400,
  'rare': 4000,
  'very-rare': 40000,
  'legendary': 200000,
};

/** Расходуемый предмет стоит половину цены */
const CONSUMABLE_PRICE_SHARE = 0.5;

/** Меньше этого точная цена с сайта — опечатка */
const MIN_EXACT_PRICE = 10;

/** Сколько золота в монете */
const COIN_VALUES = { мм: 0.01, см: 0.1, эм: 0.5, зм: 1, пм: 10 };

/** Когда возвращаются заряды */
const RECOVERY_KEYS = {
  DAWN: 'dawn',
  SHORT_REST: 'shortRest',
  LONG_REST: 'longRest',
};

/** Поля основы, которые нужны магическому оружию */
const WEAPON_FIELDS = [
  'baseType',
  'weaponCategory',
  'rangeType',
  'damageParts',
  'weaponProperties',
  'reach',
  'range',
  'ammunitionType',
  'special',
  'proficiencyMode',
];

/** Поля основы, которые нужны магическому доспеху */
const ARMOR_FIELDS = [
  'baseType',
  'equipmentCategory',
  'baseArmorAC',
  'maxDexBonus',
  'stealthDisadvantage',
  'strengthRequirement',
];

/** Бонус в названии: «Боеприпас +1» */
const NAME_BONUS = /\s*\+(\d)(?!\d)/;

/**
 * Бонус оружия в описании: «бонус +2 к броскам атаки и урона», «+3 к атакам и
 * броскам урона», «этот кинжал +3». Бонус только к атаке сюда не подходит
 */
const WEAPON_BONUS =
  /\+(\d) (?:бонуса )?(?:к|на) (?:броск\S+ )?атак\S* и (?:броск\S+ )?(?:урон|повреждени)|(?:меч|кинжал|булава|топор)(?: c бонусом)? \+(\d)/;

/**
 * Бонус доспеха в описании: «бонус +1 к КД». С условием («от дальнобойных
 * атак», «за каждых двух союзников») он остаётся текстом
 */
const ARMOR_BONUS = /бонус \+(\d) к?\s?КД(?!\s+(?:от дальнобойных|за каждых))/;

/** Доспех, бонус которого — одна из строк таблицы случайных свойств */
const RANDOM_BONUS_SLUG = 'chaos_armor';

/** Мифрил снимает с доспеха помеху Скрытности и требование Силы */
const MITHRAL = /^mithral_/;

const ADAMANTINE = /^adamantine_armor/;

/**
 * Оружие, характеристики которого есть только в его описании: ни одному
 * обычному оно не равно
 */
const OWN_WEAPON_FIELDS = new Map([
  [
    'storm_boomerang',
    {
      baseType: 'javelin',
      weaponCategory: 'simple',
      rangeType: 'ranged',
      damageParts: [
        { formula: '1к4', type: 'bludgeoning' },
        { formula: '3к4', type: 'thunder' },
      ],
      weaponProperties: ['thrown', 'range'],
      range: { normal: 60, long: 120 },
      proficiencyMode: 'auto',
    },
  ],
]);

/**
 * Выбирает из основы только нужные поля.
 *
 * @param source - запись основы
 * @param fields - названия полей
 * @returns заполненные поля
 */
function pickFields(source, fields) {
  return Object.fromEntries(
    fields
      .filter((field) => source[field] !== undefined)
      .map((field) => [field, source[field]]),
  );
}

/**
 * Стоимость записи в золоте.
 *
 * @param cost - стоимость («15 зм»)
 * @returns золото; нет стоимости — 0
 */
function toGold(cost) {
  const [value, coin] = cost.split(' ');

  return coin ? Number(value) * COIN_VALUES[coin] : 0;
}

/**
 * Стоимость магического предмета: точная с сайта либо по редкости вместе с
 * ценой основы.
 *
 * @param card - карточка сайта
 * @param rarity - редкость
 * @param base - основа, если она есть
 * @returns стоимость; пусто — артефакт или редкость неизвестна
 */
function findMagicCost(card, rarity, base) {
  if (card.costRaw >= MIN_EXACT_PRICE) {
    return `${card.costRaw} зм`;
  }

  const price = RARITY_PRICES[rarity];

  if (price === undefined) {
    return '';
  }

  const share = card.consumed ? CONSUMABLE_PRICE_SHARE : 1;

  return `${roundNumber(price * share + toGold(base?.cost ?? ''))} зм`;
}

/**
 * Редкость предмета в ключах системы.
 *
 * @param rarityRaw - редкость сайта
 * @returns ключ; у «неизвестна» и «варьируется» редкости нет
 */
function toRarity(rarityRaw) {
  const rarity = rarityRaw.toLowerCase().replace('_', '-');

  return rarity in RARITY_PRICES || rarity === 'artifact' ? rarity : NO_RARITY;
}

/**
 * Магический бонус оружия, доспеха или боеприпаса. Бонус доспеха, который сайт
 * уже отдал эффектом, вторым полем не пишется — КД вырос бы вдвое.
 *
 * @param card - карточка сайта
 * @param kind - вид предмета
 * @param slug - слаг страницы
 * @returns бонус либо `undefined`
 */
function findMagicBonus(card, kind, slug) {
  const isArmor = ARMOR_KINDS.includes(kind);

  if (!isArmor && !WEAPON_KINDS.includes(kind) && kind !== 'AMMUNITION') {
    return undefined;
  }

  if (card.bonus) {
    return card.bonus;
  }

  const hasArmorEffect = (card.mechanics?.activeEffects ?? []).some((effect) =>
    effect.changes.some((change) => change.key === 'armorClass'),
  );

  if (isArmor && hasArmorEffect) {
    return undefined;
  }

  if (slug === RANDOM_BONUS_SLUG) {
    return undefined;
  }

  const written =
    NAME_BONUS.exec(card.name.rus)
    ?? NAME_BONUS.exec(card.name.eng)
    ?? (isArmor ? ARMOR_BONUS : WEAPON_BONUS).exec(
      siteMarkupToText(card.description),
    );

  return written ? Number(written[1] ?? written[2]) : undefined;
}

/**
 * Заряды предмета.
 *
 * @param card - карточка сайта
 * @returns поле `uses` либо пустой объект
 */
function readUses(card) {
  const resource = card.mechanics?.resource;
  const max = resource?.maxCharges ?? card.charge;

  if (!max) {
    return {};
  }

  // «все» — заряды возвращаются целиком: формула для этого не нужна
  const formula = /\d/.test(resource?.recharge ?? '')
    ? resource.recharge.replace(/\s/g, '')
    : undefined;

  return {
    uses: {
      max,
      current: max,
      recovery: RECOVERY_KEYS[resource?.rechargeEvent] ?? 'manual',
      ...(formula ? { formula } : {}),
      ...(resource?.cost ? { cost: resource.cost } : {}),
    },
  };
}

/**
 * Строка «требуется настройка» с условием сайта: отдельного поля для условия в
 * записи нет.
 *
 * @param card - карточка сайта
 * @param origin - адрес сайта
 * @returns абзац HTML либо пустая строка
 */
function describeAttunement(card, origin) {
  const conditions = [
    ...(card.detailCustamization ?? []),
    ...(card.custSpecial ?? []),
  ];

  return card.customization && conditions.length > 0
    ? siteMarkupToHtml(
        [`{@i Требуется настройка: ${conditions.join(', ').toLowerCase()}.}`],
        origin,
      )
    : '';
}

/**
 * Поля вида предмета: оружие и доспех берут их у основы.
 *
 * @param kind - вид предмета
 * @param slug - слаг страницы
 * @param base - основа, если она есть
 * @returns поля записи
 */
function readKindFields(kind, slug, base) {
  if (WEAPON_KINDS.includes(kind)) {
    // «Боеприпасы кровавого искателя» сайт записал оружием
    if (base && base.type !== 'weapon') {
      return readKindFields('AMMUNITION', slug, base);
    }

    return {
      type: 'weapon',
      typeLabel: 'Оружие',
      section: 'weapons',
      ...(OWN_WEAPON_FIELDS.get(slug)
        ?? (base
          ? pickFields(base, WEAPON_FIELDS)
          : {
              rangeType: kind === 'RANGED_WEAPON' ? 'ranged' : 'melee',
              damageParts: [],
              weaponProperties: [],
            })),
    };
  }

  return {
    type: 'equipment',
    typeLabel: 'Снаряжение',
    ...KINDS[kind],
    ...(ARMOR_KINDS.includes(kind) && base
      ? pickFields(base, ARMOR_FIELDS)
      : {}),
    ...(ARMOR_KINDS.includes(kind) && MITHRAL.test(slug)
      ? { stealthDisadvantage: false, strengthRequirement: 0 }
      : {}),
    ...(ADAMANTINE.test(slug) ? { isAdamantine: true } : {}),
    ...(kind === 'AMMUNITION' && base?.ammunitionType
      ? { ammunitionType: base.ammunitionType }
      : {}),
  };
}

/**
 * Название варианта: «Оружие +1» по алебарде — «Алебарда +1», «Язык пламени» —
 * «Язык пламени (Длинный меч)».
 *
 * @param name - название предмета
 * @param baseName - название основы
 * @param isTemplate - название состоит из рода предмета и бонуса
 * @returns название варианта
 */
function nameVariant(name, baseName, isTemplate) {
  return isTemplate
    ? `${baseName} ${name.match(/\+\d/)[0]}`
    : `${name} (${baseName})`;
}

/** Предметы, всё название которых — род и бонус: «Оружие +1», «Armor +2» */
const TEMPLATE_NAME = /^(?:Weapon|Armor|Ammunition|Shield) \+\d$/;

/**
 * Записи магического предмета: по одной на каждую основу. Адрес страницы у
 * вариантов общий, и ссылка из описания открывает первый.
 *
 * @param entry - карточка `{ url, card }`
 * @param context - окружение
 * @param context.origin - адрес сайта
 * @param context.items - обычные предметы компендиума
 * @returns записи системы
 */
export function convertMagicItem(entry, { origin, items }) {
  const { card } = entry;

  const envelope = createItemEnvelope(entry, {
    origin,
    srcSection: 'magic-items',
  });

  // Часть вещей сайт завёл и снаряжением, и магическим предметом под одним
  // адресом — приставка разводит их записи
  const id = `magic-${envelope.id}`;
  const slug = envelope.srcUrl;
  const kind = KIND_FIXES.get(slug) ?? card.typeRaw;
  const rarity = toRarity(card.rarityRaw);
  const magicBonus = findMagicBonus(card, kind, slug);
  const effects = card.mechanics?.activeEffects ?? [];
  const bases = findMagicItemBases({ ...card, typeRaw: kind }, slug, items);
  const isTemplate = TEMPLATE_NAME.test(envelope.nameEn);

  return (bases.length > 0 ? bases : [undefined]).map((base, index) => {
    const kindFields = readKindFields(kind, slug, base);

    const isConsumable =
      Boolean(card.consumed)
      || CONSUMABLE_KINDS.includes(kind)
      || (kindFields.ammunitionType !== undefined
        && kindFields.type !== 'weapon');

    const isVariant = bases.length > 1;

    return {
      ...envelope,
      ...kindFields,
      id: isVariant ? `${id}-${toKebab(base.srcUrl)}` : id,
      name:
        isVariant || (isTemplate && base)
          ? nameVariant(envelope.name, base.name, isTemplate)
          : envelope.name,
      nameEn:
        isVariant || (isTemplate && base)
          ? nameVariant(envelope.nameEn, base.nameEn, isTemplate)
          : envelope.nameEn,
      ...(index > 0 ? { srcVariant: true } : {}),
      description: `${describeAttunement(card, origin)}${envelope.description}`,
      weight: base?.weight ?? envelope.weight,
      cost: findMagicCost(
        card,
        rarity,
        kindFields.type === 'weapon' || kindFields.section === 'armor'
          ? base
          : undefined,
      ),
      rarity,
      isMagical: true,
      magicAttunement: card.customization ? 'required' : 'none',
      ...(magicBonus ? { magicBonus } : {}),
      ...readUses(card),
      ...(isConsumable ? { consumable: true } : {}),
      ...(card.mechanics?.activation === 'CARRIED'
        ? { activeWhenCarried: true }
        : {}),
      ...(effects.length > 0 ? { activeEffects: effects } : {}),
      ...(card.images?.length > 0
        ? { image: new URL(card.images[0], origin).href }
        : {}),
    };
  });
}
