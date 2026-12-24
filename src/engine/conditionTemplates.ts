/**
 * Шаблоны Active Effects для D&D 5e Conditions (PHB 2024)
 *
 * Каждый шаблон содержит предзаготовленные changes (числовые) и flags (булевые),
 * которые применяются автоматически при активации условия на акторе.
 *
 * Exhaustion — особый случай с уровнями (1-6, PHB 2024):
 * - Каждый уровень: -2 ко всем d20 тестам (атаки, спасброски, проверки/навыки,
 *   инициатива)
 * - Каждый уровень: -5 фт ко всем видам скорости
 * - Смерть на уровне 6
 */

import type {
  ActiveEffect,
  EffectChange,
  EffectDuration,
  EffectEscape,
  EffectFlagKey,
  EffectOrigin,
} from './activeEffectTypes.js';
import type { ConditionKey, ConditionRef } from './conditionKeys.js';
import type { WorldConditionDefinition } from './conditionRegistry.js';
import type { ConditionEntry } from './consts.js';
import type { EffectTrigger } from './effectTriggerTypes.js';

import { generateId } from '@vtt/shared';

import { isEffectDormant } from './activeEffectTypes.js';
import { DEATH_CONDITION_KEY, isCanonConditionKey } from './conditionKeys.js';
import { readWorldConditions } from './conditionRegistry.js';
import { CONDITIONS } from './consts.js';

// ── Общие наборы флагов ───────────────────────────────────────

/**
 * Следствия Недееспособности (PHB 2014): флаг `incapacitated` запрещает
 * действия, бонусные действия и реакции (`actionRestrictions.ts`). Помехи на
 * инициативу, как в 2024, у состояния нет.
 *
 * Вынесено в константу: состояния, включающие Недееспособность (Парализован,
 * Окаменевший, Ошеломлён, Без сознания), обязаны наследовать её следствия
 * целиком, а не повторять список по памяти.
 */
const INCAPACITATED_FLAGS: readonly EffectFlagKey[] = ['incapacitated'];

/**
 * Следствия беспомощности (PHB 2014): автопровал спасбросков Силы и Ловкости и
 * преимущество атак по существу. Общие у Парализованного, Окаменевшего,
 * Ошеломлённого и Находящегося без сознания.
 */
const HELPLESS_FLAGS: readonly EffectFlagKey[] = [
  'save.autoFail.strength',
  'save.autoFail.dexterity',
  'attacksAgainst.advantage',
];

// ── Типы ──────────────────────────────────────────────────────

/** Шаблон эффекта для состояния D&D 5e */
export interface ConditionEffectTemplate {
  /** Числовые модификаторы */
  changes: EffectChange[];
  /** Булевые флаги */
  flags: EffectFlagKey[];
  /**
   * Состояния, к которым это состояние даёт иммунитет (напр. Окаменевший →
   * иммунитет к Отравлению). Прокидывается в `ActiveEffect.conditionImmunities`
   * и блокирует наложение состояния через `getEntityConditionImmunities`.
   */
  conditionImmunities?: ConditionRef[];
  /** Есть ли уровни (для Exhaustion) */
  hasLevels?: boolean;
  /** Максимальный уровень (для Exhaustion) */
  maxLevel?: number;
  /**
   * Действие «вырваться», которое состояние несёт само по правилам. Получает
   * его любое наложение без своего блока — и плитка на листе, и атака, чей
   * автор выхода не описал.
   */
  escape?: EffectEscape;
  /**
   * Снятие после броска атаки: «В засаде» кончается своей атакой. Правило
   * состояния, как и выход из захвата: правка из мира его не отменяет.
   */
  consumeOn?: ActiveEffect['consumeOn'];
  /**
   * Срабатывания, которые состояние несёт само: «В засаде» снимается
   * заклинанием с вербальным компонентом, «Застигнутый врасплох» — в конце
   * своего первого хода. Правило состояния: правка из мира его не отменяет.
   */
  triggers?: readonly EffectTrigger[];
  /**
   * Состояние держит наложивший: «Схвачен» — схвачен КЕМ-ТО. Наложения от
   * разных наложивших лежат рядом (вырваться — от каждого отдельно), повторное
   * от того же — обновляет своё. Остальные одноимённые состояния не
   * складываются вовсе. Правило состояния: правка из мира его не отменяет.
   */
  perSource?: true;
}

