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

export interface DailyLog {
  date: string
  speakingMinutes: number
  listeningMinutes: number
  vocabReviewed: number
  vocabNew: number
  pronunciationScore: number
  confidenceRating: number
  notes: string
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

export interface StepLog {
  stepId: string
  seconds: number
  score?: number
  /** Extra counters used when building DailyLog (e.g. words reviewed). */
  meta?: {
    reviewed?: number
    learned?: number
  }
}

export type SessionStatus = "ready" | "in-progress" | "done"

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
  dailyPlanDoc: GeneratedDoc | null
  progressReport: GeneratedDoc | null
  /** Date-keyed session history (local YYYY-MM-DD). */
  sessions: Record<string, DailySession>
  automationLog: AutomationLogEntry[]
  audio: AudioSettings
}

/** Phase 2 adds audio settings (TTS/STT) on top of sessions (v3). */
export const CURRENT_SCHEMA_VERSION = 4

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
  dailyPlanDoc: null,
  progressReport: null,
  sessions: {},
  automationLog: [],
  audio: { ...DEFAULT_AUDIO_SETTINGS },
}

/** Default daily new-word quota used by session engine and vocab top-up. */
export function dailyNewVocabQuota(dailyMinutes: number): number {
  return Math.max(5, Math.min(15, Math.round(dailyMinutes / 6)))
}
