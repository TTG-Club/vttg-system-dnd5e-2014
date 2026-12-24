/**
 * Урон атак существ из текста описания.
 *
 * Выгрузка сайта разбирает урон только в виде «7 (1к8 + 3) рубящего урона» и
 * лишь первую его часть. Запись «Рубящий урон 7 (1к8 + 3)», урон без кубиков
 * («1 колющего урона») и часть после «плюс» в неё не попадают, и атака на листе
 * наносит меньше положенного или не наносит ничего.
 *
 * Читается только безусловный урон сразу после «Попадание:». Урон с условием
 * («плюс 7 (2к6), если…», «…при провале») и варианты «или» остаются в тексте.
 */

/** Разделы листа, в которых бывают атаки */
const ACTION_SECTIONS = [
  'actions',
  'bonusActions',
  'reactions',
  'legendary',
  'traits',
];

/** Начало урона в описании атаки */
const HIT_PATTERN = /Попадание\s*[:.]\s*(?:Урон: )?/;

/** Слово «урон» или «повреждения» в любом падеже */
const DAMAGE_WORD = '(?:урон[а-яё]*|повреждени[а-яё]*)';

/** Типы урона и слова, которыми их называют описания */
const DAMAGE_TYPE_WORDS = [
  ['slashing', '(?:рубящ|режущ)[а-яё]*'],
  ['piercing', '(?:колющ|проникающ)[а-яё]*'],
  ['bludgeoning', 'дробящ[а-яё]*'],
  ['fire', '(?:огн[её]м|огненн[а-яё]*)'],
  ['cold', 'холод[а-яё]*'],
  ['lightning', 'электричеств[а-яё]*'],
  ['thunder', 'звук[а-яё]*'],
  ['poison', 'яд[а-яё]*'],
  ['acid', 'кислот[а-яё]*'],
  ['necrotic', 'некротическ[а-яё]*(?: энерги[а-яё]*)?'],
  ['radiant', 'излучени[а-яё]*'],
  ['force', 'силов[а-яё]*(?: пол[а-яё]*)?'],
  ['psychic', 'психическ[а-яё]*(?: (?:энерги|пол)[а-яё]*)?'],
];

/** Название типа: «рубящего урона», «урон огнём», «силовым полем» */
const TYPE_PHRASE = `(?:${DAMAGE_WORD} )?(?<type>${DAMAGE_TYPE_WORDS.map(
  ([, words]) => words,
).join('|')})(?![а-яё])(?: ${DAMAGE_WORD})?`;

/** Кубики с добавкой: «2к6 + 3», «1к12 + 4 плюс 1к8» */
const DICE =
  '\\d+ ?[кkdд] ?\\d+(?: ?[+−–-] ?\\d+(?!\\d| ?\\(| ?[кkdд] ?\\d))?(?: плюс \\d+[кkdд]\\d+)?';

/** Величина урона: «7 (1к8 + 3)», «1к8 + 3» или «1» */
const AMOUNT = `(?:(?:\\d+[:}]? ?)?\\((?<averaged>${DICE})\\.?\\)|(?<dice>${DICE})|(?<flat>\\d+)(?!\\d| ?\\(| ?[кkdд] ?\\d))`;

/** Часть урона в обоих порядках слов */
const PART_PATTERNS = [
  new RegExp(`^${TYPE_PHRASE}:? ${AMOUNT}`, 'i'),
  new RegExp(`^${AMOUNT} ${TYPE_PHRASE}`, 'i'),
];

/** Связка со следующей частью, которая наносится вместе с первой */
const JOINER_PATTERN = /^,? (?:плюс|и|а также|\+) /i;

/** Условие после части: она наносится не каждым попаданием */
const CONDITION_PATTERN =
  /^,? (?:если|когда|при|или|в начале|в конце)(?!\p{L})/iu;

/** Урон одного из обликов: «1 колющего урона, если в форме ворона» */
const FORM_CONDITION_PATTERN = /^,? если в (?:форме|облике)(?!\p{L})/iu;

/**
 * Приводит описание к одной строке без разметки.
 *
 * @param description - абзацы описания
 * @returns текст с одиночными пробелами
 */