/**
 * Выход из захвата (PHB 2014): действием — проверка Силы (Атлетика) или
 * Ловкости (Акробатика) в состязании с Атлетикой того, кто держит. Состязания
 * движок не бросает, поэтому результат держащего бросающий называет как Сл
 * (`askDc`), а не кнопка молчит.
 */
export const GRAPPLED_ESCAPE: EffectEscape = {
  cost: 'action',
  check: {
    skill: 'athletics',
    dc: 0,
    skills: [{ skill: 'athletics' }, { skill: 'acrobatics' }],
    askDc: true,
  },
};

/**
 * Засада кончается заклинанием с вербальным компонентом: шум выдаёт
 * спрятавшегося (PHB 2014, «Скрытность»). Своя атака снимает её полем `consumeOn`, «шум» и
 * «нашли» — кнопками под сообщением о засаде.
 */
const HIDDEN_TRIGGERS: readonly EffectTrigger[] = [
  {
    id: 'hidden.verbalSpell',
    event: 'spellCast',
    condition: 'spell.verbal === true',
    actions: [{ type: 'removeSelf' }],
  },
];

/**
 * «Застигнутый врасплох» (PHB 2014): в свой первый ход существо не
 * перемещается и не совершает действий, а реакции возвращаются, когда этот ход
 * окончен, — тогда состояние снимается само.
 */
const SURPRISED_TRIGGERS: readonly EffectTrigger[] = [
  {
    id: 'surprised.firstTurn',
    event: 'turnEnd',
    actions: [{ type: 'removeSelf' }],
  },
];

// ── Шаблоны Conditions ────────────────────────────────────────

/**
 * Шаблоны Active Effects для всех D&D 5e Conditions.
 *
 * Используются при клике на иконку состояния в ActorEffectsTab:
 * 1. Находим шаблон по ConditionKey
 * 2. Создаём ActiveEffect с changes и flags из шаблона
 * 3. Добавляем в actor.activeEffects
 */
export const CONDITION_EFFECT_TEMPLATES: Record<
  ConditionKey,
  ConditionEffectTemplate
