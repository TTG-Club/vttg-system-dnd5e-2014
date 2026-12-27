/**
 * Раздел «Снаряжение» сайта в записи системы: инструменты, боеприпасы,
 * контейнеры, наборы, фокусировки, животные, транспорт и товары.
 */

import {
  createItemEnvelope,
  formatCost,
  roundNumber,
  toItemSlug,
  toKebab,
} from './itemFields.mjs';
import {
  flattenSiteMarkup,
  siteMarkupToText,
  siteNodeText,
} from './siteMarkup.mjs';

/** Виды инструментов системы (`TOOLS` в `src/engine/consts.ts`) по группам */
const TOOL_KEYS = {
  artisan: [
    'alchemists-supplies',
    'brewers-supplies',
    'calligraphers-supplies',
    'carpenters-tools',
    'cartographers-tools',
    'cobblers-tools',
    'cooks-utensils',
    'glassblowers-tools',
    'jewelers-tools',
    'leatherworkers-tools',
    'masons-tools',
    'painters-supplies',
    'potters-tools',
    'smiths-tools',
    'tinkers-tools',
    'weavers-tools',
    'woodcarvers-tools',
  ],
  gaming: [
    'dice-set',
    'dragonchess-set',
    'playing-card-set',
    'three-dragon-ante-set',
  ],
  musical: [
    'bagpipes',
    'drum',
    'dulcimer',
    'flute',
    'lute',
    'lyre',
    'horn',
    'pan-flute',
    'shawm',
    'viol',
    'yarting',
  ],
  other: [
    'disguise-kit',
    'forgery-kit',
    'herbalism-kit',
    'navigators-tools',
    'poisoners-kit',
    'thieves-tools',
  ],
};

const KNOWN_TOOL_KEYS = new Set(Object.values(TOOL_KEYS).flat());

/** Инструменты, которые сайт называет иначе */
const TOOL_ALIASES = new Map([
  ['dragon-chess', 'dragonchess-set'],
  ['three-dragon-ante', 'three-dragon-ante-set'],
  ['shawm-scag', 'shawm'],
]);

/** Категории сайта, которые означают инструмент */
const TOOL_CATEGORIES = [
  ['ARTISANS_TOOLS', 'artisan'],
  ['GAME_SET', 'gaming'],
  ['MUSICAL_INSTRUMENTS', 'musical'],
  ['TOOL', 'other'],
];

/** Категории животных, транспорта и осадных машин */
const VEHICLE_CATEGORY = /^(?:MOUNT|VEHICLE_|SIEGE_EQUIPMENT)/;

const FOCUS_CATEGORIES = ['FOCUSING', 'DRUID_FOCUS', 'HOLY_SYMBOL'];

/** Категории, вещи которых кончаются от применения */
const CONSUMABLE_CATEGORIES = ['AMMUNITION', 'POISON', 'THROWABLE'];

/** Боеприпасы системы по слагу сайта */
const AMMUNITION_TYPES = new Map([
  ['arrows', 'arrows'],
  ['crossbow_bolt', 'bolts'],
  ['alchenical_bolt', 'bolts'],
  ['sling_bullets', 'sling-bullets'],
  ['blowgun_needles', 'blowgun-needles'],
  ['bullet', 'bullets'],
  ['paper_cartridge', 'bullets'],
]);

/** Наборы с запасом применений: сколько их, сказано в описании */
const USES_BY_SLUG = new Map([
  ['healers_kit', 10],
  ['surgery_kit', 10],
]);

/** «Количество: 20 штук», «10 штук» — сколько боеприпасов в пачке */
const BUNDLE_PATTERN = /(\d+) штук/;

/** «Вместимость: 1 кубический фут/30 фунтов» */
const CAPACITY_PATTERN = /(\d+) фунт/;

/** С чего начинается перечень вещей набора */
const KIT_INTRO = /включает в себя:/;

/** «10 » перед ссылкой на предмет */
const LEADING_QUANTITY = /(\d+)\s*$/;

/** « на 10 дней» после рационов */
const DAYS_QUANTITY = /^\s*на (\d+) д/;

/** Крупнее этого числа — уже не штуки, а содержимое мешка (1000 шариков) */
const MAX_KIT_QUANTITY = 100;

/**
 * Вещи наборов без своей страницы. Описание называет их в винительном падеже
 * и вместе с количеством, поэтому названия выписаны
 */
const KIT_EXTRAS = [
  [/10 футов лески/, { name: 'Леска (10 футов)' }],
  [/три деревянных колка/, { name: 'Деревянный кол', quantity: 3 }],
  [/святой символ/, { name: 'Святой символ' }],
  [/коробку для пожертвований/, { name: 'Коробка для пожертвований' }],
  [/2 упаковки благовоний/, { name: 'Благовония', quantity: 2 }],
  [/кадило/, { name: 'Кадило' }],
  [/облачение/, { name: 'Облачение' }],
  [/сумочку с песком/, { name: 'Сумочка с песком' }],
  [/небольшой нож/, { name: 'Небольшой нож' }],
];

/**
 * Вид инструмента системы.
 *
 * @param slug - слаг страницы
 * @returns ключ вида либо `undefined`
 */
function findToolKey(slug) {
  const key = toKebab(slug);
  const toolKey = TOOL_ALIASES.get(key) ?? key;

  return KNOWN_TOOL_KEYS.has(toolKey) ? toolKey : undefined;
}

/**
 * Группа инструмента.
 *
 * @param categories - категории сайта
 * @param toolKey - вид инструмента системы
 * @returns группа либо `undefined`, если это не инструмент
 */
