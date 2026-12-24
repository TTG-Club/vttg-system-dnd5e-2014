<script setup lang="ts">
  import type { ProficiencyBaseType } from './utils/proficiencySelection';

  import { computed, ref, watch } from 'vue';

  import UDraggableModal from '@/shared_ui/components/UDraggableModal.vue';
  import { Z_INDEX } from '@/shared_ui/consts';

  import { useSystemDataStore } from '../../stores/systemDataStore';
  import { MODAL_BUTTON_LABELS, PROFICIENCY_MODAL_LABELS } from './constants';
  import {
    filterKnownProficiencyKeys,
    isProficiencyCategorySelected,
    isProficiencyItemSelected,
    toggleProficiencyCategory,
    toggleProficiencyItem,
  } from './utils/proficiencySelection';

  interface Props {
    open: boolean;
    /** Текущие владения оружием (ключи) */
    selectedWeapons: string[];
  }

  const props = defineProps<Props>();

  const emit = defineEmits<{
    'update:open': [value: boolean];
    'apply': [weapons: string[]];
  }>();

  const isOpen = computed({
    get: () => props.open,
    set: (value) => emit('update:open', value),
  });

  const systemDataStore = useSystemDataStore();

  /** Локальная копия владений */
  const localWeapons = ref<Set<string>>(new Set());

  watch(
    () => props.open,
    (opened) => {
      if (opened) {
        // Устаревшие русские названия отсеиваем, а категории из даров сохраняем
        localWeapons.value = new Set(
          filterKnownProficiencyKeys(
            props.selectedWeapons,
            systemDataStore.weaponBaseTypes,
            systemDataStore.weaponCategories.map((category) => category.key),
          ),
        );
      }
    },
  );

  /** Простое оружие */
  const simpleWeapons = computed(() =>
    systemDataStore.weaponBaseTypes.filter(
      (baseType) => baseType.category === 'simple',
    ),
  );

  /** Воинское оружие */
  const martialWeapons = computed(() =>
    systemDataStore.weaponBaseTypes.filter(
      (baseType) => baseType.category === 'martial',
    ),
  );

  /**
   * Проверяет владение оружием с учётом владения всей его категорией.
   *
   * @param weapon - базовый тип оружия
   */
  function isWeaponSelected(weapon: ProficiencyBaseType): boolean {
    return isProficiencyItemSelected(localWeapons.value, weapon);
  }

  /**
   * Переключает владение конкретным оружием.
   *
   * @param weapon - базовый тип оружия
   */
  function toggleWeapon(weapon: ProficiencyBaseType): void {
    localWeapons.value = toggleProficiencyItem(
      localWeapons.value,
      weapon,
      systemDataStore.weaponBaseTypes.filter(
        (baseType) => baseType.category === weapon.category,
      ),
    );
  }

  /**
   * Переключает «Все простые» / «Все воинские».
   *
   * @param category - категория оружия
   */
  function toggleAllCategory(category: 'simple' | 'martial'): void {
    const weapons =
      category === 'simple' ? simpleWeapons.value : martialWeapons.value;

    localWeapons.value = toggleProficiencyCategory(
      localWeapons.value,
      category,
      weapons,
    );
  }

  /**
   * Проверяет, выбраны ли все оружия категории явно либо её ключом.
   *
   * @param category - категория оружия
   */
  function isAllCategorySelected(category: 'simple' | 'martial'): boolean {
    const weapons =
      category === 'simple' ? simpleWeapons.value : martialWeapons.value;

    return isProficiencyCategorySelected(localWeapons.value, category, weapons);
  }

  /**
   * Применяет выбранные владения
   */
  function applySelection(): void {
    emit('apply', [...localWeapons.value]);

    isOpen.value = false;
  }
</script>

