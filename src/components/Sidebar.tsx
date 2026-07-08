import {
  BookOpen,
  Compass,
  LayoutDashboard,
  LineChart,
  Mic,
  Settings as SettingsIcon,
  SpellCheck,
  Sunrise,
} from "lucide-react"
import type { JSX } from "react"

export type ViewKey =
  | "dashboard"
  | "daily"
  | "vocab"
  | "grammar"
  | "speaking"
  | "immersion"
  | "progress"
  | "settings"

const NAV: { key: ViewKey; label: string; icon: JSX.Element }[] = [
  { key: "dashboard", label: "대시보드", icon: <LayoutDashboard size={18} /> },
  { key: "daily", label: "오늘의 훈련", icon: <Sunrise size={18} /> },
  { key: "vocab", label: "핵심 어휘", icon: <BookOpen size={18} /> },
  { key: "grammar", label: "실전 문법", icon: <SpellCheck size={18} /> },
  { key: "speaking", label: "말하기 & 발음", icon: <Mic size={18} /> },
  { key: "immersion", label: "몰입 환경", icon: <Compass size={18} /> },
  { key: "progress", label: "진도 관리", icon: <LineChart size={18} /> },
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
        <span className="sidebar-title">Self Language Tutor</span>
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
