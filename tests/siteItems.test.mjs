import assert from 'node:assert/strict';

import { it } from 'vitest';

import {
  collectRecordPaths,
  rewriteRecordLinks,
} from '../scripts/lib/items/compendiumLinks.mjs';
import {
  addItemSources,
  convertSiteItems,
} from '../scripts/lib/items/convertSiteItems.mjs';
import { ITEM_SECTION_GROUP } from '../scripts/lib/items/itemSections.mjs';
import { loadEngineBundle } from './helpers/engineBundle.mjs';

const { validateGameItem } = await loadEngineBundle(`
  export * from './src/engine/index.ts';
`);

const ORIGIN = 'https://site.test';
const PLAYERS_BOOK = { shortName: 'PHB', name: 'Книга игрока' };
const MASTERS_BOOK = { shortName: 'DMG', name: 'Руководство мастера' };

/**
 * Карточка сайта.
 *
 * @param {string} url - адрес страницы
 * @param {[string, string]} names - русское и английское названия
 * @param {object} fields - остальные поля карточки
 */
function createEntry(url, [rus, eng], fields) {
  return {
    url,
    card: { name: { rus, eng }, source: PLAYERS_BOOK, ...fields },
  };
}

const LONGSWORD = createEntry(
  '/weapons/longsword',
  ['Длинный меч', 'Longsword'],
  {
    typeRaw: 'WAR_MELE',
    numberDice: 1,
    damageDice: 'd8',
    twoHandDamageDice: 'd10',
    damageType: 'SLASHING',
    price: '15 зм.',
    weight: 3,
    properties: [{ name: 'Универсальное' }],
  },
);

const LIGHT_CROSSBOW = createEntry(
  '/weapons/crossbow,_light',
  ['Арбалет, лёгкий', 'Crossbow, light'],
  {
    typeRaw: 'SIMPLE_RANGED',
    numberDice: 1,
    damageDice: 'd8',
    damageType: 'PIERCING',
    minDistance: 80,
    maxDistance: 320,
    price: '25 зм.',
    weight: 5,
    properties: [
      { name: 'Боеприпас' },
      { name: 'Двуручное' },
      { name: 'Перезарядка' },
    ],
  },
);

const PLATE = createEntry('/armors/plate_armor', ['Латы', 'Plate Armor'], {
  typeRaw: 'HEAVY',
  armorClassRaw: 18,
  disadvantage: true,
  requirement: 15,
  price: '1500 зм.',
  weight: 65,
});

const CARDS = {
  weapons: [LONGSWORD, LIGHT_CROSSBOW],
  armors: [PLATE],
  items: [
    createEntry('/items/longsword', ['Длинный меч', 'Longsword'], {
      categoriesRaw: ['WEAPON', 'MARTIAL_WEAPON'],
      description: ['{@b Урон:} 1к8', 'Прямой клинок.'],
    }),
    createEntry('/items/revolver', ['Револьвер', 'Revolver'], {
      source: MASTERS_BOOK,
      categoriesRaw: ['FIRE_WEAPON'],
      description: [
        '{@b Урон:} 2к8 колющий',
        '{@b Свойства:} {@link Боекомплект | url:/screens/reload} (6 выстрелов), Боеприпас (дис. 40/120)',
      ],
    }),
    createEntry('/items/backpack', ['Рюкзак', 'Backpack'], {
      categoriesRaw: ['ADVENTURING_GEAR', 'CONTAINER'],
      price: '2.0 зм',
      weight: 5,
      description: ['Вместимость: 1 кубический фут/30 фунтов (15 кг.)'],
    }),
    createEntry('/items/waterskin', ['Бурдюк', 'Waterskin'], {
      categoriesRaw: ['ADVENTURING_GEAR', 'CONTAINER'],
      description: ['Вместимость: 4 пинты жидкости'],
    }),
    createEntry('/items/torch', ['Факел', 'Torch'], { price: '1 мм' }),
    createEntry('/items/rations_(1_day)', ['Рационы (1 день)', 'Rations'], {
      price: '5.0 см',
    }),
    createEntry("/items/explorer's_pack", ['Набор', "Explorer's Pack"], {
      categoriesRaw: ['ADVENTURING_GEAR', 'SET'],
      description: [
        'Набор включает в себя:',
        '{@item рюкзак [backpack] | url:Backpack}, 10 {@item факелов [torch] | url:Torch} и {@item рационы [rations] | url:Rations_(1_day)} на 5 дней.',
      ],
    }),
    createEntry('/items/arrows', ['Стрелы', 'Arrows'], {
      categoriesRaw: ['AMMUNITION'],
      price: '1.0 зм',
      weight: 1,
      description: ['{@b Количество:} 20 штук'],
    }),
    createEntry("/items/thieves'_tools", ['Воровские', "Thieves' Tools"], {
      categoriesRaw: ['ADVENTURING_GEAR', 'TOOL'],
    }),
  ],
  magicItems: [
    createEntry('/items/magic/weapon_+1', ['Оружие +1', 'Weapon +1'], {
      typeRaw: 'WEAPON',
      rarityRaw: 'UNCOMMON',
      special: ['любое оружие'],
      bonus: 1,
    }),
    createEntry('/items/magic/efreeti_chain', ['Латы ифритов', 'Efreeti'], {
      typeRaw: 'ARMOR',
      rarityRaw: 'LEGENDARY',
      customization: true,
      detailType: [{ url: '/armors/plate_armor' }],
      description: ['Вы получаете бонус {@b +3} к КД.'],
    }),
    createEntry('/items/magic/shield_wand', ['Палочка', 'Wand'], {
      typeRaw: 'WAND',
      rarityRaw: 'RARE',
      customization: true,
      custSpecial: ['заклинателем'],
      images: ['/s3/wand.webp'],
      mechanics: {
        activation: 'CARRIED',
        activeEffects: null,
        resource: {
          maxCharges: 7,
          recharge: '1к6+1',
          rechargeEvent: 'DAWN',
          cost: null,
        },
      },
    }),
    createEntry('/items/magic/potion', ['Зелье', 'Potion'], {
      typeRaw: 'POTION',
      rarityRaw: 'COMMON',
      consumed: true,
      costRaw: 50,
      description: ['{@roll 2d4 + 2} хитов, {@roll 1к | text:1к6}, {@roll 1к}'],
    }),
  ],
};

