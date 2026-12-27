/**
 * Разделы предметов в дереве компендиума. В выгрузке сайта 2014 их нет; состав
 * и вид — те же, что у компендиума 2024.
 */

const RARITY_FILTER = {
  id: 'rarity',
  label: 'Редкость',
  type: 'enum',
  path: 'rarity',
  format: 'itemRarity',
  style: 'badges',
};

const MAGIC_FILTER = {
  id: 'props',
  label: 'Свойства',
  type: 'toggles',
  toggles: [
    {
      label: 'Магический',
      path: 'isMagical',
      icon: 'tabler:sparkles',
      color: 'primary',
    },
  ],
};

const SOURCE_FILTER = {
  id: 'source',
  label: 'Источник',
  type: 'enum',
  path: 'sourceKey',
  style: 'list',
  collapsed: true,
};

/** Раздел, где обычные вещи лежат вместе с магическими */
const MIXED_VIEW = {
  layout: 'filtered',
  filters: [MAGIC_FILTER, RARITY_FILTER, SOURCE_FILTER],
};

/** Раздел только магических вещей */
const MAGIC_VIEW = {
  layout: 'filtered',
  filters: [RARITY_FILTER, SOURCE_FILTER],
};

/** Раздел только обычных вещей */
const PLAIN_VIEW = { layout: 'filtered', filters: [SOURCE_FILTER] };

/**
 * Описывает лист дерева.
 *
 * @param section - папка раздела
 * @param name - название
 * @param icon - значок
 * @param view - вид раздела
 * @param dataKind - тип записей
 * @returns узел дерева
 */
function createLeaf(section, name, icon, view, dataKind = 'equipment') {
  return { section, name, icon, dataKind, view };
}

/** Группа «Снаряжение» дерева компендиума */
export const ITEM_SECTION_GROUP = {
  group: 'equipment',
  name: 'Снаряжение',
  icon: 'tabler:briefcase',
  children: [
    createLeaf('weapons', 'Оружие', 'tabler:sword', MIXED_VIEW, 'weapon'),
    createLeaf('armor', 'Доспехи', 'tabler:shield', MIXED_VIEW),
    createLeaf('tools', 'Инструменты', 'tabler:tools', PLAIN_VIEW, 'tool'),
    createLeaf('gear', 'Снаряжение приключенца', 'tabler:backpack', MIXED_VIEW),
    createLeaf('potions', 'Зелья', 'tabler:flask', MAGIC_VIEW),
    createLeaf('rings', 'Кольца', 'tabler:circle', MAGIC_VIEW),
    createLeaf('wands', 'Жезлы и посохи', 'tabler:wand', MAGIC_VIEW),
    createLeaf('wondrous', 'Чудесные предметы', 'tabler:diamond', MAGIC_VIEW),
    createLeaf('vehicles', 'Животные и транспорт', 'tabler:horse', PLAIN_VIEW),
    createLeaf('goods', 'Товары', 'tabler:coins', PLAIN_VIEW),
  ],
};
