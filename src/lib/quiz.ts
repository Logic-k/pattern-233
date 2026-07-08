import type { QuizQuestion, VocabWord } from "../types"

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const a = copy[i]
    const b = copy[j]
    if (a === undefined || b === undefined) continue
    copy[i] = b
    copy[j] = a
  }
  return copy
}

/** Builds a vocab quiz entirely from already-generated words — no AI call, no tokens spent. */
export function buildVocabQuiz(words: VocabWord[], count = 10): QuizQuestion[] {
  if (words.length === 0) return []
  const chosen = shuffle(words).slice(0, Math.min(count, words.length))

  return chosen.map((word, index) => {
    const canBlank = word.example.includes(word.word)
    if (index % 2 === 1 && canBlank) {
      return {
        id: `blank-${word.id}`,
        type: "fill-blank",
        prompt: word.example.replace(word.word, "____"),
        answer: word.word,
        explanation: word.meaning,
      }
    }
    const distractors = shuffle(words.filter((w) => w.id !== word.id).map((w) => w.meaning)).slice(
      0,
      3,
    )
    const options = shuffle([word.meaning, ...distractors])
    return {
      id: `mc-${word.id}`,
      type: "multiple-choice",
      prompt: `"${word.word}"의 뜻은?`,
      options,
      answer: word.meaning,
      explanation: word.example,
    }
  })
}
