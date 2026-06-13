// 개인 광장 꾸미기 가구 카탈로그 — 별도 아트 에셋 없이 이모지로 렌더
export const DECOR_ITEMS = [
  { key: 'sofa', emoji: '🛋️', label: '소파' },
  { key: 'chair', emoji: '🪑', label: '의자' },
  { key: 'bed', emoji: '🛏️', label: '침대' },
  { key: 'table', emoji: '🪵', label: '테이블' },
  { key: 'tv', emoji: '📺', label: 'TV' },
  { key: 'game', emoji: '🎮', label: '게임기' },
  { key: 'speaker', emoji: '🔊', label: '스피커' },
  { key: 'books', emoji: '📚', label: '책장' },
  { key: 'picture', emoji: '🖼️', label: '그림' },
  { key: 'plant', emoji: '🪴', label: '화분' },
  { key: 'tree', emoji: '🌳', label: '나무' },
  { key: 'flower', emoji: '🌸', label: '꽃' },
  { key: 'lantern', emoji: '🏮', label: '등불' },
  { key: 'candle', emoji: '🕯️', label: '촛불' },
  { key: 'fountain', emoji: '⛲', label: '분수' },
  { key: 'rug', emoji: '🟥', label: '러그' },
  { key: 'door', emoji: '🚪', label: '문' },
  { key: 'star', emoji: '⭐', label: '별' },
  { key: 'balloon', emoji: '🎈', label: '풍선' },
  { key: 'cake', emoji: '🎂', label: '케이크' },
]

export const DECOR_EMOJI = Object.fromEntries(DECOR_ITEMS.map((d) => [d.key, d.emoji]))
