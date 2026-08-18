export type ExerciseKind = "intro" | "production" | "judged"

/** Exercise types that are content intros, not judged questions. */
export const INTRO_KINDS = new Set(["pattern-intro", "pattern-dialogue-recap"])

/**
 * Production kinds (pattern-speak, pattern-create): free-form output that the
 * learner self-grades. They award XP (full on genuine attempt, half on weak
 * attempt) but are excluded from the judged/accuracy/combo stats — their
 * correctness is self-reported, so counting them would corrupt the metrics.
 */
export const PRODUCTION_KINDS = new Set(["pattern-speak", "pattern-create"])

export const INTRO_XP = 5

export function kindFor(type: string): ExerciseKind {
  if (INTRO_KINDS.has(type)) return "intro"
  if (PRODUCTION_KINDS.has(type)) return "production"
  return "judged"
}