> = {
  blinded: {
    changes: [],
    flags: [
      'attack.disadvantage',
      'attacksAgainst.advantage',
      'vision.blinded',
    ],
  },

  bloodied: {
    changes: [],
    flags: [],
    // Механики нет: на окровавленность ссылаются урон и умения
  },

  charmed: {
    changes: [],
    flags: [],
    // Механика «нельзя атаковать» — специфичная, не через числа/флаги
  },

  deafened: {
    changes: [],
    flags: [],
    // Автопровал проверок слуха — специфичная механика
  },

  exhaustion: {
    changes: [],
    flags: [],
    hasLevels: true,
    maxLevel: 6,
    // Changes и флаги собираются по степени: buildExhaustionChanges() и
    // buildExhaustionFlags()
  },

  frightened: {
    changes: [],
    flags: ['attack.disadvantage', 'abilityCheck.disadvantage'],
  },

  grappled: {
    changes: [],
    flags: ['speed.zero'],
    escape: GRAPPLED_ESCAPE,
    perSource: true,
  },

  // Как «Невидимый», но без `vision.invisible`: с этим флагом система называет
  // сущность невидимой, и ядро прячет её фишку от игроков, а спрятавшегося
  // союзники видят. Врагам фишку прячет ведущий, как обычно
  hidden: {
    changes: [],
    flags: ['attack.advantage', 'attacksAgainst.disadvantage'],
    consumeOn: 'carrierAttack',
    triggers: HIDDEN_TRIGGERS,
  },

  incapacitated: {
    changes: [],
    flags: [...INCAPACITATED_FLAGS],
  },

  invisible: {
    changes: [],
    flags: [
      'attack.advantage',
      'attacksAgainst.disadvantage',
      'vision.invisible',
    ],
  },

  paralyzed: {
    changes: [],
    flags: [...INCAPACITATED_FLAGS, 'speed.zero', ...HELPLESS_FLAGS],
    // Крит в пределах 5 фт автоматизировать нечем (нет флага «крит по мне»).
  },

  petrified: {
    changes: [],
    flags: [
      ...INCAPACITATED_FLAGS,
      'speed.zero',
      ...HELPLESS_FLAGS,
      // Сопротивление всему урону (PHB 2014) — по типу на каждый вид урона.
      'resistance.slashing',
      'resistance.piercing',
      'resistance.bludgeoning',
      'resistance.fire',
      'resistance.cold',
      'resistance.lightning',
      'resistance.thunder',
      'resistance.poison',
      'resistance.acid',
      'resistance.necrotic',
      'resistance.radiant',
      'resistance.force',
      'resistance.psychic',
    ],
    // Иммунитет к Отравлению (само состояние; урон ядом — лишь сопротивление).
    conditionImmunities: ['poisoned'],
  },

  poisoned: {
    changes: [],
    flags: ['attack.disadvantage', 'abilityCheck.disadvantage'],
  },

  prone: {
    changes: [],
    flags: [
      'attack.disadvantage',
      // PHB 2014: атака по лежащему в пределах 5 футов — с преимуществом,
      // дальше — с помехой. Дистанцию движок в этом месте не знает, поэтому
      // правило приближено по виду атаки: рукопашная бьёт вплотную,
      // дальнобойная — издали. Это ближе к правилу, чем прежнее «ничего».
      'attacksAgainst.melee.advantage',
      'attacksAgainst.ranged.disadvantage',
    ],
  },

  restrained: {
    changes: [],
    flags: [
      'speed.zero',
      'attack.disadvantage',
      'attacksAgainst.advantage',
      // PHB 2014: помеха на спасброски Ловкости.
      'save.disadvantage.dexterity',
    ],
  },

  stunned: {
    changes: [],
    // Ошеломлённый 2014 не может перемещаться — скорость 0, как у
    // Парализованного (в 2024 этот пункт убрали).
    flags: [...INCAPACITATED_FLAGS, 'speed.zero', ...HELPLESS_FLAGS],
  },

  surprised: {
    changes: [],
    flags: ['incapacitated', 'speed.zero'],
    triggers: SURPRISED_TRIGGERS,
  },

  unconscious: {
    changes: [],
    flags: [
      ...INCAPACITATED_FLAGS,
      'speed.zero',
      ...HELPLESS_FLAGS,
      // Без сознания включает Лежащего ничком: помеха на свои броски атаки и
      // те же поправки атак по нему
      'attack.disadvantage',
      'attacksAgainst.melee.advantage',
      'attacksAgainst.ranged.disadvantage',
    ],
    // Крит в пределах 5 фт автоматизировать нечем (нет флага «крит по мне»).
  },

  dead: {
    changes: [],
    // Чистая метка: механики нет намеренно. `speed.zero` запретил бы мастеру
    // перетаскивать токен трупа (ядро глушит перетаскивание при нулевой
    // скорости), а помехи и автопровалы мёртвому ничего не решают — по нему
    // не бьют и он ничего не кидает.
    flags: [],
  },
};

// ── Канон + состояния мира ────────────────────────────────────

/**
 * Значок состояния мира, для которого не выбрали ни иконку, ни картинку.
 *
 * Пустой значок в сетке статусов неотличим от «состояния нет», поэтому
 * умолчание обязано быть видимым.
 */
export const DEFAULT_CONDITION_ICON = 'tabler:activity-heartbeat';

/**
 * Состояния, у которых шаблон эффекта правке из мира НЕ подлежит.
 *
 * У Истощения `changes` собираются по текущей степени (`buildExhaustionChanges`),
 * и записанный в мире набор всё равно был бы затёрт при смене степени — правка
 * такого шаблона обещала бы то, чего не будет. Оформление (название, значок,
 * описание) правится и у него.
 */
const TEMPLATE_LOCKED_KEYS: readonly ConditionRef[] = ['exhaustion'];