function readPlainText(description) {
  return description
    .join(' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Тип урона по его названию в тексте.
 *
 * @param phrase - слово описания («рубящий», «некротической энергией»)
 * @returns ключ типа урона
 */
function resolveDamageType(phrase) {
  return DAMAGE_TYPE_WORDS.find(([, words]) =>
    new RegExp(`^${words}$`, 'i').test(phrase),
  )?.[0];
}

/**
 * Приводит запись кубиков к виду, в котором её отдаёт сайт: «2к6+3».
 *
 * @param amount - величина из текста
 * @returns формула урона
 */
function formatFormula(amount) {
  return amount
    .replace(/ плюс /g, '+')
    .replace(/ /g, '')
    .replace(/[kdд]/gi, 'к')
    .replace(/[−–]/g, '-');
}

/**
 * Читает одну часть урона в начале текста.
 *
 * @param text - текст, начинающийся с урона
 * @returns часть урона и остаток текста; пусто — текст начинается не с урона
 */
function readDamagePart(text) {
  for (const pattern of PART_PATTERNS) {
    const match = pattern.exec(text);

    if (match) {
      const { type, averaged, dice, flat } = match.groups;

      return {
        part: {
          formula: formatFormula(averaged ?? dice ?? flat),
          type: resolveDamageType(type),
        },
        rest: text.slice(match[0].length),
      };
    }
  }

  return undefined;
}

/**
 * Безусловный урон атаки из её описания.
 *
 * @param description - абзацы описания действия
 * @returns части урона; пустой список — урона в тексте нет
 */
export function parseAttackDamage(description) {
  const text = readPlainText(description);
  const hit = HIT_PATTERN.exec(text);
  const parts = [];

  if (!hit) {
    return parts;
  }

  let current = readDamagePart(text.slice(hit.index + hit[0].length));

  while (current) {
    // За первой частью условие обычно относится к другому хвату или к эффекту
    // попадания, а сама она остаётся уроном. Исключение — урон одного облика.
    // У следующих частей условие решает, наносить ли их
    const isConditional =
      parts.length > 0
        ? CONDITION_PATTERN.test(current.rest)
        : FORM_CONDITION_PATTERN.test(current.rest);

    if (isConditional) {
      break;
    }

    parts.push(current.part);

    const joiner = JOINER_PATTERN.exec(current.rest);

    current = joiner
      ? readDamagePart(current.rest.slice(joiner[0].length))
      : undefined;
  }

  return parts;
}

/**
 * Проверяет, что сайт уже прочитал из текста не меньше: та же первая часть и
 * частей не меньше. Лишние части сайта — урон с условием — остаются как есть.
 *
 * @param known - части урона сайта
 * @param parsed - части урона из текста
 * @returns true — текст ничего не добавит
 */
function isDamageKnown(known, parsed) {
  if (known.length < parsed.length) {
    return false;
  }

  const compared = known.length === parsed.length ? parsed : parsed.slice(0, 1);

  return compared.every(
    (part, index) =>
      part.formula === known[index].formula && part.type === known[index].type,
  );
}

/**
 * Дополняет урон атаки разобранным из текста. Текст главнее данных сайта, когда
 * тот потерял часть урона или приписал ей чужой тип: из «Колющий урон 8
 * (1к10 + 3) плюс урон огнём 3 (1к6)» сайт делает один урон огнём 1к10 + 3.
 *
 * @param action - действие существа
 * @returns действие с уроном либо то же действие, если добавить нечего
 */
function fillAttackDamage(action) {
  if (action.attackBonus === undefined || !Array.isArray(action.description)) {
    return action;
  }

  const parsed = parseAttackDamage(action.description);

  if (parsed.length === 0 || isDamageKnown(action.damageParts ?? [], parsed)) {
    return action;
  }

  return { ...action, damageParts: parsed };
}

/**
 * Дополняет урон атак во всех разделах листа существа. Исходная запись не
 * меняется.
 *
 * @param record - запись существа
 * @returns запись с уроном либо та же запись, если дополнять нечего
 */
export function fillCreatureAttackDamage(record) {
  const changedSections = {};

  for (const section of ACTION_SECTIONS) {
    const value = record.system?.[section];
    const actions = Array.isArray(value) ? value : value?.actions;

    if (Array.isArray(actions)) {
      const filled = actions.map(fillAttackDamage);

      if (filled.some((action, index) => action !== actions[index])) {
        changedSections[section] = Array.isArray(value)
          ? filled
          : { ...value, actions: filled };
      }
    }
  }

  if (Object.keys(changedSections).length === 0) {
    return record;
  }

  return { ...record, system: { ...record.system, ...changedSections } };
}
