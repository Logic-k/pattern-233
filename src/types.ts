export type ProficiencyLevel =
  | "beginner"
  | "elementary"
  | "intermediate"
  | "upper-intermediate"
  | "advanced"

export const LEVEL_LABELS: Record<ProficiencyLevel, string> = {
  beginner: "입문 (알파벳/기초 인사만 가능)",
  elementary: "초급 (간단한 문장 이해)",
  intermediate: "중급 (일상 대화 일부 가능)",
  "upper-intermediate": "중상급 (대부분의 대화 가능)",
  advanced: "고급 (원어민과 자유로운 대화)",
}

export interface LearnerProfile {
  targetLanguage: string
  nativeLanguage: string
  currentLevel: ProficiencyLevel
  dailyMinutes: number
  durationMonths: number
  goal: string
  environment: string
  interests: string
  createdAt: string
}

export const DURATION_OPTIONS = [1, 2, 3, 6, 12] as const
export const DEFAULT_DURATION_MONTHS = 3

/** Machine-readable week plan produced alongside the human-readable curriculum markdown. */
export interface CurriculumWeek {
  week: number
  theme: string
  grammarFocus: string[]
  vocabDomains: string[]
  speakingGoal: string
}

export interface StructuredCurriculum {
  weeks: CurriculumWeek[]
}

export interface CurriculumPlan {
  generatedAt: string
  content: string
  structured?: StructuredCurriculum
}

export interface VocabWord {
  id: string
  word: string
  meaning: string
  example: string
  rank: number
  box: number
  nextReview: string
  correctStreak: number
  lapses: number
}

/**
 * Per-pattern Leitner state for the 233-pattern curriculum, keyed by pattern
 * number (1..233). Mirrors VocabWord's SRS model: box 0 = never introduced,
 * box 1..2 = learning, box 3+ = mastered.
 */
export interface PatternStudyState {
  box: number
  nextReview: string
  correctStreak: number
  lapses: number
  introducedAt: string
  lastReviewed?: string
}

export interface DailyLog {
  date: string
  speakingMinutes: number
  listeningMinutes: number
  vocabReviewed: number
  vocabNew: number
  pronunciationScore: number
  confidenceRating: number
  notes: string
  /** Patterns introduced in the session (new-patterns step). Absent in pre-v6 logs. */
  patternsIntroduced?: number
  /** Patterns reviewed in the session (pattern-review step). Absent in pre-v6 logs. */
  patternsReviewed?: number
}

export interface ChatMessage {
  role: "user" | "assistant"
  content: string
  createdAt: string
}

export interface GeneratedDoc {
  generatedAt: string
  content: string
}

/** Structured immersion routine (card UI) — replaces wall-of-text markdown. */
export interface ImmersionSlot {
  id: string
  day: string
  timeSlot: string
  mediaType: string
  category: string
  minutes: number
  mission: string
  howTo: string
}

export interface ImmersionPlan {
  generatedAt: string
  summary: string
  dailyHabits: string[]
  tips: string[]
  slots: ImmersionSlot[]
  /** Mission checkbox state keyed by slot id. */
  completed: Record<string, boolean>
}
export interface ContentItem {
  id: string
  type: "youtube" | "podcast" | "article"
  title: string
  url: string
  thumbnail?: string
  description?: string
  source: string
  level: "beginner" | "intermediate" | "advanced"
  mission: string
  status: "new" | "done" | "skipped"
}

export type QuizType = "multiple-choice" | "fill-blank"

export interface QuizQuestion {
  id: string
  type: QuizType
  prompt: string
  options?: string[]
  answer: string
  explanation?: string
}

export interface GrammarPattern {
  id: string
  title: string
  explanation: string
  examples: string[]
  exercises: QuizQuestion[]
}

export interface GrammarSet {
  generatedAt: string
  patterns: GrammarPattern[]
}

export type SessionStep =
  | {
      id: string
      kind: "shadowing"
      sentences: { text: string; translation: string }[]
    }
  | { id: string; kind: "srs-review" }
  | { id: string; kind: "new-vocab"; count: number }
  | { id: string; kind: "grammar-quiz"; pattern: GrammarPattern }
  | {
      id: string
      kind: "listening"
      source: "tts-dictation" | "content"
      text?: string
      contentId?: string
    }
  | {
      id: string
      kind: "speaking-mission"
      mission: string
      targetWords: string[]
    }
  | { id: string; kind: "new-patterns"; patternIds: number[] }
  | { id: string; kind: "pattern-review"; patternIds: number[] }
  /** Mini-dialogue that combines 3 learned patterns into one conversation. */
  | { id: string; kind: "pattern-combine"; patternIds: number[] }

