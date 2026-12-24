/**
 * Текущая цель из стандартного выбора цели VTTG (`useTargetStore`) и её
 * состояния для окон броска и «Оппозиции».
 */
import { computed } from 'vue';
import { collectActorStates } from '../../../rules.js';
import { useTargetStore } from '@/stores/targetStore';
import { resolveTargetActor } from '../features/rolls/targetActor.js';

/**
 * @param {{
 *   actors: import('vue').Ref<Array<Record<string, any>>>,
 *   worldPreset: import('vue').Ref<Record<string, any> | null>,
 *   excludeActorId?: import('vue').Ref<string | null> | null,
 * }} options
 * @returns {{
 *   targetEntityId: import('vue').ComputedRef<string>,
 *   targetActor: import('vue').ComputedRef<Record<string, any> | null>,
 *   targetName: import('vue').ComputedRef<string>,
 *   targetStates: import('vue').ComputedRef<Array<Record<string, any>>>,
 * }}
 */
export function useTargetActorInfo({ actors, worldPreset, excludeActorId = null }) {
  const targetStore = useTargetStore();

  const targetEntityId = computed(() => {
    const id = targetStore.targetActorId;

    return typeof id === 'string' ? id : '';
  });
  const targetStoreName = computed(() => {
    const name = targetStore.targetName;

    return typeof name === 'string' ? name : '';
  });
  const targetActor = computed(() => resolveTargetActor({
    targetActorId: targetEntityId.value,
    actors: actors?.value ?? [],
    excludeActorId: excludeActorId?.value ?? '',
  }));
  const targetName = computed(() => targetActor.value?.name || targetStoreName.value || 'Цель');
  const targetStates = computed(() => (
    targetActor.value
      ? collectActorStates(targetActor.value.system ?? {}, { worldPreset: worldPreset?.value ?? null })
      : []
  ));

  return { targetEntityId, targetActor, targetName, targetStates };
}
