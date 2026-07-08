const { app, BrowserWindow, ipcMain, safeStorage } = require("electron")
const path = require("node:path")
const fs = require("node:fs")
const https = require("node:https")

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
