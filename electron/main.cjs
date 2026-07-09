const { app, BrowserWindow, ipcMain, safeStorage } = require("electron")
const path = require("node:path")
const fs = require("node:fs")
const https = require("node:https")
const crypto = require("node:crypto")

const devServerUrl = process.env.VITE_DEV_SERVER_URL
const ENC_PREFIX = "enc:"

function storePath() {
  return path.join(app.getPath("userData"), "store.json")
}

function encryptApiKey(plain) {
  if (!plain || !safeStorage.isEncryptionAvailable()) return plain
  return ENC_PREFIX + safeStorage.encryptString(plain).toString("base64")
}

function decryptApiKey(value) {
  if (!value?.startsWith(ENC_PREFIX)) return value ?? ""
  if (!safeStorage.isEncryptionAvailable()) return ""
  try {
    return safeStorage.decryptString(Buffer.from(value.slice(ENC_PREFIX.length), "base64"))
  } catch {
    return ""
  }
}

function encryptProviders(providers) {
  if (!providers) return providers
  const out = {}
  for (const [name, settings] of Object.entries(providers)) {
    out[name] = { ...settings, apiKey: encryptApiKey(settings.apiKey) }
  }
  return out
}

function decryptProviders(providers) {
  if (!providers) return providers
  const out = {}
  for (const [name, settings] of Object.entries(providers)) {
    out[name] = { ...settings, apiKey: decryptApiKey(settings.apiKey) }
  }
  return out
}

function readStore() {
  let data
  try {
    data = JSON.parse(fs.readFileSync(storePath(), "utf-8"))
  } catch {
    data = {}
  }
  if (data.providers) data.providers = decryptProviders(data.providers)
  return data
}

function writeStore(data) {
  const onDisk = data.providers ? { ...data, providers: encryptProviders(data.providers) } : data
  fs.mkdirSync(path.dirname(storePath()), { recursive: true })
  fs.writeFileSync(storePath(), JSON.stringify(onDisk, null, 2), "utf-8")
}

// Copy the current store.json aside before a schema migration rewrites it, so a
// bad migration can't destroy the user's learning history. No-op if absent.
function backupStore() {
  const source = storePath()
  if (!fs.existsSync(source)) return false
  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  const dest = path.join(path.dirname(source), `store.backup-${stamp}.json`)
  fs.copyFileSync(source, dest)
  return true
}

function requestJson(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let raw = ""
      res.on("data", (chunk) => {
        raw += chunk
      })
      res.on("end", () => {
        try {
          resolve({ statusCode: res.statusCode, data: JSON.parse(raw) })
        } catch (err) {
          reject(err)
        }
      })
    })
    req.on("error", reject)
    if (body) req.write(body)
    req.end()
  })
}

async function callAnthropic({ apiKey, model, system, messages, maxTokens }) {
  const body = JSON.stringify({
    model: model || "claude-sonnet-5",
    max_tokens: maxTokens || 4096,
    system,
    messages,
  })
  const { statusCode, data } = await requestJson(
    {
      hostname: "api.anthropic.com",
      path: "/v1/messages",
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-length": Buffer.byteLength(body),
      },
    },
    body,
  )
  if (statusCode !== 200) {
    throw new Error(data.error?.message || `Claude API error (${statusCode})`)
  }
  return data.content?.map((block) => block.text || "").join("") || ""
}

async function callOpenAI({ apiKey, model, system, messages, maxTokens }) {
  const body = JSON.stringify({
    model: model || "gpt-4o-mini",
    max_tokens: maxTokens || 4096,
    messages: [...(system ? [{ role: "system", content: system }] : []), ...messages],
  })
  const { statusCode, data } = await requestJson(
    {
      hostname: "api.openai.com",
      path: "/v1/chat/completions",
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
        "content-length": Buffer.byteLength(body),
      },
    },
    body,
  )
  if (statusCode !== 200) {
    throw new Error(data.error?.message || `OpenAI API error (${statusCode})`)
  }
  return data.choices?.[0]?.message?.content || ""
}