/**
 * Шаблон эффекта этого состояния правке из мира не подлежит.
 *
 * Читает форма состояния: у такого состояния она правит только оформление и
 * прямо об этом говорит, вместо того чтобы принять правку и потерять её.
 *
 * @param conditionKey - ключ состояния
 * @returns `true`, если эффект состояния считается кодом
 */
export function isConditionTemplateLocked(conditionKey: ConditionRef): boolean {
  return TEMPLATE_LOCKED_KEYS.includes(conditionKey);
}

/** Состояние в собранном виде: справка, шаблон эффекта и происхождение. */
export interface RuntimeCondition {
  /** Справочная часть: название, значок, описание */
  entry: ConditionEntry;
  /** Шаблон эффекта, который состояние накладывает */
  template: ConditionEffectTemplate;
  /** Канонное состояние системы — удалить его из мира нельзя */
  isCanon: boolean;
  /** Канон, перекрытый записью мира */
  isOverridden: boolean;
}

/** Пустой шаблон — состоянию мира без эффекта. */
const EMPTY_TEMPLATE: ConditionEffectTemplate = { changes: [], flags: [] };

/** Список мира, по которому собран текущий кэш слияния. */
let cachedWorldConditions: readonly WorldConditionDefinition[] | null = null;

/** Последнее собранное слияние канона с состояниями мира. */
let cachedRuntimeConditions: RuntimeCondition[] = [];

/**
 * Собирает справочную запись состояния из определения мира.
 *
 * @param definition - состояние, заведённое в мире
 * @param canonAutoApply - правило канона, которое правка без своего правила
 *   наследует
 * @returns справочная часть состояния
 */
function toConditionEntry(
  definition: WorldConditionDefinition,
  canonAutoApply?: string,
): ConditionEntry {
  return {
    autoApply: definition.autoApply ?? canonAutoApply,
    key: definition.key,
    nameRu: definition.nameRu,
    nameEn: definition.nameEn ?? definition.nameRu,
    icon: definition.icon ?? DEFAULT_CONDITION_ICON,
    customImage: definition.customImage,
    description: definition.description,
    overlay: definition.overlay,
  };
}

/**
 * Все состояния рантайма: канон PHB, где записи мира заменяют одноимённые
 * канонные, плюс свои состояния стола в конце.
 *
 * Порядок канона сохраняется: правка «Отравленного» остаётся на месте
 * «Отравленного», иначе сетка состояний на листе перетасовывалась бы от одной
 * правки описания.
 *
 * @returns состояния со шаблонами и признаком происхождения
 */
export function listRuntimeConditions(): RuntimeCondition[] {
  const worldConditions = readWorldConditions();

  // Слияние КЭШИРУЕТСЯ по самому списку мира: справочник дёргают в горячих
  // местах (опознание состояния у каждого эффекта, подписи иммунитетов), а
  // список мира — стабильная ссылка, пока записи не менялись.
  if (cachedWorldConditions === worldConditions) {
    return cachedRuntimeConditions;
  }

  const overrides = new Map<ConditionRef, WorldConditionDefinition>();
  const own: WorldConditionDefinition[] = [];

  for (const definition of worldConditions) {
    if (isCanonConditionKey(definition.key)) {
      overrides.set(definition.key, definition);
    } else {
      own.push(definition);
    }
  }

  const canon = CONDITIONS.map((entry) => {
    const canonTemplate = isCanonConditionKey(entry.key)
      ? CONDITION_EFFECT_TEMPLATES[entry.key]
      : EMPTY_TEMPLATE;

    const override = overrides.get(entry.key);

    if (!override) {
      return {
        entry,
        template: canonTemplate,
        isCanon: true,
        isOverridden: false,
      };
    }

    return {
      entry: toConditionEntry(override, entry.autoApply),
      template: TEMPLATE_LOCKED_KEYS.includes(entry.key)
        ? canonTemplate
        : {
            ...override.template,
            // Степени — свойство самого состояния, а не его шаблона: их знает
            // только код (шкала Истощения на листе), и правка из мира их не
            // заводит и не отменяет. Выход из захвата — то же самое: правило
            // состояния, которого в записи мира нет.
            hasLevels: canonTemplate.hasLevels,
            maxLevel: canonTemplate.maxLevel,
            escape: canonTemplate.escape,
            consumeOn: canonTemplate.consumeOn,
            triggers: canonTemplate.triggers,
            perSource: canonTemplate.perSource,
          },
      isCanon: true,
      isOverridden: true,
    };
  });

  cachedWorldConditions = worldConditions;

  cachedRuntimeConditions = [
    ...canon,
    ...own.map((definition) => ({
      entry: toConditionEntry(definition),
      template: definition.template,
      isCanon: false,
      isOverridden: false,
    })),
  ];

  return cachedRuntimeConditions;
}

