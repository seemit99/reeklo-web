<template>
  <svg viewBox="0 0 24 30" fill="none" shape-rendering="crispEdges" aria-hidden="true" focusable="false">
    <ellipse cx="12" cy="28" rx="9" ry="2" fill="#081917" opacity=".24" />
    <path d="M6 2h12v2h3v12h-3v3H6v-3H3V4h3V2Z" :fill="palette.hair" />
    <path d="M7 8h10v2h2v7h-3v2H8v-2H5v-7h2V8Z" fill="#f8d4b7" />
    <path d="M5 6h14v4h-3V8h-4v3H8V9H5V6Z" :fill="palette.hair" />
    <path d="M7 19h10v2h3v6H4v-6h3v-2Z" :fill="palette.top" />
    <path d="M4 22h3v5H4zm13 0h3v5h-3z" fill="#f8d4b7" />
    <path d="M8 27h3v3H7v-2h1zm5 0h3v1h1v2h-4z" fill="#263b40" />
    <path d="M8 12h2v3H8zm6 0h2v3h-2z" fill="#283a3e" />
    <path d="M11 16h2v1h-2z" fill="#c47770" />
    <path d="M11 20h2v5h-2z" :fill="palette.accent" />
    <path v-if="variant === 'lilac'" d="M6 12h6v4H6zm6 0h6v4h-6z" stroke="#586084" stroke-width="1" />
    <path v-if="variant === 'apricot'" d="M4 4h16v3H4zm3-3h10v3H7z" fill="#f4c878" />
    <path v-if="variant === 'mint'" d="M16 3h5v3h-5z" fill="#a5e8cf" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({ variant: { type: String, default: 'mint' } })
const palettes = {
  mint: { hair:'#3c5354', top:'#7ac8b2', accent:'#d3f0d6' },
  apricot: { hair:'#745349', top:'#eaa576', accent:'#ffe5bb' },
  lilac: { hair:'#535277', top:'#b1a5db', accent:'#e8def8' },
}
const palette = computed(() => palettes[props.variant] || palettes.mint)
</script>

<style scoped>
svg { display:block; width:100%; height:100%; image-rendering:pixelated; }
</style>
