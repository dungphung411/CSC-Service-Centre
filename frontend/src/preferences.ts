import { createContext, useContext, useEffect, useState } from 'react'

export const defaults = { palette: 'ocean', corners: 'soft', identity: 'email', language: 'en', theme: 'light', home: 'overview', density: 'regular', hours: '1', interval: '60' }
type Preferences = typeof defaults
export const PreferencesContext = createContext(defaults)
const labels: Record<string,string> = {
  Workspace:'Không gian làm việc', Operations:'Vận hành', Infrastructure:'Hạ tầng', Intelligence:'Tri thức',
  Business:'Kinh doanh', Administration:'Quản trị', Overview:'Tổng quan', Customers:'Khách hàng',
  Monitoring:'Giám sát', Support:'Hỗ trợ', Incidents:'Sự cố', Assets:'Tài sản', Topology:'Sơ đồ mạng',
  'AI Assistant':'Trợ lý AI', Knowledge:'Kho kiến thức', 'Contract & SLA':'Hợp đồng & SLA',
  Reports:'Báo cáo', Settings:'Cài đặt', Maintenance:'Bảo trì', 'Sign out':'Đăng xuất',
  'Zammad connection':'Kết nối Zammad', 'Organization mapping':'Liên kết tổ chức',
  'Product lines':'Dòng sản phẩm', 'Notifications & automatic replies':'Thông báo và trả lời tự động',
}
export function translate(language: string, label: string) {
  return language === 'vi' ? labels[label] ?? label : label
}
export function useLabel() {
  const { language } = useContext(PreferencesContext)
  return (label: string) => translate(language, label)
}

export const choices = {
  palette: ['ocean','jade','orchid','sunset','graphite'], corners: ['soft','square','round'], identity: ['email','short','hidden'],
  language: ['en','vi'], theme: ['light','dark','system'], home: ['overview','customers','monitoring','support'],
  density: ['regular','compact'], hours: ['1','6','24'], interval: ['30','60','300'],
}
export function usePreferences(account?: string) {
  const key = 'csc.preferences.v1.' + account
  const [changes, setChanges] = useState<{key:string; value:Preferences; failed:boolean}>()
  const value = { ...defaults }
  if (changes?.key === key) Object.assign(value, changes.value)
  else if (account) {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || '{}')
      for (const field of Object.keys(defaults) as (keyof Preferences)[]) {
        if (choices[field].includes(saved?.[field])) value[field] = saved[field]
      }
    } catch { /* Use defaults if storage is unavailable. */ }
  }
  function update(next: Preferences) {
    let failed = false
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { failed = true }
    setChanges({ key, value: next, failed })
  }
  const { theme, language } = value
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme }
    document.documentElement.lang = language
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme, language])
  return { value, update, failed: changes?.key === key && changes.failed }
}