/**
 * Справочник состояний рантайма — замена канонному `CONDITIONS` для всего, что
 * показывает состояния пользователю.
 *
 * @returns справочные записи всех состояний
 */
export function listConditions(): ConditionEntry[] {
  return listRuntimeConditions().map((condition) => condition.entry);
}

/**
 * Состояния, доступные для выбора руками: всё, кроме метки смерти (её ставит и
 * снимает запас хитов).
 *
 * @returns справочные записи выбираемых состояний
 */
export function listSelectableConditions(): ConditionEntry[] {
  return listConditions().filter((entry) => entry.key !== DEATH_CONDITION_KEY);
}

/**
 * Находит состояние по ключу среди канона и состояний мира.
 *
 * @param conditionKey - ключ состояния
 * @returns состояние со шаблоном или `undefined`, если ключ неизвестен
 */
export function getRuntimeCondition(
  conditionKey: ConditionRef,
): RuntimeCondition | undefined {
  return listRuntimeConditions().find(
    (condition) => condition.entry.key === conditionKey,
  );
}

/**
 * Справочная запись состояния по ключу.
 *
 * @param conditionKey - ключ состояния
 * @returns запись или `undefined`, если ключ неизвестен
 */
export function getConditionEntry(
  conditionKey: ConditionRef,
): ConditionEntry | undefined {
  return getRuntimeCondition(conditionKey)?.entry;
}

/**
 * Шаблон эффекта состояния по ключу.
 *
 * @param conditionKey - ключ состояния
 * @returns шаблон или `undefined`, если ключ неизвестен
 */
export function getConditionTemplate(
  conditionKey: ConditionRef,
): ConditionEffectTemplate | undefined {
  return getRuntimeCondition(conditionKey)?.template;
}

/**
 * Держит ли состояние наложивший: наложения от разных наложивших лежат
 * рядом, а не заменяют друг друга ({@link ConditionEffectTemplate.perSource}).
 *
 * @param conditionKey - ключ состояния
 * @returns `true` у «Схвачен» и других состояний «от кого-то»
 */
export function isPerSourceCondition(conditionKey: ConditionRef): boolean {
  return getConditionTemplate(conditionKey)?.perSource === true;
}

// ── Exhaustion ────────────────────────────────────────────────

/**
 * Степени истощения PHB 2014, с которых включается каждый эффект. Эффекты
 * накапливаются: на третьей степени действуют и первая, и вторая.
 */
const EXHAUSTION_STEPS = {
  /** Помеха на проверки характеристик */
  checkDisadvantage: 1,
  /** Скорость уменьшается вдвое */
  halfSpeed: 2,
  /** Помеха на броски атаки и спасброски */
  attackSaveDisadvantage: 3,
  /** Максимум хитов уменьшается вдвое */
  halfHitPoints: 4,
  /** Скорость равна нулю */
  zeroSpeed: 5,
} as const;

/** Множитель максимума хитов на четвёртой степени истощения */
const EXHAUSTION_HIT_POINTS_MULTIPLIER = 0.5;

/**
 * Приоритет деления максимума хитов: после всех прибавок эффектов, как и
 * уменьшение максимума от срабатываний.
 */
const EXHAUSTION_HIT_POINTS_PRIORITY = 60;

/** Степень, на которой истощения нет */
export const EXHAUSTION_LEVEL_MIN = 0;

