import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Boxes,
  CalendarCheck,
  FileDown,
  FileUp,
  FolderKanban,
  Gauge,
  HandCoins,
  ListTree,
  ReceiptText,
  Settings2,
  ShoppingCart,
  Tags,
  Users
} from 'lucide-react'
import type { AppState } from '@shared/types'
import { api, kyLabel, useCall } from './lib'
import { ToastProvider } from './ui'
import Overview from './pages/Overview'
import Warnings from './pages/Warnings'
import ImportPage from './pages/ImportPage'
import Templates from './pages/Templates'
import { Purchases, OtherCosts, Bonuses, Advances, Inventory } from './pages/Ledgers'
import { Estimate, Prices } from './pages/Estimate'
import Periods from './pages/Periods'
import { Catalog, Projects } from './pages/Settings'

interface Ctx {
  state: AppState
  setState: (s: AppState) => void
  ky: string
  setKy: (k: string) => void
  version: number
  bump: () => void
  go: (r: string) => void
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

const NAV: { group: string; items: { id: string; label: string; icon: typeof Gauge; needsProject?: boolean }[] }[] = [
  {
    group: 'Theo dõi',
    items: [
      { id: 'tong-quan', label: 'Tổng quan', icon: Gauge, needsProject: true },
      { id: 'canh-bao', label: 'Cảnh báo', icon: AlertTriangle, needsProject: true }
    ]
  },
  {
    group: 'Nhập liệu',
    items: [
      { id: 'import', label: 'Import Excel', icon: FileUp },
      { id: 'template', label: 'Xuất template', icon: FileDown }
    ]
  },
  {
    group: 'Sổ chi phí',
    items: [
      { id: 'mua-vat-tu', label: 'Mua vật tư', icon: ShoppingCart, needsProject: true },
      { id: 'chi-phi-khac', label: 'Chi phí khác', icon: ReceiptText, needsProject: true },
      { id: 'boi-duong', label: 'Bồi dưỡng nhân công', icon: Users, needsProject: true },
      { id: 'tam-ung', label: 'Tạm ứng', icon: HandCoins, needsProject: true },
      { id: 'kho', label: 'Kho vật tư', icon: Boxes, needsProject: true }
    ]
  },
  {
    group: 'Dự toán & giá',
    items: [
      { id: 'du-toan', label: 'Dự toán', icon: ListTree, needsProject: true },
      { id: 'bang-gia', label: 'Bảng giá địa phương', icon: Tags }
    ]
  },
  {
    group: 'Kỳ & hệ thống',
    items: [
      { id: 'quyet-toan', label: 'Quyết toán tháng', icon: CalendarCheck, needsProject: true },
      { id: 'danh-muc', label: 'Danh mục & ngưỡng', icon: BookOpen },
      { id: 'du-an', label: 'Dự án & dữ liệu', icon: FolderKanban }
    ]
  }
]

function useHashRoute(): [string, (r: string) => void] {
  const get = () => window.location.hash.replace(/^#\/?/, '') || 'tong-quan'
  const [r, setR] = useState(get)
  useEffect(() => {
    const on = () => setR(get())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [r, (x: string) => (window.location.hash = `#/${x}`)]
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [route, go] = useHashRoute()
  const [ky, setKy] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    api.call<AppState>('state').then((s) => {
      setState(s)
      setKy(s.today.slice(0, 7))
    })
  }, [])

  const ctx = useMemo<Ctx | null>(
    () => (state ? { state, setState, ky, setKy, version, bump: () => setVersion((v) => v + 1), go } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, ky, version]
  )
  if (!ctx) return <div className="empty faint">Đang khởi động…</div>

  const hasProject = !!state!.current
  const effective = !hasProject && NAV.flatMap((g) => g.items).find((i) => i.id === route)?.needsProject ? 'du-an' : route

  return (
    <AppCtx.Provider value={ctx}>
      <ToastProvider>
        <div className="shell">
          <Sidebar route={effective} go={go} />
          <div className="main">
            <TopBar />
            <main className="content">
              <div className="page" key={effective === "import" ? `import-${state!.current?.ma}` : `${effective}-${state!.current?.ma}-${version}`}>
                <Page id={effective} />
              </div>
            </main>
          </div>
        </div>
      </ToastProvider>
    </AppCtx.Provider>
  )
}

function Page({ id }: { id: string }) {
  switch (id) {
    case 'tong-quan':
      return <Overview />
    case 'canh-bao':
      return <Warnings />
    case 'import':
      return <ImportPage />
    case 'template':
      return <Templates />
    case 'mua-vat-tu':
      return <Purchases />
    case 'chi-phi-khac':
      return <OtherCosts />
    case 'boi-duong':
      return <Bonuses />
    case 'tam-ung':
      return <Advances />
    case 'kho':
      return <Inventory />
    case 'du-toan':
      return <Estimate />
    case 'bang-gia':
      return <Prices />
    case 'quyet-toan':
      return <Periods />
    case 'danh-muc':
      return <Catalog />
    default:
      return <Projects />
  }
}

function Logo() {
  return (
    <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden>
      <rect x="1" y="1" width="36" height="36" rx="9" fill="#0E192F" stroke="#2A3D66" />
      <path d="M9 28V15l10-6 10 6v13" fill="none" stroke="#5CE1E6" strokeWidth="1.6" />
      <path d="M9 28h20M14 28v-7h10v7M19 9v19" fill="none" stroke="#5CE1E6" strokeWidth="1.2" opacity=".55" />
      <circle cx="29" cy="15" r="2.4" fill="#FFB547" />
    </svg>
  )
}

function Sidebar({ route, go }: { route: string; go: (r: string) => void }) {
  const { state, version } = useApp()
  const warn = useCall<{ level: string; status: string }[]>(state.current ? 'warnings' : 'state', [], [state.current?.ma, version])
  const openHigh = Array.isArray(warn.data) ? warn.data.filter((w) => w.status === 'moi' && w.level === 'cao').length : 0
  return (
    <aside className="sidebar">
      <div className="brand">
        <Logo />
        <div>
          <div className="brand-name">Chi phí công trình</div>
          <div className="brand-sub">Bản demo, chạy offline</div>
        </div>
      </div>
      <nav aria-label="Chức năng">
        {NAV.map((g) => (
          <div className="nav-group" key={g.group}>
            <div className="nav-title">{g.group}</div>
            {g.items.map((it) => {
              const Icon = it.icon
              const disabled = it.needsProject && !state.current
              return (
                <button
                  key={it.id}
                  className={`nav-item ${route === it.id ? 'active' : ''}`}
                  onClick={() => go(it.id)}
                  disabled={disabled}
                  style={disabled ? { opacity: 0.4 } : undefined}
                  aria-current={route === it.id ? 'page' : undefined}
                >
                  <Icon size={17} strokeWidth={1.8} />
                  {it.label}
                  {it.id === 'canh-bao' && openHigh > 0 && <span className="nav-count">{openHigh}</span>}
                </button>
              )
            })}
          </div>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div className="row" style={{ gap: 8 }}>
          <Settings2 size={14} />
          <span>Dữ liệu lưu trên máy này</span>
        </div>
        <div style={{ marginTop: 4, wordBreak: 'break-all' }}>{state.root}</div>
      </div>
    </aside>
  )
}

function TopBar() {
  const { state, setState, ky, setKy, go } = useApp()
  const months = useCall<{ months: string[] }>(state.current ? 'dashboard' : 'state', [], [state.current?.ma])
  const list = (months.data as { months?: string[] } | null)?.months ?? [state.today.slice(0, 7)]
  return (
    <header className="topbar">
      {state.current ? (
        <select
          className="select-chip"
          value={state.current.ma}
          aria-label="Dự án đang mở"
          onChange={async (e) => setState(await api.call<AppState>('openProject', e.target.value))}
        >
          {state.projects.map((p) => (
            <option key={p.ma} value={p.ma}>
              {p.ma} · {p.ten}
            </option>
          ))}
        </select>
      ) : (
        <button className="btn sm" onClick={() => go('du-an')}>
          Chọn hoặc tạo dự án
        </button>
      )}
      {state.current && (
        <select className="select-chip" value={ky} onChange={(e) => setKy(e.target.value)} aria-label="Kỳ">
          {[...list].reverse().map((m) => (
            <option key={m} value={m}>
              Kỳ {kyLabel(m)}
            </option>
          ))}
        </select>
      )}
      <div className="spacer" />
      <span className="faint" style={{ fontSize: 12.5 }}>
        Hôm nay {state.today.split('-').reverse().join('/')}
      </span>
    </header>
  )
}
