import type { LlmProvider } from "../types"

export interface CompleteOptions {
  provider: LlmProvider
  apiKey: string
  model: string
  system?: string
  messages: { role: "user" | "assistant"; content: string }[]
  maxTokens?: number
}

async function completeAnthropicBrowser(options: CompleteOptions): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: options.model,
      max_tokens: options.maxTokens ?? 4096,
      system: options.system,
      messages: options.messages,
    }),
  })
  const data = (await res.json()) as {
    content?: { text?: string }[]
    error?: { message?: string }
  }
  if (!res.ok) {
    throw new Error(data.error?.message ?? `Claude API error (${res.status})`)
  }
  return (data.content ?? []).map((block) => block.text ?? "").join("")
}

async function completeOpenAIBrowser(options: CompleteOptions): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model,
      max_tokens: options.maxTokens ?? 4096,
      messages: [
        ...(options.system ? [{ role: "system", content: options.system }] : []),
        ...options.messages,
      ],
    }),
  })
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[]
    error?: { message?: string }
  }
  if (!res.ok) {
    throw new Error(data.error?.message ?? `OpenAI API error (${res.status})`)
  }
  return data.choices?.[0]?.message?.content ?? ""
}

async function completeGeminiBrowser(options: CompleteOptions): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${options.model}:generateContent?key=${options.apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: options.system ? { parts: [{ text: options.system }] } : undefined,
        contents: options.messages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: { maxOutputTokens: options.maxTokens ?? 4096 },
      }),
    },
  )
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[]
    error?: { message?: string }
  }
  if (!res.ok) {
    throw new Error(data.error?.message ?? `Gemini API error (${res.status})`)
  }
  return (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("")
}

async function completeViaBrowserFallback(options: CompleteOptions): Promise<string> {
  if (options.provider === "openai") return completeOpenAIBrowser(options)
  if (options.provider === "gemini") return completeGeminiBrowser(options)
  return completeAnthropicBrowser(options)
}

export async function completeWithLLM(options: CompleteOptions): Promise<string> {
  if (!options.apiKey) {
    throw new Error("API 키가 설정되지 않았습니다. 설정 화면에서 입력해주세요.")
  }
  if (window.api) {
    return window.api.llm.complete({
      provider: options.provider,
      apiKey: options.apiKey,
      model: options.model,
      system: options.system,
      messages: options.messages,
      maxTokens: options.maxTokens,
    })
  }
  return completeViaBrowserFallback(options)
}
