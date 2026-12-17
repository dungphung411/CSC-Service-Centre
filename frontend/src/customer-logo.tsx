import { Camera, LoaderCircle, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { workspaceApi, WorkspaceError, workspaceError } from './workspace-api.ts'
import type { WorkspaceTenant } from './workspace-overview.tsx'

const size = 192
async function raster(file: File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error('Choose a PNG, JPG or WebP up to 5 MB.')
  const image = await createImageBitmap(file).catch(() => { throw new Error('Cannot read this image.') })
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Image processing unavailable.')
    const ratio = size / Math.max(image.width, image.height)
    const w = image.width * ratio, h = image.height * ratio
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image,(size-w)/2,(size-h)/2,w,h)
    const pixels = ctx.getImageData(0,0,size,size).data
    let text = ''
    for (let i=0;i<pixels.length;i+=8192) text += String.fromCharCode(...pixels.subarray(i,i+8192))
    return {logo:btoa(text),preview:canvas.toDataURL()}
  } finally { image.close() }
}

type Props = {
  customer?: WorkspaceTenant
  name: string
  onExpired: () => void
  changed: (logo:string | null) => void
  processing?: (busy:boolean) => void
  disabled?:boolean
}

export function CustomerLogo({customer,name,onExpired,changed,processing,disabled}:Props) {
  const input = useRef<HTMLInputElement>(null)
  const path = '/tenants/'+customer?.slug+'/logo'
  const [src,setSrc] = useState(customer?.hasLogo ? '/api/v1/workspace'+path : '')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [failed,setFailed] = useState(false)
  const label = (src ? 'Change logo' : 'Upload logo') + (name ? ' · '+name : '')
  const initials = name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join('').toUpperCase()

  async function apply(file:File|null) {
    if (!file && customer && !window.confirm('Remove the logo for '+name+'?')) return
    setBusy(true)
    processing?.(true)
    setError('')
    try {
      const image = file ? await raster(file) : null
      if (customer) await workspaceApi(path,image ? {method:'PUT',body:JSON.stringify({logo:image.logo})} : {method:'DELETE'})
      setSrc(image?.preview ?? '')
      setFailed(false)
      changed(image?.logo ?? null)
    } catch(reason) {
      if (reason instanceof WorkspaceError && reason.status === 401) onExpired()
      else setError(reason instanceof Error ? reason.message : workspaceError(reason))
    } finally {setBusy(false);processing?.(false)}
  }

  return <div className="customer-logo">
    <input hidden ref={input} type="file" accept="image/png,image/jpeg,image/webp" aria-label={label+' file'}
      onChange={e => {const file=e.target.files?.[0];e.target.value='';if(file) void apply(file)}}/>
    <button className="logo-picker" type="button" title={label+' · PNG, JPG, WebP ≤ 5 MB'} aria-label={label}
      disabled={busy || disabled} onClick={()=>input.current?.click()}>
      {src && !failed ? <img src={src} alt={name} loading="lazy" onError={()=>setFailed(true)}/> : initials || <Camera size={22}/>}
      <span>{busy ? <LoaderCircle size={13}/> : <Camera size={13}/>}</span>
    </button>
    {src && <button type="button" className="logo-remove" disabled={busy || disabled} title="Remove logo"
      aria-label={'Remove logo · '+name} onClick={()=>void apply(null)}><X size={13}/></button>}
    {(error || failed) && <small role="alert">{error || 'Logo unavailable'}</small>}
  </div>
}
