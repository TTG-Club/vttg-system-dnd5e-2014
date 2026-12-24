<script setup lang="ts">
  import {
    HostItemImage,
    isItemImageSupported,
  } from '../composables/hostItemImage';

  /**
   * Своя картинка предмета или заклинания, а без неё — значок. На приложении
   * без картинок предметов — всегда значок.
   *
   * Размер задаёт вызывающий классом: он достаётся и картинке, и значку. Слот
   * по умолчанию заменяет значок своим.
   */
  defineOptions({ inheritAttrs: false });

  defineProps<{
    /** Адрес из поля `image` записи — как хранится */
    image?: string;
    /** Значок, когда картинки нет */
    icon: string;
    /** Название записи — для экранного диктора */
    name?: string;
  }>();
</script>

<template>
  <HostItemImage
    v-if="isItemImageSupported"
    v-bind="$attrs"
    :image="image"
    :icon="icon"
    :name="name"
  >
    <slot>
      <UIcon
        v-bind="$attrs"
        :name="icon"
      />
    </slot>
  </HostItemImage>

  <slot v-else>
    <UIcon
      v-bind="$attrs"
      :name="icon"
    />
  </slot>
</template>
