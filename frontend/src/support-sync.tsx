import { useEffect, useRef, useState } from 'react'
import { Clock3, RefreshCw, Webhook } from 'lucide-react'
import { Panel } from './ui.tsx'
import { workspaceApi, workspaceError, WorkspaceError } from './workspace-api.ts'

type Status = {seconds:number;enabled:boolean;cursor:number}
type AdminSync = Status & {configured:boolean;revision:number;history?:{id:number;received_at:string}[]}

export function SyncSettings({revision,updated,expired}:{revision:number;updated:(n:number)=>void;expired:()=>void}) {
  const [settings,setSettings] = useState<AdminSync>()
  const [error,setError] = useState('')
  const [secret,setSecret] = useState('')
  const [notice,setNotice] = useState('')
  const [busy,setBusy] = useState(false)
  const [reload,setReload] = useState(0)
  const path = '/support/sync/settings'
  useEffect(()=>{
    const controller = new AbortController()
    workspaceApi<AdminSync>(path,{signal:controller.signal}).then(result=>{
      if (!controller.signal.aborted) {setSettings(result);setError('')}
    }).catch(e=>{
      if(controller.signal.aborted)return
      if(e instanceof WorkspaceError && e.status===401) expired()
      else setError(workspaceError(e))
    })
    return ()=>controller.abort()
  },[revision,reload,expired])
  async function save(rotate:boolean) {
    if(!settings || busy) return
    if(rotate && settings.configured && !confirm('Replace the signing token? Zammad must use the new token before delivery resumes.'))return
    setBusy(true);setError('');setNotice('')
    try {
      const result = await workspaceApi<{revision:number;secret?:string}>(path,{method:'PUT',
        body:JSON.stringify({seconds:settings.seconds,enabled:settings.enabled,rotate,revision})})
      if(result.secret)setSecret(result.secret)
      updated(result.revision)
      setNotice('Synchronization settings saved.')
    } catch(e) {
      if(e instanceof WorkspaceError && e.status===401)expired()
      else setError(workspaceError(e))
    } finally {setBusy(false)}
  }
  const url = location.origin+'/api/v1/webhooks/zammad'
  return <Panel title="Ticket synchronization" description="REST API polling and signed Zammad events"
    action={<button className="button secondary" disabled={busy} onClick={()=>setReload(n=>n+1)}><RefreshCw size={15}/>Check status</button>}>
    <div className="panel-content form-stack">
      {settings && <fieldset className="support-fields form-stack" disabled={busy || settings.revision!==revision}>
        <label>Auto refresh<select value={settings.seconds} onChange={e=>setSettings({...settings,seconds:Number(e.target.value)})}>
          {[0,15,30,60,300].map(n=><option key={n} value={n}>{n?n+' seconds':'Off'}</option>)}</select></label>
        <div className="actions"><Webhook size={18}/><strong>Webhook</strong>
          <span>{settings.enabled?'Enabled':'Disabled'} · {settings.history?.[0]?'Last event '+new Date(settings.history[0].received_at).toLocaleString():'No events received'}</span></div>
        <label>Webhook URL<input readOnly value={url} onFocus={e=>e.target.select()}/></label>
        <small>Use an HTTPS address reachable from Zammad. Replace localhost with the CSC server address. Use X-Hub-Signature-256.</small>
        <label><input type="checkbox" checked={settings.enabled} disabled={!settings.configured}
          onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable signed webhook for CSC Service</label>
        <div className="actions">
          <button className="button secondary" disabled={!window.isSecureContext} onClick={()=>void save(true)}>{settings.configured?'Rotate':'Generate'} signature token</button>
          <button className="button primary" onClick={()=>void save(false)}>Save synchronization</button>
        </div>
        {!window.isSecureContext && <small>Open CSC via HTTPS or localhost to generate a signing token.</small>}
        {secret && <label>Copy once to Zammad → Webhook → Signature Token
          <input type="password" readOnly autoComplete="off" value={secret} onFocus={e=>e.target.select()}/>
          <button className="button secondary" onClick={()=>setSecret('')}>Hide permanently</button></label>}
        {settings.history?.length ? <details><summary>Recent deliveries</summary>{settings.history.map(event=>
          <p key={event.id}>#{event.id} · {new Date(event.received_at).toLocaleString()}</p>)}</details>:null}
      </fieldset>}
      {notice && <small role="status">{notice}</small>}
      {error && <p role="alert">{error}</p>}
    </div>
  </Panel>
}

export function useTicketSync(paused:boolean, refresh:()=>void, expired:()=>void) {
  const [label,setLabel] = useState('')
  const last = useRef<number | undefined>(undefined)
  const changed = useRef(false)
  const updated = useRef(Date.now())
  useEffect(()=>{
    if(paused)return
    const controller = new AbortController()
    let timer:number
    let checking=false
    async function tick(){
      if(checking || document.hidden || controller.signal.aborted)return
      checking=true
      window.clearTimeout(timer)
      let delay=15000
      try {
        const s = await workspaceApi<Status>('/support/sync',{signal:controller.signal})
        if(controller.signal.aborted)return
        if(s.enabled && last.current!==undefined && last.current!==s.cursor)changed.current=true
        last.current=s.cursor
        const elapsed=Date.now()-updated.current
        delay=s.enabled?5000:Math.min(s.seconds || 30,30)*1000
        const due=(s.seconds>0 && elapsed>=s.seconds*1000) || (changed.current && elapsed>=5000)
        setLabel((s.enabled?'Webhook · ':'')+(s.seconds?'Refresh '+s.seconds+'s':'Auto refresh off'))
        if(due){
          updated.current=Date.now()
          changed.current=false
          refresh()
        }
      } catch(e) {
        if(controller.signal.aborted)return
        if(e instanceof WorkspaceError && e.status===401)expired()
        else setLabel('Sync unavailable · Refresh manually')
      } finally {
        checking=false
        if(!controller.signal.aborted)timer=window.setTimeout(tick,delay)
      }
    }
    void tick()
    document.addEventListener('visibilitychange',tick)
    return ()=>{controller.abort();window.clearTimeout(timer);document.removeEventListener('visibilitychange',tick)}
  },[paused,refresh,expired])
  return label
}

export function SlaTime({deadline}:{deadline?:string|null}) {
  const [now,setNow] = useState(Date.now)
  const time = Date.parse(deadline ?? '')
  useEffect(()=>{
    if(!Number.isFinite(time))return
    const timer=window.setInterval(()=>setNow(Date.now()),30000)
    return ()=>window.clearInterval(timer)
  },[time])
  if(!Number.isFinite(time))return null
  const mins=Math.ceil(Math.abs(time-now)/60000)
  return <span className={'sla-time '+(time<=now?'late':'')} title={new Date(time).toLocaleString()}>
    <Clock3 size={13}/> {time<=now?'Overdue':'Escalation in'} {Math.floor(mins/60)}h {mins%60}m</span>
}
