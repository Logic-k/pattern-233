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

export interface CurriculumPlan {
  generatedAt: string
  content: string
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
}

export const CURRENT_SCHEMA_VERSION = 2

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
}
