import {
  type AppData,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_APP_DATA,
  DEFAULT_DURATION_MONTHS,
} from "../types"

const LOCAL_KEY = "self-language-tutor:data"
const LOCAL_BACKUP_KEY = "self-language-tutor:data.pre-migration-backup"

type RawStore = Partial<AppData> & Record<string, unknown>

/** A store predating schema versioning is treated as version 0. */
function storedVersion(raw: RawStore): number {
  return typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0
}

/** True when the persisted data is older than the current schema. */
export function needsMigration(raw: RawStore): boolean {
  return storedVersion(raw) < CURRENT_SCHEMA_VERSION
}

/**
 * Bring persisted data up to the current schema without losing fields. New
 * versions add a `case` that transforms the previous shape; today the only step
 * is stamping the version onto pre-versioning stores (all fields preserved).
 */
export function migrate(raw: RawStore): AppData {
  const merged = { ...DEFAULT_APP_DATA, ...(raw as Partial<AppData>) }
  let version = storedVersion(raw)
  while (version < CURRENT_SCHEMA_VERSION) {
    switch (version) {
      case 1:
        // v1 -> v2: learning duration became configurable; existing plans were
        // always 3 months, so backfill that onto any existing profile.
        if (merged.profile && merged.profile.durationMonths == null) {
          merged.profile = { ...merged.profile, durationMonths: DEFAULT_DURATION_MONTHS }
        }
        break
      case 2:
        // v2 -> v3: daily session engine + automation log.
        // DEFAULT_APP_DATA merge already supplies sessions/automationLog;
        // keep any partial values and ensure shapes are objects/arrays.
        if (!merged.sessions || typeof merged.sessions !== "object") {
          merged.sessions = {}
        }
        if (!Array.isArray(merged.automationLog)) {
          merged.automationLog = []
        }
        break
      case 3:
        // v3 -> v4: audio settings (TTS provider + STT toggle).
        if (!merged.audio || typeof merged.audio !== "object") {
          merged.audio = { ...DEFAULT_APP_DATA.audio }
        } else {
          merged.audio = {
            ttsProvider: merged.audio.ttsProvider === "openai" ? "openai" : "system",
            sttEnabled: merged.audio.sttEnabled !== false,
          }
        }
        break
      case 4:
        // v4 -> v5: structured immersion plan cards.
        if (merged.immersionPlan == null) {
          merged.immersionPlan = null
        }
        break
      case 5:
        // v5 -> v6: per-pattern SRS state (233-pattern curriculum).
        if (!merged.patternStates || typeof merged.patternStates !== "object") {
          merged.patternStates = {}
        }
        break
      default:
        break
    }
    version += 1
  }
  merged.schemaVersion = CURRENT_SCHEMA_VERSION
  return merged
}

function readLocalRaw(): RawStore {
  const raw = window.localStorage.getItem(LOCAL_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as RawStore
  } catch {
    return {}
  }
}

function writeLocalFallback(data: AppData) {
  window.localStorage.setItem(LOCAL_KEY, JSON.stringify(data))
}

export async function loadAppData(): Promise<AppData> {
  if (window.api) {
    const stored = (await window.api.store.getAll()) as RawStore
    if (needsMigration(stored)) {
      await window.api.store.backup()
      const migrated = migrate(stored)
      await window.api.store.set("schemaVersion", migrated.schemaVersion)
      return migrated
    }
    return migrate(stored)
  }
  const raw = readLocalRaw()
  if (needsMigration(raw) && Object.keys(raw).length > 0) {
    window.localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(raw))
  }
  const migrated = migrate(raw)
  writeLocalFallback(migrated)
  return migrated
}

export async function saveField<K extends keyof AppData>(key: K, value: AppData[K]): Promise<void> {
  if (window.api) {
    await window.api.store.set(key, value)
    return
  }
  const current = migrate(readLocalRaw())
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