<template>
  <UDraggableModal
    v-model:open="isOpen"
    :draggable="false"
    :resizable="false"
    :blocking="true"
    :min-width="600"
    :min-height="400"
    :title="PROFICIENCY_MODAL_LABELS.weaponsTitle"
    :z-index="Z_INDEX.MODAL_ELEVATED"
  >
    <template #body>
      <div class="flex flex-col gap-3">
        <!-- Две колонки: Простое / Воинское -->
        <div class="grid grid-cols-2 gap-4">
          <!-- Простое оружие -->
          <div class="rounded-lg border border-default/50 bg-elevated/30 p-2">
            <div
              class="mb-2 border-b border-default/50 pb-2 text-center text-xs font-bold tracking-wider text-primary uppercase"
            >
              {{ PROFICIENCY_MODAL_LABELS.weaponsSimple }}
            </div>

            <!-- Заголовок столбцов -->
            <div
              class="mb-1 grid items-center px-1"
              style="grid-template-columns: 1fr 16px; gap: 8px"
            >
              <span />

              <UTooltip :text="PROFICIENCY_MODAL_LABELS.proficient">
                <UIcon
                  name="tabler:circle-dot"
                  class="mx-auto block h-3.5 w-3.5 text-healing"
                />
              </UTooltip>
            </div>

            <!-- {{ PROFICIENCY_MODAL_LABELS.weaponsAllSimple }} -->
            <div
              class="flex items-center gap-2 rounded px-1 py-0.5 transition-colors hover:bg-accented/30"
            >
              <span class="flex-1 text-sm font-semibold text-highlighted">
                {{ PROFICIENCY_MODAL_LABELS.allPrefix
                }}{{ PROFICIENCY_MODAL_LABELS.weaponsSimple }}
              </span>

              <UCheckbox
                :model-value="isAllCategorySelected('simple')"
                @update:model-value="toggleAllCategory('simple')"
              />
            </div>

            <!-- Список -->
            <div
              v-for="weapon in simpleWeapons"
              :key="weapon.key"
              class="flex items-center gap-2 rounded px-1 py-0.5 transition-colors hover:bg-accented/30"
            >
              <span class="flex-1 truncate text-sm text-toned">
                {{ weapon.name }}
              </span>

              <UCheckbox
                :model-value="isWeaponSelected(weapon)"
                @update:model-value="toggleWeapon(weapon)"
              />
            </div>
          </div>

          <!-- Воинское оружие -->
          <div class="rounded-lg border border-default/50 bg-elevated/30 p-2">
            <div
              class="mb-2 border-b border-default/50 pb-2 text-center text-xs font-bold tracking-wider text-danger uppercase"
            >
              {{ PROFICIENCY_MODAL_LABELS.weaponsMartial }}
            </div>

            <!-- Заголовок столбцов -->
            <div
              class="mb-1 grid items-center px-1"
              style="grid-template-columns: 1fr 16px; gap: 8px"
            >
              <span />

              <UTooltip :text="PROFICIENCY_MODAL_LABELS.proficient">
                <UIcon
                  name="tabler:circle-dot"
                  class="mx-auto block h-3.5 w-3.5 text-healing"
                />
              </UTooltip>
            </div>

            <!-- {{ PROFICIENCY_MODAL_LABELS.weaponsAllMartial }} -->
            <div
              class="flex items-center gap-2 rounded px-1 py-0.5 transition-colors hover:bg-accented/30"
            >
              <span class="flex-1 text-sm font-semibold text-highlighted">
                {{ PROFICIENCY_MODAL_LABELS.allPrefix
                }}{{ PROFICIENCY_MODAL_LABELS.weaponsMartial }}
              </span>

              <UCheckbox
                :model-value="isAllCategorySelected('martial')"
                @update:model-value="toggleAllCategory('martial')"
              />
            </div>

            <!-- Список -->
            <div
              v-for="weapon in martialWeapons"
              :key="weapon.key"
              class="flex items-center gap-2 rounded px-1 py-0.5 transition-colors hover:bg-accented/30"
            >
              <span class="flex-1 truncate text-sm text-toned">
                {{ weapon.name }}
              </span>

              <UCheckbox
                :model-value="isWeaponSelected(weapon)"
                @update:model-value="toggleWeapon(weapon)"
              />
            </div>
          </div>
        </div>

        <!-- Кнопки -->
        <div class="flex justify-end gap-2 pt-1">
          <UButton
            variant="ghost"
            color="neutral"
            size="sm"
            @click.left.exact.prevent="isOpen = false"
          >
            {{ MODAL_BUTTON_LABELS.cancel }}
          </UButton>

          <UButton
            color="primary"
            size="sm"
            @click.left.exact.prevent="applySelection"
          >
            {{ MODAL_BUTTON_LABELS.apply }}
          </UButton>
        </div>
      </div>
    </template>
  </UDraggableModal>
</template>
