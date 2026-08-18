import { registerSW } from "virtual:pwa-register"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import "./styles.css"

// PWA service worker: only in production browser builds. Electron loads the
// same bundle from file:// where SW registration is unavailable/pointless.
if (import.meta.env.PROD && !window.api) {
  registerSW({ immediate: true })
}

const rootElement = document.getElementById("root")

if (rootElement === null) {
  throw new Error("Root element is missing.")
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
