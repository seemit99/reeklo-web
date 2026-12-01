import { t } from '@/i18n'
import { TEXT_RESOLUTION } from './display'

// 이모트 종류 (key → 이모지). 라벨은 UI에서 사용
export const EMOTES = [
  { key: 'wave', emoji: '👋', get label() { return t('customize.emotes.wave') } },
  { key: 'laugh', emoji: '😆', get label() { return t('customize.emotes.laugh') } },
  { key: 'heart', emoji: '❤️', get label() { return t('customize.emotes.heart') } },
  { key: 'cry', emoji: '😭', get label() { return t('customize.emotes.cry') } },
  { key: 'angry', emoji: '😠', get label() { return t('customize.emotes.angry') } },
  { key: 'gg', emoji: '🎮', get label() { return t('customize.emotes.gg') } },
  { key: 'thumbsup', emoji: '👍', get label() { return t('customize.emotes.thumbsup') } },
  { key: 'question', emoji: '❓', get label() { return t('customize.emotes.question') } },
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
