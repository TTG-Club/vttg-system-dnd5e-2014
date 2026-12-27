/**
 * Приводит ссылки описаний к адресам записей компендиума.
 *
 * VTTG открывает ссылку внутри приложения, если её путь — ровно
 * `/<раздел>/<слаг>` записи (`srcSection` и `srcUrl`). Описания же ссылаются на
 * страницы сайта, а те бывают глубже (`/items/magic/…`), с запятыми и скобками
 * или с большой буквы. Ссылка на запись, которой в компендиуме нет, остаётся
 * обычной ссылкой на сайт.
 */

import { toItemSlug } from './itemFields.mjs';

/** Ссылка на сайт внутри описания */
const SITE_LINK = /(href=")(https?:\/\/(?:[a-z0-9]+\.)?ttg\.club)(\/[^"#?]*)/g;

/** Разделы, адрес страниц которых отличается от раздела записи */
const SECTION_ALIASES = [
  ['/items/magic/', '/magic-items/'],
  ['/traits/', '/feats/'],
];

/** Разделы предметов: слаг их записей приведён к виду, который понимает VTTG */
const ITEM_SECTIONS = /^\/(?:weapons|armors|items|magic-items)\//;

/**
 * Собирает адреса записей.
 *
 * @param records - записи компендиума
 * @returns множество путей `/<раздел>/<слаг>`
 */
export function collectRecordPaths(records) {
  return new Set(
    records
      .filter(({ srcSection, srcUrl }) => srcSection && srcUrl)
      .map(({ srcSection, srcUrl }) => `/${srcSection}/${srcUrl}`),
  );
}

/**
 * Путь записи, на которую ведёт ссылка.
 *
 * @param pathname - путь ссылки
 * @param index - адреса записей и повторов
 * @param index.paths - пути записей компендиума
 * @param index.aliases - путь страницы-повтора → путь записи
 * @returns путь записи либо `undefined`
 */
function resolveRecordPath(pathname, { paths, aliases }) {
  const alias = SECTION_ALIASES.find(([from]) => pathname.startsWith(from));

  const path = (
    alias ? pathname.replace(alias[0], alias[1]) : pathname
  ).replace(/\/$/, '');

  const normalized = ITEM_SECTIONS.test(path)
    ? `/${path.split('/')[1]}/${toItemSlug(path)}`
    : path.toLowerCase();

  return [path, normalized, aliases.get(normalized)].find((candidate) =>
    paths.has(candidate),
  );
}

/**
 * Переписывает ссылки во всех строках записи. Исходная запись не меняется.
 *
 * @param value - запись или её часть
 * @param index - адреса записей (`paths`) и страниц-повторов (`aliases`)
 * @returns та же запись с новыми ссылками
 */
export function rewriteRecordLinks(value, index) {
  if (typeof value === 'string') {
    return value.replace(SITE_LINK, (match, prefix, origin, pathname) => {
      const path = resolveRecordPath(pathname, index);

      return path ? `${prefix}${origin}${path}` : match;
    });
  }

  if (Array.isArray(value)) {
    return value.map((entry) => rewriteRecordLinks(entry, index));
  }

  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        rewriteRecordLinks(entry, index),
      ]),
    );
  }

  return value;
}
