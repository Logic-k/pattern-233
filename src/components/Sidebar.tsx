import {
  BookOpen,
  LayoutDashboard,
  LineChart,
  Settings as SettingsIcon,
  Sunrise,
} from "lucide-react"
import type { JSX } from "react"

export type ViewKey = "dashboard" | "daily" | "patterns" | "progress" | "settings"

const NAV: { key: ViewKey; label: string; icon: JSX.Element }[] = [
  { key: "dashboard", label: "대시보드", icon: <LayoutDashboard size={18} /> },
  { key: "daily", label: "오늘의 훈련", icon: <Sunrise size={18} /> },
  { key: "patterns", label: "패턴 233", icon: <BookOpen size={18} /> },
  { key: "progress", label: "진행", icon: <LineChart size={18} /> },
  { key: "settings", label: "설정", icon: <SettingsIcon size={18} /> },
]

export function Sidebar({
  active,
  onSelect,
  targetLanguage,
}: {
  active: ViewKey
  onSelect: (view: ViewKey) => void
  targetLanguage: string
}) {
  return (
    <nav className="sidebar">
      <div className="sidebar-brand">
        <span className="sidebar-title">패턴 233</span>
        {targetLanguage && <span className="sidebar-lang">{targetLanguage}</span>}
      </div>
      <ul>
        {NAV.map((item) => (
          <li key={item.key}>
            <button
              type="button"
              className={item.key === active ? "nav-item active" : "nav-item"}
              onClick={() => onSelect(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