const { items, aliases } = convertSiteItems(CARDS, ORIGIN);

/**
 * Запись по английскому названию.
 *
 * @param {string} nameEn - английское название
 */
function findItem(nameEn) {
  const item = items.find((candidate) => candidate.nameEn === nameEn);

  assert.ok(item, `нет записи «${nameEn}»`);

  return item;
}

it('every converted item passes the system item check', () => {
  for (const item of items) {
    assert.doesNotThrow(() => validateGameItem(item), item.id);
  }
});

it('every item lies in a section of the tree', () => {
  const sections = ITEM_SECTION_GROUP.children.map(({ section }) => section);

  for (const item of items) {
    assert.ok(sections.includes(item.section), item.id);
  }
});

it('weapon keeps damage, grip and cost of the site', () => {
  const longsword = findItem('Longsword');

  assert.equal(longsword.baseType, 'longsword');
  assert.equal(longsword.weaponCategory, 'martial');
  assert.equal(longsword.cost, '15 зм');

  assert.deepEqual(longsword.damageParts, [
    { formula: '1к8', type: 'slashing', versatileFormula: '1к10' },
  ]);

  const crossbow = findItem('Crossbow, light');

  assert.equal(crossbow.baseType, 'light-crossbow');
  assert.equal(crossbow.ammunitionType, 'bolts');
  assert.deepEqual(crossbow.range, { normal: 80, long: 320 });
});

it('weapon repeated in gear becomes one record with its description', () => {
  assert.equal(items.filter(({ nameEn }) => nameEn === 'Longsword').length, 1);

  assert.equal(findItem('Longsword').description, '<p>Прямой клинок.</p>');
  assert.equal(aliases.get('/items/longsword'), '/weapons/longsword');
});

it('weapon described only in gear text gets its combat fields', () => {
  const revolver = findItem('Revolver');

  assert.equal(revolver.type, 'weapon');
  assert.equal(revolver.rangeType, 'ranged');

  assert.deepEqual(revolver.damageParts, [
    { formula: '2к8', type: 'piercing' },
  ]);

  assert.deepEqual(revolver.range, { normal: 40, long: 120 });
  assert.equal(revolver.description, '');
});

it('heavy armor ignores dexterity', () => {
  const plate = findItem('Plate Armor');

  assert.equal(plate.baseType, 'plate');
  assert.equal(plate.baseArmorAC, 18);
  assert.equal(plate.maxDexBonus, 0);
  assert.equal(plate.stealthDisadvantage, true);
  assert.equal(plate.strengthRequirement, 15);
});

it('ammunition is counted by piece, not by bundle', () => {
  const arrows = findItem('Arrows');

  assert.equal(arrows.quantity, 20);
  assert.equal(arrows.weight, 0.05);
  assert.equal(arrows.cost, '0.05 зм');
  assert.equal(arrows.consumable, true);
});