/** Смертельная степень истощения (PHB 2014: 6 = смерть) */
export const EXHAUSTION_LEVEL_MAX = 6;

/** Сколько степеней истощения снимает продолжительный отдых (PHB 2014) */
export const EXHAUSTION_LONG_REST_RECOVERY = 1;

/** Деления шкалы истощения: степени от первой до смертельной */
export const EXHAUSTION_LEVELS: readonly number[] = Array.from(
  { length: EXHAUSTION_LEVEL_MAX },
  (_unused, index) => index + 1,
);

/** Что даёт текущая степень истощения (PHB 2014) */
export interface ExhaustionEffects {
  /** Степень после приведения к границам шкалы */
  level: number;
  /** Помеха на проверки характеристик */
  checkDisadvantage: boolean;
  /** Скорость уменьшена вдвое */
  halfSpeed: boolean;
  /** Помеха на броски атаки и спасброски */
  attackSaveDisadvantage: boolean;
  /** Максимум хитов уменьшен вдвое */
  halfHitPoints: boolean;
  /** Скорость равна нулю */
  zeroSpeed: boolean;
  /** Смертельная ли степень */
  isLethal: boolean;
}

/**
 * Приводит степень истощения к границам шкалы.
 *
 * @param level - произвольная степень
 * @returns степень в пределах 0…6
 */
export function clampExhaustionLevel(level: number): number {
  return Math.max(
    EXHAUSTION_LEVEL_MIN,
    Math.min(Math.trunc(level), EXHAUSTION_LEVEL_MAX),
  );
}

/**
 * Что даёт степень истощения по правилам 2014. Эффекты накапливаются:
 * 1 — помеха на проверки характеристик, 2 — скорость вдвое, 3 — помеха на
 * атаки и спасброски, 4 — максимум хитов вдвое, 5 — скорость 0, 6 — смерть.
 *
 * @param level - степень истощения
 * @returns действующие эффекты и признак смертельной степени
 */
export function getExhaustionEffects(level: number): ExhaustionEffects {
  const currentLevel = clampExhaustionLevel(level);

  return {
    level: currentLevel,
    checkDisadvantage: currentLevel >= EXHAUSTION_STEPS.checkDisadvantage,
    halfSpeed: currentLevel >= EXHAUSTION_STEPS.halfSpeed,
    attackSaveDisadvantage:
      currentLevel >= EXHAUSTION_STEPS.attackSaveDisadvantage,
    halfHitPoints: currentLevel >= EXHAUSTION_STEPS.halfHitPoints,
    zeroSpeed: currentLevel >= EXHAUSTION_STEPS.zeroSpeed,
    isLethal: currentLevel === EXHAUSTION_LEVEL_MAX,
  };
}

/**
 * Текущая степень истощения сущности: её несёт эффект-состояние.
 *
 * @param effects - активные эффекты сущности
 * @returns степень истощения (0, если состояния нет)
 */
export function getEntityExhaustionLevel(
  effects: readonly ActiveEffect[] | undefined,
): number {
  for (const effect of effects ?? []) {
    if (resolveEffectConditionKey(effect) === 'exhaustion') {
      return clampExhaustionLevel(effect.exhaustionLevel ?? 1);
    }
  }

  return EXHAUSTION_LEVEL_MIN;
}

/**
 * Заменяет эффект истощения в списке на эффект нужной степени.
 *
 * Единая точка смены степени: панель листа, продолжительный отдых и любые
 * будущие источники обязаны идти через неё, иначе `changes` разойдутся со
 * степенью. Нулевая степень снимает состояние.
 *
 * @param effects - активные эффекты сущности
 * @param level - новая степень истощения
 * @returns новый список эффектов
 */
export function withExhaustionLevel(
  effects: readonly ActiveEffect[],
  level: number,
): ActiveEffect[] {
  const withoutExhaustion = effects.filter(
    (effect) => resolveEffectConditionKey(effect) !== 'exhaustion',
  );

  const nextLevel = clampExhaustionLevel(level);

  if (nextLevel === EXHAUSTION_LEVEL_MIN) {
    return withoutExhaustion;
  }

  const exhaustionEffect = buildConditionActiveEffect('exhaustion', {
    exhaustionLevel: nextLevel,
  });

  return exhaustionEffect
    ? [...withoutExhaustion, exhaustionEffect]
    : withoutExhaustion;
}

