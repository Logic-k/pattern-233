import { type AppData, DEFAULT_APP_DATA } from "../types"

const LOCAL_KEY = "self-language-tutor:data"

function readLocalFallback(): AppData {
  const raw = window.localStorage.getItem(LOCAL_KEY)
  if (!raw) return { ...DEFAULT_APP_DATA }
  try {
    return { ...DEFAULT_APP_DATA, ...(JSON.parse(raw) as Partial<AppData>) }
  } catch {
    return { ...DEFAULT_APP_DATA }
  }
}

function writeLocalFallback(data: AppData) {
  window.localStorage.setItem(LOCAL_KEY, JSON.stringify(data))
}

export async function loadAppData(): Promise<AppData> {
  if (window.api) {
    const stored = await window.api.store.getAll()
    return { ...DEFAULT_APP_DATA, ...(stored as Partial<AppData>) }
  }
  return readLocalFallback()
}

export async function saveField<K extends keyof AppData>(key: K, value: AppData[K]): Promise<void> {
  if (window.api) {
    await window.api.store.set(key, value)
    return
  }
  const current = readLocalFallback()
  current[key] = value
  writeLocalFallback(current)
}

export function exportSnapshot(data: AppData): string {
  const sanitizedProviders = Object.fromEntries(
    Object.entries(data.providers).map(([name, settings]) => [name, { ...settings, apiKey: "" }]),
  ) as AppData["providers"]
  return JSON.stringify({ ...data, providers: sanitizedProviders }, null, 2)
}

export function parseSnapshot(json: string): Partial<AppData> {
  return JSON.parse(json) as Partial<AppData>
}
