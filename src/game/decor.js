import { t } from '@/i18n'
// 개인 광장 꾸미기 가구 카탈로그 — 별도 아트 에셋 없이 이모지로 렌더
export const DECOR_ITEMS = [
  { key: 'sofa', emoji: '🛋️', get label() { return t('customize.decor.sofa') } },
  { key: 'chair', emoji: '🪑', get label() { return t('customize.decor.chair') } },
  { key: 'bed', emoji: '🛏️', get label() { return t('customize.decor.bed') } },
  { key: 'table', emoji: '🪵', get label() { return t('customize.decor.table') } },
  { key: 'tv', emoji: '📺', get label() { return t('customize.decor.tv') } },
  { key: 'game', emoji: '🎮', get label() { return t('customize.decor.game') } },
  { key: 'speaker', emoji: '🔊', get label() { return t('customize.decor.speaker') } },
  { key: 'books', emoji: '📚', get label() { return t('customize.decor.books') } },
  { key: 'picture', emoji: '🖼️', get label() { return t('customize.decor.picture') } },
  { key: 'plant', emoji: '🪴', get label() { return t('customize.decor.plant') } },
  { key: 'tree', emoji: '🌳', get label() { return t('customize.decor.tree') } },
  { key: 'flower', emoji: '🌸', get label() { return t('customize.decor.flower') } },
  { key: 'lantern', emoji: '🏮', get label() { return t('customize.decor.lantern') } },
  { key: 'candle', emoji: '🕯️', get label() { return t('customize.decor.candle') } },
  { key: 'fountain', emoji: '⛲', get label() { return t('customize.decor.fountain') } },
  { key: 'rug', emoji: '🟥', get label() { return t('customize.decor.rug') } },
  { key: 'door', emoji: '🚪', get label() { return t('customize.decor.door') } },
  { key: 'star', emoji: '⭐', get label() { return t('customize.decor.star') } },
  { key: 'balloon', emoji: '🎈', get label() { return t('customize.decor.balloon') } },
  { key: 'cake', emoji: '🎂', get label() { return t('customize.decor.cake') } },
]

export const DECOR_EMOJI = Object.fromEntries(DECOR_ITEMS.map((d) => [d.key, d.emoji]))
