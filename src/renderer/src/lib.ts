import { useCallback, useEffect, useState } from 'react'

interface Api {
  call: <T = unknown>(method: string, ...args: unknown[]) => Promise<T>
  openXlsx: () => Promise<string[]>
  chooseRoot: () => Promise<unknown>
  openPath: (p: string) => Promise<string>
  showItem: (p: string) => Promise<void>
  pathForFile: (f: File) => string
  platform: string
}

declare global {
  interface Window {
    api: Api
  }
}

export const api = window.api

/** Lỗi từ tiến trình chính có dạng "Error invoking remote method 'call': Error: ..." → lấy phần thông điệp. */
export const errText = (e: unknown) => String((e as Error)?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function useCall<T>(method: string, args: unknown[] = [], deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const load = useCallback(() => {
    setLoading(true)
    api
      .call<T>(method, ...args)
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(load, [load])
  return { data, error, loading, reload: load }
}

export const money = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('vi-VN'))

/** Số tiền gọn: 1,25 tỷ / 340,5 tr. */
export function moneyShort(n: number): { v: string; u: string } {
  const a = Math.abs(n)
  if (a >= 1e9) return { v: (n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 }), u: 'tỷ' }
  if (a >= 1e6) return { v: (n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 }), u: 'tr' }
  return { v: Math.round(n).toLocaleString('vi-VN'), u: 'đ' }
}

export const qty = (n: number | null | undefined) => (n == null ? '—' : n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }))

export const dmy = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '')

export const kyLabel = (ky: string) => `${ky.slice(5, 7)}/${ky.slice(0, 4)}`

export const pct = (n: number) => `${n.toLocaleString('vi-VN', { maximumFractionDigits: 0 })}%`

export const LEVEL_LABEL = { cao: 'Cao', tb: 'Trung bình', nhac: 'Nhắc việc' } as const
export const STATUS_LABEL = { moi: 'Mới', da_kiem_tra: 'Đã kiểm tra', bo_qua: 'Bỏ qua' } as const
