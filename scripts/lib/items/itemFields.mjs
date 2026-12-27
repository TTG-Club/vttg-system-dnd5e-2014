/**
 * Общее у всех предметов сайта: адреса, стоимость, вес и конверт записи.
 */

import { siteMarkupToHtml } from './siteMarkup.mjs';

/** Стоимость на сайте: «25 зм.», «10.0 зм», «4 мм» */
const PRICE_PATTERN = /^(\d+(?:[.,]\d+)?) ?(мм|см|эм|зм|пм)\.?$/;

/** Знаков после запятой у веса и стоимости одной штуки */
const FRACTION_DIGITS = 3;

/** Редкость обычного предмета и предмета, редкость которого сайт не назвал */
export const NO_RARITY = 'none';

/**
 * Слаг страницы сайта в виде, который VTTG узнаёт в ссылках: только латиница,
 * цифры и `_ . ~ -` (`crossbow,_light` → `crossbow_light`).
 *
 * @param url - адрес страницы или её слаг
 * @returns слаг
 */
export function toItemSlug(url) {
  const last = url.split('/').filter(Boolean).at(-1) ?? '';

  let decoded = last;

  try {
    decoded = decodeURIComponent(last);
  } catch {
    // Битое кодирование в адресе: берём его как есть
  }

  return decoded
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^\w.~-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Слаг через дефис — для идентификаторов и ключей системы.
 *
 * @param slug - слаг страницы
 * @returns слаг из латиницы, цифр и дефисов
 */
export function toKebab(slug) {
  return slug
    .toLowerCase()
    .replaceAll('+', '-plus-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Число без хвоста нулей.
 *
 * @param value - число
 * @returns число, округлённое до тысячных
 */
export function roundNumber(value) {
  return Number(value.toFixed(FRACTION_DIGITS));
}

/**
 * Стоимость в записи системы («25 зм»). Сайт пишет её с точкой на конце и с
 * дробным нулём — такую строку система читает как ноль.
 *
 * @param price - стоимость с сайта
 * @param quantity - на сколько штук она указана
 * @returns стоимость одной штуки; пусто — не продаётся
 */
export function formatCost(price, quantity = 1) {
  const match = PRICE_PATTERN.exec(String(price ?? '').trim());

  if (!match) {
    return '';
  }

  const value = Number(match[1].replace(',', '.'));

  return value > 0 ? `${roundNumber(value / quantity)} ${match[2]}` : '';
}

/**
 * Название без двойных и крайних пробелов — на сайте они встречаются.
 *
 * @param name - название с сайта
 * @returns название для записи
 */
export function cleanName(name) {
  return name.replace(/\s+/g, ' ').trim();
}

/**
 * Поля, одинаковые у всех предметов.
 *
 * @param entry - карточка сайта
 * @param entry.url - адрес страницы
 * @param entry.card - поля страницы
 * @param options - окружение
 * @param options.origin - адрес сайта
 * @param options.srcSection - раздел, которым на запись ссылаются описания
 * @returns конверт записи
 */
export function createItemEnvelope({ url, card }, { origin, srcSection }) {
  const slug = toItemSlug(url);
  const sourceKey = card.source.shortName.toLowerCase();

  return {
    id: `${toKebab(slug)}-${toKebab(sourceKey)}`,
    srcSection,
    srcUrl: slug,
    name: cleanName(card.name.rus),
    nameEn: cleanName(card.name.eng),
    description: siteMarkupToHtml(card.description, origin),
    quantity: 1,
    weight: card.weight ?? 0,
    cost: formatCost(card.price),
    rarity: NO_RARITY,
    equipped: false,
    isMagical: false,
    sourceKey,
    isSRD: false,
    isReadOnly: true,
  };
}