/**
 * Числовые изменения степени истощения (PHB 2014): из всех эффектов числом
 * выражается только деление максимума хитов на четвёртой степени. Помехи и
 * скорость — флаги, их собирает {@link buildExhaustionFlags}.
 *
 * @param exhaustionLevel - текущий уровень истощения (1-6)
 * @returns массив EffectChange для этого уровня
 */
export function buildExhaustionChanges(
  exhaustionLevel: number,
): EffectChange[] {
  if (!getExhaustionEffects(exhaustionLevel).halfHitPoints) {
    return [];
  }

  return [
    {
      key: 'hitPoints.max',
      mode: 'multiply',
      value: String(EXHAUSTION_HIT_POINTS_MULTIPLIER),
      priority: EXHAUSTION_HIT_POINTS_PRIORITY,
    },
  ];
}

/**
 * Флаги степени истощения (PHB 2014): помеха на проверки с 1 степени,
 * скорость вдвое со 2, помеха на атаки и спасброски с 3, скорость 0 с 5.
 *
 * @param exhaustionLevel - текущий уровень истощения (1-6)
 * @returns флаги эффекта для этого уровня
 */
export function buildExhaustionFlags(exhaustionLevel: number): EffectFlagKey[] {
  const effects = getExhaustionEffects(exhaustionLevel);
  const flags: EffectFlagKey[] = [];

  if (effects.checkDisadvantage) {
    flags.push('abilityCheck.disadvantage');
  }

  if (effects.attackSaveDisadvantage) {
    flags.push('attack.disadvantage', 'save.disadvantage');
  }

  if (effects.zeroSpeed) {
    flags.push('speed.zero');
  } else if (effects.halfSpeed) {
    flags.push('speed.half');
  }

  return flags;
}

// ── Опознание состояния ───────────────────────────────────────

/**
 * Опознаёт ключ состояния эффекта: по явному `conditionKey` либо по совпадению
 * `id`/имени с записью состояния (легаси-данные без `conditionKey`).
 *
 * Единственный способ понять «какое это состояние»: сравнение по имени
 * ненадёжно — переименованный эффект перестал бы опознаваться, — поэтому имя
 * остаётся лишь откатом для старых записей.
 *
 * @param effect - эффект
 * @returns ключ состояния или `undefined`, если эффект не является состоянием
 */
export function resolveEffectConditionKey(
  effect: ActiveEffect,
): ConditionRef | undefined {
  if (effect.conditionKey) {
    return effect.conditionKey;
  }

  const entry = listConditions().find(
    (conditionEntry) =>
      conditionEntry.key === effect.id
      || conditionEntry.nameRu === effect.name
      || conditionEntry.nameEn === effect.name,
  );

  return entry?.key;
}

/**
 * Настроенный ли это эффект, а не наложенное состояние: у применения и
 * включения есть кнопка или переключатель, у ауры — радиус и круг
 * получателей. Готовое состояние внутри не делает их наложенным состоянием:
 * «Гнев природы» хранит «Опутанного» для целей, и снятие состояния с самого
 * паладина не должно уносить его кнопку.
 *
 * @param effect - эффект сущности
 * @returns `true` для применения, включения и ауры
 */
export function isConfiguredEffect(effect: ActiveEffect): boolean {
  return effect.activation !== undefined || effect.aura !== undefined;
}

/**
 * Метит ли эффект состоянием самого носителя. Не метят аура, которая раздаёт
 * состояние другим, и спящий шаблон применения или включения: в нём
 * состояние ждёт кнопки, а не действует.
 *
 * @param effect - эффект сущности
 * @returns `true`, если состояние эффекта (если оно есть) лежит на носителе
 */
export function isConditionOnHolder(effect: ActiveEffect): boolean {
  if (effect.aura && !effect.aura.applyToSelf) {
    return false;
  }

  return !(effect.activation !== undefined && isEffectDormant(effect));
}

