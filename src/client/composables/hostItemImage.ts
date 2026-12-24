/**
 * Свои картинки предметов — возможность приложения, а не системы: компоненты
 * `ItemImage` и `ItemImageField` и функция `useItemImageUrl` есть в VTTG 1.0.166
 * и новее. Система работает и на более старом приложении, поэтому обращается к
 * ним только отсюда: без них строки показывают обычные значки, а в формах нет
 * поля «Картинка».
 *
 * Модули приложения берутся целиком (`import * as`): именованный импорт того,
 * чего приложение не отдаёт, дал бы `undefined` на месте компонента.
 *
 * @module composables/hostItemImage
 */
import type { BaseGameItem } from '@vtt/shared';

import * as hostComponents from '@/shared_ui/components';
import * as hostComposables from '@/shared_ui/composables';

/** Приложение умеет свои картинки предметов */
export const isItemImageSupported =
  'ItemImage' in hostComponents
  && 'ItemImageField' in hostComponents
  && 'useItemImageUrl' in hostComposables;

/** Картинка записи из приложения; рисовать только при {@link isItemImageSupported} */
export const HostItemImage = hostComponents.ItemImage;

/** Поле «Картинка» из приложения; рисовать только при {@link isItemImageSupported} */
export const HostItemImageField = hostComponents.ItemImageField;

/** Доступ к адресу своей картинки записи */
interface ItemImageUrlAccess {
  /** Полный адрес картинки; `undefined` — рисуйте значок */
  getItemImageUrl: (item: Pick<BaseGameItem, 'image'>) => string | undefined;
}

/**
 * Адреса своих картинок предметов. Приложение картинок не умеет — адреса нет ни
 * у одной записи.
 *
 * @returns функция, которая по записи отдаёт адрес для `img`
 */
export function useItemImageUrl(): ItemImageUrlAccess {
  return isItemImageSupported
    ? hostComposables.useItemImageUrl()
    : { getItemImageUrl: () => undefined };
}