export interface StepLog {
  stepId: string
  seconds: number
  score?: number
  /** Extra counters used when building DailyLog (e.g. words reviewed). */
  meta?: {
    reviewed?: number
    learned?: number
    /** Patterns introduced in a new-patterns step. */
    patternsIntroduced?: number
    /** Patterns reviewed in a pattern-review step. */
    patternsReviewed?: number
    /** Game exercises answered in this step (judged only, intros excluded). */
    exercises?: number
    /** Exercises answered correctly on the first try. */
    firstTry?: number
    /** Actual XP earned in the step (intro XP + combo bonuses included). */
    xp?: number
  }
}

export type SessionStatus = "ready" | "in-progress" | "done"

export type SessionPace = "micro" | "short" | "standard" | "long"

export interface DailySession {
  date: string
  curriculumWeek: number
  steps: SessionStep[]
  status: SessionStatus
  startedAt?: string
  completedAt?: string
  stepLogs: StepLog[]
  currentStepIndex: number
  /** True when LLM content was skipped (API key missing / network failure). */
  degraded?: boolean
  /** Profile dailyMinutes at generation time — drives step limits in the player. */
  estimatedMinutes?: number
  pace?: SessionPace
}

export interface AutomationLogEntry {
  jobId: string
  ranAt: string
  dateKey: string
  ok: boolean
  message?: string
}

export type LlmProvider = "anthropic" | "openai" | "gemini"

export const PROVIDER_LABELS: Record<LlmProvider, string> = {
  anthropic: "Anthropic (Claude)",
  openai: "OpenAI (ChatGPT)",
  gemini: "Google (Gemini)",
}

export const DEFAULT_MODELS: Record<LlmProvider, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-4o-mini",
  gemini: "gemini-2.5-flash",
}

export interface ProviderSettings {
  apiKey: string
  model: string
}

export type TtsProviderSetting = "system" | "openai"

export interface AudioSettings {
  /** system = OS speechSynthesis (free); openai = cached provider TTS. */
  ttsProvider: TtsProviderSetting
  /** When true and an OpenAI key exists, shadowing uses STT scoring. */
  sttEnabled: boolean
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  ttsProvider: "system",
  sttEnabled: true,
}

export interface AppData {
  schemaVersion: number
  provider: LlmProvider
  providers: Record<LlmProvider, ProviderSettings>
  profile: LearnerProfile | null
  curriculum: CurriculumPlan | null
  vocab: VocabWord[]
  dailyLogs: DailyLog[]
  speakingChat: ChatMessage[]
  grammarSet: GrammarSet | null
  immersionDoc: GeneratedDoc | null
  /** Structured immersion cards (preferred over immersionDoc markdown). */
  immersionPlan: ImmersionPlan | null
  dailyPlanDoc: GeneratedDoc | null
  progressReport: GeneratedDoc | null
  /** Date-keyed session history (local YYYY-MM-DD). */
  sessions: Record<string, DailySession>
  automationLog: AutomationLogEntry[]
  contentQueue: ContentItem[]
  youtubeApiKey?: string

  /** Per-pattern SRS state keyed by pattern number (1..233). v6+. */
  patternStates: Record<number, PatternStudyState>

  audio: AudioSettings
}

/** Phase 2.1 adds structured immersionPlan on top of audio (v4). */
export const CURRENT_SCHEMA_VERSION = 6

export const DEFAULT_APP_DATA: AppData = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  provider: "anthropic",
  providers: {
    anthropic: { apiKey: "", model: DEFAULT_MODELS.anthropic },
    openai: { apiKey: "", model: DEFAULT_MODELS.openai },
    gemini: { apiKey: "", model: DEFAULT_MODELS.gemini },
  },
  profile: null,
  curriculum: null,
  vocab: [],
  dailyLogs: [],
  speakingChat: [],
  grammarSet: null,
  immersionDoc: null,
  immersionPlan: null,
  dailyPlanDoc: null,
  progressReport: null,
  sessions: {},
  automationLog: [],
  contentQueue: [],
  patternStates: {},
  audio: { ...DEFAULT_AUDIO_SETTINGS },
}

/**
 * Daily new-word quota. Scales down hard for micro sessions so 5–10 minute
 * learners are not handed a 15-card pile.
 */
export function dailyNewVocabQuota(dailyMinutes: number): number {
  if (dailyMinutes <= 5) return 2
  if (dailyMinutes <= 10) return 3
  if (dailyMinutes <= 20) return 4
  if (dailyMinutes <= 30) return 5
  return Math.max(5, Math.min(12, Math.round(dailyMinutes / 6)))
}
