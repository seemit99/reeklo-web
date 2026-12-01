<template>
  <fieldset class="avatar-choice" :class="{ 'text-only': textOnly }" :disabled="disabled">
    <legend>{{ textOnly ? '성별' : '기본 캐릭터' }}</legend>
    <label v-for="choice in choices" :key="choice.value" :class="{ selected: modelValue === choice.value }">
      <input type="radio" :name="name" :value="choice.value" :checked="modelValue === choice.value" @change="$emit('update:modelValue', choice.value)" />
      <span v-if="!textOnly" class="avatar-preview" aria-hidden="true"><img :src="`/character/previews/${choice.value === 'male' ? 'male-v3' : 'female'}.png`" alt="" /></span>
      <span>{{ choice.label }}</span>
    </label>
  </fieldset>
</template>
<script setup>
defineProps({ modelValue: { type: String, default: 'female' }, disabled: Boolean, textOnly: Boolean, name: { type: String, default: 'avatarGender' } })
defineEmits(['update:modelValue'])
const choices = [{ value: 'female', label: '여성' }, { value: 'male', label: '남성' }]
</script>
<style scoped>
.avatar-choice{display:flex;gap:12px;border:0;padding:0;margin:12px 0 16px;min-width:0}.avatar-choice legend{font-size:13px;color:#cbd5e1;margin-bottom:8px}.avatar-choice label{position:relative;flex:1;display:flex;align-items:center;justify-content:center;gap:6px;min-width:0;padding:8px;border:1px solid #334155;border-radius:10px;background:#101d2b;color:#e2e8f0;cursor:pointer}.avatar-choice label.selected{border-color:#38bdf8;background:#12334b}.avatar-choice input{accent-color:#38bdf8;width:16px;height:16px;flex-shrink:0}.avatar-preview{position:relative;display:block;width:63px;height:84px}.avatar-preview img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.avatar-choice label:focus-within{outline:2px solid #7dd3fc;outline-offset:3px}.avatar-choice:disabled{opacity:.6}
.avatar-choice.text-only label{min-height:44px}
</style>
