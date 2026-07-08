declare module "*.css"

interface LlmCompleteArgs {
  provider: "anthropic" | "openai" | "gemini"
  apiKey: string
  model?: string | undefined
  system?: string | undefined
  messages: { role: "user" | "assistant"; content: string }[]
  maxTokens?: number | undefined
}

interface Window {
  api?: {
    store: {
      getAll: () => Promise<Record<string, unknown>>
      set: (key: string, value: unknown) => Promise<boolean>
      backup: () => Promise<boolean>
    }
    llm: {
      complete: (args: LlmCompleteArgs) => Promise<string>
    }
  }
}