async function callGemini({ apiKey, model, system, messages, maxTokens }) {
  const body = JSON.stringify({
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents: messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: { maxOutputTokens: maxTokens || 4096 },
  })
  const modelName = model || "gemini-2.5-flash"
  const { statusCode, data } = await requestJson(
    {
      hostname: "generativelanguage.googleapis.com",
      path: `/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
      },
    },
    body,
  )
  if (statusCode !== 200) {
    throw new Error(data.error?.message || `Gemini API error (${statusCode})`)
  }
  return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("")
}

async function callLLM(args) {
  if (args.provider === "openai") return callOpenAI(args)
  if (args.provider === "gemini") return callGemini(args)
  return callAnthropic(args)
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (devServerUrl) {
    win.loadURL(devServerUrl)
    win.webContents.openDevTools({ mode: "detach" })
  } else {
    win.loadFile(path.join(__dirname, "..", "dist", "index.html"))
  }
}

ipcMain.handle("store:getAll", () => readStore())

ipcMain.handle("store:set", (_event, key, value) => {
  const data = readStore()
  data[key] = value
  writeStore(data)
  return true
})

ipcMain.handle("store:backup", () => backupStore())

ipcMain.handle("llm:complete", async (_event, args) => {
  if (!args.apiKey) {
    throw new Error("API 키가 설정되지 않았습니다. 설정 화면에서 입력해주세요.")
  }
  return callLLM(args)
})

function audioCacheDir() {
  return path.join(app.getPath("userData"), "audio")
}

function audioCacheFile(key) {
  const hash = crypto.createHash("sha256").update(key).digest("hex")
  return path.join(audioCacheDir(), `${hash}.mp3`)
}

function requestBinary(options, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      const chunks = []
      res.on("data", (chunk) => chunks.push(chunk))
      res.on("end", () => {
        resolve({ statusCode: res.statusCode, buffer: Buffer.concat(chunks), headers: res.headers })
      })
    })
    req.on("error", reject)
    if (body) req.write(body)
    req.end()
  })
}

function buildMultipart(fields, fileField) {
  const boundary = `----SLT${crypto.randomBytes(12).toString("hex")}`
  const parts = []
  for (const [name, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        "utf8",
      ),
    )
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fileField.name}"; filename="${fileField.filename}"\r\nContent-Type: ${fileField.mimeType}\r\n\r\n`,
      "utf8",
    ),
  )
  parts.push(fileField.buffer)
  parts.push(Buffer.from(`\r\n--${boundary}--\r\n`, "utf8"))
  return { boundary, body: Buffer.concat(parts) }
}

async function openaiTranscribe({ apiKey, audioBase64, mimeType, language, model }) {
  const buffer = Buffer.from(audioBase64, "base64")
  const ext = (mimeType || "").includes("mp4")
    ? "mp4"
    : (mimeType || "").includes("mpeg") || (mimeType || "").includes("mp3")
      ? "mp3"
      : "webm"
  const fields = {
    model: model || "gpt-4o-mini-transcribe",
  }
  if (language) {
    // OpenAI expects ISO-639-1 (e.g. en), not full BCP-47.
    fields.language = String(language).split("-")[0]
  }
  const { boundary, body } = buildMultipart(fields, {
    name: "file",
    filename: `recording.${ext}`,
    mimeType: mimeType || "audio/webm",
    buffer,
  })
  const { statusCode, buffer: resBuf } = await requestBinary(
    {
      hostname: "api.openai.com",
      path: "/v1/audio/transcriptions",
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": `multipart/form-data; boundary=${boundary}`,
        "content-length": body.length,
      },
    },
    body,
  )
  const raw = resBuf.toString("utf8")
  let data
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Error(`STT 응답 파싱 실패 (${statusCode})`)
  }
  if (statusCode !== 200) {
    throw new Error(data.error?.message || `OpenAI STT error (${statusCode})`)
  }
  return data.text || ""
}

async function openaiSynthesize({ apiKey, text, model, voice }) {
  const cacheKey = `${model || "tts-1"}|${voice || "alloy"}|${text}`
  const file = audioCacheFile(cacheKey)
  if (fs.existsSync(file)) {
    return {
      base64: fs.readFileSync(file).toString("base64"),
      mimeType: "audio/mpeg",
      cached: true,
    }
  }
  const body = JSON.stringify({
    model: model || "tts-1",
    input: text,
    voice: voice || "alloy",
    response_format: "mp3",
  })
  const { statusCode, buffer } = await requestBinary(
    {
      hostname: "api.openai.com",
      path: "/v1/audio/speech",
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
      },
    },
    body,
  )
  if (statusCode !== 200) {
    let message = `OpenAI TTS error (${statusCode})`
    try {
      message = JSON.parse(buffer.toString("utf8")).error?.message || message
    } catch {
      // ignore
    }
    throw new Error(message)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, buffer)
  return {
    base64: buffer.toString("base64"),
    mimeType: "audio/mpeg",
    cached: false,
  }
}

ipcMain.handle("stt:transcribe", async (_event, args) => {
  if (!args?.apiKey) {
    throw new Error("STT에는 OpenAI API 키가 필요합니다. 설정에서 OpenAI 키를 입력하세요.")
  }
  if (!args.audioBase64) {
    throw new Error("녹음 데이터가 비어 있습니다.")
  }
  return openaiTranscribe(args)
})

ipcMain.handle("tts:synthesize", async (_event, args) => {
  if (!args?.apiKey) {
    throw new Error("프로바이더 TTS에는 OpenAI API 키가 필요합니다.")
  }
  if (!args.text?.trim()) {
    throw new Error("TTS 텍스트가 비어 있습니다.")
  }
  return openaiSynthesize(args)
})

app.whenReady().then(createWindow)

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit()
  }
})

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
