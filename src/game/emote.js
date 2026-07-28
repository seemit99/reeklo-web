import { TEXT_RESOLUTION } from './display'

// 이모트 종류 (key → 이모지). 라벨은 UI에서 사용
export const EMOTES = [
  { key: 'wave', emoji: '👋', label: '인사' },
  { key: 'laugh', emoji: '😆', label: '웃음' },
  { key: 'heart', emoji: '❤️', label: '하트' },
  { key: 'cry', emoji: '😭', label: '울음' },
  { key: 'angry', emoji: '😠', label: '화남' },
  { key: 'gg', emoji: '🎮', label: 'GG' },
  { key: 'thumbsup', emoji: '👍', label: '굿' },
  { key: 'question', emoji: '❓', label: '물음' },
]

const EMOJI_OF = Object.fromEntries(EMOTES.map((e) => [e.key, e.emoji]))

/** 캐릭터 위로 이모티콘이 떠오르며 사라지는 연출 */
export function showEmoteAbove(scene, sprite, emoteKey) {
  const emoji = EMOJI_OF[emoteKey] || emoteKey
  const txt = scene.add.text(sprite.x, sprite.y - 70, emoji, {
    fontSize: '32px',
    // 일부 컬러 이모지의 실제 글리프가 폰트 메트릭보다 커서 잘리는 현상을 방지한다.
    padding: { x: 12, y: 12 },
    resolution: TEXT_RESOLUTION,
  }).setOrigin(0.5).setDepth(30)

  scene.tweens.add({
    targets: txt,
    y: sprite.y - 110,
    alpha: { from: 1, to: 0 },
    scale: { from: 0.6, to: 1.2 },
    duration: 1600,
    ease: 'Cubic.easeOut',
    onComplete: () => txt.destroy(),
  })
}
