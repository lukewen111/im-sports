<script lang="ts" setup>
import type { CsatInvite, CsatTargetType } from './csat-data';

import { computed, ref, watch } from 'vue';

import { CSAT_SYSTEM_COPY, csatReceptionMembers } from './csat-data';
import { useCsatStore } from './csat-store';

import CsatCard from './CsatCard.vue';

interface Props {
  invite: CsatInvite;
  mode?: 'agent' | 'client';
  timeText?: string;
}

const props = defineProps<Props>();
const emit = defineEmits<{ submitted: [invite: CsatInvite] }>();
const store = useCsatStore();
const rating = ref(0);
const feedback = ref('');
const targetType = ref<CsatTargetType>();
const targetMemberIds = ref<string[]>([]);
const submitting = ref(false);
const error = ref('');

const members = computed(() => csatReceptionMembers(props.invite));
const systemCopy = computed(() => CSAT_SYSTEM_COPY[props.invite.language]);
const readonly = computed(() => Boolean(props.invite.rating));
const invalidated = computed(() => !readonly.value
  && (Boolean(props.invite.invalidatedByInviteId) || Boolean(store.evaluatedForSession(props.invite.sessionId))));

function reset() {
  rating.value = props.invite.rating ?? 0;
  feedback.value = props.invite.feedback ?? '';
  targetType.value = props.invite.targetType;
  targetMemberIds.value = props.invite.targetMemberIds ?? [];
  error.value = '';
}

watch(() => props.invite.id, reset, { immediate: true });
watch(() => props.invite.rating, reset);

async function submit() {
  if (submitting.value || readonly.value || invalidated.value) return;
  submitting.value = true;
  error.value = '';
  try {
    const names = targetMemberIds.value
      .map((id) => members.value.find((member) => member.id === id)?.name)
      .filter((name): name is string => Boolean(name));
    const invite = await store.submitInvite(props.invite.id, {
      feedback: feedback.value,
      rating: rating.value,
      targetMemberIds: targetMemberIds.value,
      targetMemberNames: names,
      targetType: targetType.value,
    });
    emit('submitted', invite);
  } catch (submitError) {
    error.value = (submitError as { code?: string }).code === 'ALREADY_RATED'
      ? systemCopy.value.alreadyRated
      : '评价提交失败，请重试。';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <article v-if="invalidated" class="csat-invalidated">
    <header>{{ props.invite.copy.title }}</header>
    <p>{{ systemCopy.alreadyRated }}</p>
  </article>
  <CsatCard
    v-else
    :error="error"
    :feedback="feedback"
    :hint="props.invite.copy.hint"
    :mode="props.mode"
    :rating="rating"
    :readonly="readonly"
    :reception-members="members"
    :submitting="submitting"
    :submit-label="props.invite.copy.submit"
    :system-copy="systemCopy"
    :target-member-ids="targetMemberIds"
    :target-member-names="props.invite.targetMemberNames"
    :target-type="targetType"
    :time-text="props.timeText"
    :title="readonly ? '客户满意度' : props.invite.copy.title"
    @update:feedback="feedback = $event"
    @update:rating="rating = $event"
    @update:target-member-ids="targetMemberIds = $event"
    @update:target-type="targetType = $event"
    @submit="submit"
  />
</template>

<style scoped>
.csat-invalidated {
  box-sizing: border-box;
  width: 100%;
  padding: 14px;
  color: #86909c;
  background: #f7f8fa;
  border: 1px dashed #d9dde3;
  border-radius: 12px;
}

.csat-invalidated header {
  color: #4e5969;
  font-size: 13px;
  font-weight: 600;
  line-height: 20px;
}

.csat-invalidated p {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 18px;
}
</style>
