import type { VocabWord } from "../types"

const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 16, 35]

function addDays(base: Date, days: number): string {
  const date = new Date(base)
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

export function scheduleAfterReview(word: VocabWord, remembered: boolean): VocabWord {
  const now = new Date()
  if (remembered) {
    const nextBox = Math.min(word.box + 1, BOX_INTERVALS_DAYS.length - 1)
    return {
      ...word,
      box: nextBox,
      correctStreak: word.correctStreak + 1,
      nextReview: addDays(now, BOX_INTERVALS_DAYS[nextBox] ?? 35),
    }
  }
  return {
    ...word,
    box: 1,
    correctStreak: 0,
    lapses: word.lapses + 1,
    nextReview: addDays(now, BOX_INTERVALS_DAYS[1] ?? 1),
  }
}

export function dueWords(words: VocabWord[], limit = 20): VocabWord[] {
  const now = Date.now()
  return words
    .filter((w) => new Date(w.nextReview).getTime() <= now)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
}

export function newWordsQueue(words: VocabWord[], limit = 10): VocabWord[] {
  return words
    .filter((w) => w.box === 0)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
}