function findToolCategory(categories, toolKey) {
  const found = TOOL_CATEGORIES.find(([category]) =>
    categories.includes(category),
  );

  if (found) {
    return found[1];
  }

  return Object.keys(TOOL_KEYS).find((group) =>
    TOOL_KEYS[group].includes(toolKey),
  );
}

/**
 * Состав набора по его описанию: ссылки на предметы с количеством перед ними и
 * вещи без своей страницы.
 *
 * @param card - карточка набора
 * @param findItem - поиск записи снаряжения по слагу
 * @returns позиции состава; пусто — это не набор
 */
export function readKitContents(card, findItem) {
  if (!KIT_INTRO.test(siteMarkupToText(card.description))) {
    return [];
  }

  const nodes = card.description.flatMap((block) => flattenSiteMarkup(block));

  const linked = nodes.flatMap((node, index) => {
    if (node.type !== 'item' || !node.attributes.url) {
      return [];
    }

    const item = findItem(toItemSlug(node.attributes.url));

    if (!item) {
      return [{ name: siteNodeText(node).replace(/\s*\[.*$/, '') }];
    }

    const before = LEADING_QUANTITY.exec(nodes[index - 1]?.text ?? '')?.[1];
    const after = DAYS_QUANTITY.exec(nodes[index + 1]?.text ?? '')?.[1];
    const quantity = Number(before ?? after ?? 1);

    return [
      {
        url: item.srcUrl,
        name: item.name,
        ...(quantity > 1 && quantity <= MAX_KIT_QUANTITY ? { quantity } : {}),
      },
    ];
  });

  const plainText = nodes.map((node) => node.text ?? ',').join(' ');

  return [
    ...linked,
    ...KIT_EXTRAS.filter(([pattern]) => pattern.test(plainText)).map(
      ([, extra]) => extra,
    ),
  ];
}

/**
 * Категория снаряжения системы.
 *
 * @param categories - категории сайта
 * @returns ключ категории
 */
function findEquipmentCategory(categories) {
  if (categories.some((category) => VEHICLE_CATEGORY.test(category))) {
    return 'vehicle-equipment';
  }

  if (categories.includes('EAT_DRINK')) {
    return 'food';
  }

  return categories.includes('CLOTHES') ? 'clothing' : 'adventurer-equipment';
}

/**
 * Раздел компендиума.
 *
 * @param categories - категории сайта
 * @returns папка раздела
 */
function findGearSection(categories) {
  if (categories.some((category) => VEHICLE_CATEGORY.test(category))) {
    return 'vehicles';
  }

  return categories.includes('TRADE_GOOD') ? 'goods' : 'gear';
}

/**
 * Сумка ли предмет: в неё кладут вещи, и вместимость у неё указана в фунтах.
 *
 * Бурдюк, фляга и футляр для карт у сайта тоже ёмкости, но сумкой они быть не
 * должны: сумка из состава набора становится самим набором, и бурдюк из
 * «Набора путешественника» пропал бы.
 *
 * @param categories - категории сайта
 * @param text - описание простым текстом
 * @returns поле `container` либо пустой объект
 */
function readContainer(categories, text) {
  const capacity = categories.includes('CONTAINER')
    ? CAPACITY_PATTERN.exec(text)?.[1]
    : undefined;

  return capacity ? { container: { capacityWeight: Number(capacity) } } : {};
}

/**
 * Запись снаряжения.
 *
 * @param entry - карточка `{ url, card }`
 * @param context - окружение
 * @param context.origin - адрес сайта
 * @param context.findItem - поиск предмета по слагу для составов наборов
 * @returns запись системы
 */
export function convertGear(entry, { origin, findItem }) {
  const { card } = entry;
  const envelope = createItemEnvelope(entry, { origin, srcSection: 'items' });
  const categories = card.categoriesRaw ?? [];
  const toolKey = findToolKey(envelope.srcUrl);
  const toolCategory = findToolCategory(categories, toolKey);

  if (toolCategory) {
    return {
      type: 'tool',
      typeLabel: 'Инструмент',
      section: 'tools',
      ...envelope,
      toolCategory,
      ...(toolKey ? { baseToolType: toolKey } : {}),
    };
  }

  const text = siteMarkupToText(card.description);
  const ammunitionType = AMMUNITION_TYPES.get(envelope.srcUrl);

  // Боеприпас тратится поштучно, а сайт указывает вес и цену пачки
  const bundle = ammunitionType
    ? Number(BUNDLE_PATTERN.exec(text)?.[1] ?? 1)
    : 1;

  const maxUses = USES_BY_SLUG.get(envelope.srcUrl);
  const contents = readKitContents(card, findItem);

  return {
    type: 'equipment',
    typeLabel: 'Снаряжение',
    section: findGearSection(categories),
    ...envelope,
    quantity: bundle,
    weight: roundNumber(envelope.weight / bundle),
    cost: formatCost(card.price, bundle),
    equipmentCategory: findEquipmentCategory(categories),
    ...(FOCUS_CATEGORIES.some((category) => categories.includes(category))
      ? { isFocus: true }
      : {}),
    ...(CONSUMABLE_CATEGORIES.some((category) => categories.includes(category))
      ? { consumable: true }
      : {}),
    ...(ammunitionType ? { ammunitionType } : {}),
    ...(maxUses
      ? { uses: { max: maxUses, current: maxUses, recovery: 'manual' } }
      : {}),
    ...readContainer(categories, text),
    ...(contents.length > 0 ? { contents } : {}),
  };
}