it('kit lists its items with quantities', () => {
  assert.deepEqual(findItem("Explorer's Pack").contents, [
    { url: 'backpack', name: 'Рюкзак' },
    { url: 'torch', name: 'Факел', quantity: 10 },
    { url: 'rations_1_day', name: 'Рационы (1 день)', quantity: 5 },
  ]);
});

it('tool and container get their own fields', () => {
  const tools = findItem("Thieves' Tools");

  assert.equal(tools.type, 'tool');
  assert.equal(tools.baseToolType, 'thieves-tools');
  assert.deepEqual(findItem('Backpack').container, { capacityWeight: 30 });
});

it('waterskin is not a bag: a kit would swallow it', () => {
  assert.equal(findItem('Waterskin').container, undefined);
});

it('«any weapon» becomes a ready weapon of every kind', () => {
  const sword = findItem('Longsword +1');
  const crossbow = findItem('Crossbow, light +1');

  assert.equal(sword.magicBonus, 1);
  assert.equal(sword.damageParts[0].formula, '1к8');
  assert.equal(sword.cost, '415 зм');
  assert.equal(sword.srcVariant, undefined);
  assert.equal(crossbow.srcVariant, true);
  assert.equal(crossbow.srcUrl, sword.srcUrl);
});

it('magic armor takes class from its base and bonus from the text', () => {
  const armor = findItem('Efreeti');

  assert.equal(armor.baseArmorAC, 18);
  assert.equal(armor.magicBonus, 3);
  assert.equal(armor.magicAttunement, 'required');
});

it('armor bonus given as an effect is not counted twice', () => {
  const [armor] = convertSiteItems(
    {
      ...CARDS,
      magicItems: [
        createEntry('/items/magic/armor', ['Доспех', 'Test Armor'], {
          typeRaw: 'ARMOR',
          rarityRaw: 'RARE',
          detailType: [{ url: '/armors/plate_armor' }],
          description: ['Вы получаете бонус +1 к КД.'],
          mechanics: {
            activation: 'EQUIPPED',
            activeEffects: [
              { changes: [{ key: 'armorClass', mode: 'add', value: '1' }] },
            ],
            resource: null,
          },
        }),
      ],
    },
    ORIGIN,
  ).items.slice(-1);

  assert.equal(armor.magicBonus, undefined);
  assert.equal(armor.activeEffects.length, 1);
});

it('charges, attunement condition and picture reach the record', () => {
  const wand = findItem('Wand');

  assert.deepEqual(wand.uses, {
    max: 7,
    current: 7,
    recovery: 'dawn',
    formula: '1к6+1',
  });

  assert.equal(wand.activeWhenCarried, true);
  assert.equal(wand.image, `${ORIGIN}/s3/wand.webp`);
  assert.match(wand.description, /Требуется настройка: заклинателем/);
});

it('rolls stay clickable, broken formulas stay text', () => {
  const potion = findItem('Potion');

  assert.equal(potion.consumable, true);
  assert.equal(potion.cost, '50 зм');

  assert.equal(
    potion.description,
    '<p>{@roll 2к4+2|text:2d4 + 2} хитов, {@roll 1к6}, 1к</p>',
  );
});

it('site links lead to the records of the pack', () => {
  const index = {
    paths: collectRecordPaths([
      ...items,
      { srcSection: 'spells', srcUrl: 'web' },
    ]),
    aliases,
  };

  /**
   * Переписывает одну ссылку.
   *
   * @param {string} address - адрес на сайте
   */
  const rewrite = (address) =>
    rewriteRecordLinks({ text: `<a href="${address}">x</a>` }, index).text;

  /**
   * Ожидаемая ссылка.
   *
   * @param {string} address - адрес на сайте
   */
  const link = (address) => `<a href="${address}">x</a>`;

  assert.equal(
    rewrite('https://ttg.club/items/magic/Potion'),
    link('https://ttg.club/magic-items/potion'),
  );

  assert.equal(
    rewrite('https://ttg.club/items/longsword'),
    link('https://ttg.club/weapons/longsword'),
  );

  assert.equal(
    rewrite('https://ttg.club/weapons/Crossbow,_light'),
    link('https://ttg.club/weapons/crossbow_light'),
  );

  assert.equal(
    rewrite('https://ttg.club/spells/Web'),
    link('https://ttg.club/spells/web'),
  );

  assert.equal(
    rewrite('https://ttg.club/items/magic/unknown'),
    link('https://ttg.club/items/magic/unknown'),
  );
});

it('books of the items are added to the source list once', () => {
  const sources = addItemSources(CARDS, [{ key: 'phb', name: 'Книга' }]);

  assert.deepEqual(
    sources.map(({ key }) => key),
    ['phb', 'dmg'],
  );
});