/**
 * Несёт ли эффект состояние самой сущности (см. {@link isConditionOnHolder}).
 *
 * @param effect - активный эффект сущности
 * @param conditionKey - ключ состояния
 * @returns `true`, если эффект — это состояние на самой сущности
 */
export function isOwnConditionEffect(
  effect: ActiveEffect,
  conditionKey: ConditionRef,
): boolean {
  return (
    isConditionOnHolder(effect)
    && resolveEffectConditionKey(effect) === conditionKey
  );
}

/**
 * Список эффектов без наложенного состояния. Шаблоны применения, включения и
 * ауры с этим состоянием — не наложенное состояние, снятие их не трогает: у
 * них своя строка с удалением.
 *
 * @param effects - эффекты сущности
 * @param key - ключ снимаемого состояния
 * @returns эффекты, которые остаются
 */
export function dropConditionEffects(
  effects: readonly ActiveEffect[],
  key: ConditionRef,
): ActiveEffect[] {
  return effects.filter(
    (effect) =>
      isConfiguredEffect(effect) || resolveEffectConditionKey(effect) !== key,
  );
}

// ── Сборка эффекта состояния ──────────────────────────────────

/** Опции сборки ActiveEffect для состояния */
export interface BuildConditionEffectOptions {
  /** Источник эффекта (по умолчанию `condition`) */
  origin?: EffectOrigin;
  /** Длительность (по умолчанию постоянная) */
  duration?: EffectDuration;
  /** Цель применения: на себя или на цель атаки (для райдеров — `target`) */
  effectTarget?: ActiveEffect['effectTarget'];
  /** Уровень истощения (учитывается только для `exhaustion`) */
  exhaustionLevel?: number;
}

/**
 * Собирает ActiveEffect для состояния D&D 5e из шаблона.
 *
 * Единый источник правды для наложения состояний (тоггл на листе актора,
 * применение по цели атаки, райдеры). Проставляет `conditionKey` — он нужен
 * для проверки иммунитета цели и устойчивого опознания состояния.
 *
 * @param conditionKey - ключ состояния
 * @param options - источник, длительность, цель применения, уровень истощения
 * @returns готовый ActiveEffect или `null`, если состояние неизвестно
 */
export function buildConditionActiveEffect(
  conditionKey: ConditionRef,
  options: BuildConditionEffectOptions = {},
): ActiveEffect | null {
  const runtimeCondition = getRuntimeCondition(conditionKey);

  if (!runtimeCondition) {
    return null;
  }

  const condition = runtimeCondition.entry;
  const template = runtimeCondition.template;
  const isExhaustion = conditionKey === 'exhaustion';

  const exhaustionLevel = isExhaustion
    ? clampExhaustionLevel(options.exhaustionLevel ?? 1)
    : EXHAUSTION_LEVEL_MIN;

  const changes = isExhaustion
    ? buildExhaustionChanges(exhaustionLevel)
    : [...template.changes];

  const effect: ActiveEffect = {
    id: generateId('effect'),
    name: condition.nameRu,
    description: condition.description,
    icon: condition.icon,
    disabled: false,
    origin: options.origin ?? 'condition',
    transfer: false,
    duration: options.duration ?? { type: 'permanent' },
    changes,
    flags: isExhaustion
      ? buildExhaustionFlags(exhaustionLevel)
      : [...template.flags],
    conditionKey,
  };

  // Степень нужна панели истощения: по набору `changes` её уже не восстановить
  if (isExhaustion) {
    effect.exhaustionLevel = exhaustionLevel;
  }

  if (options.effectTarget) {
    effect.effectTarget = options.effectTarget;
  }

  if (template.conditionImmunities && template.conditionImmunities.length > 0) {
    effect.conditionImmunities = [...template.conditionImmunities];
  }

  if (template.escape) {
    effect.escape = template.escape;
  }

  if (template.consumeOn) {
    effect.consumeOn = template.consumeOn;
  }

  if (template.triggers && template.triggers.length > 0) {
    effect.triggers = template.triggers.map((trigger) => ({ ...trigger }));
  }

  return effect;
}
