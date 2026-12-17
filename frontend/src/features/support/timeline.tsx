import { splitMail, isMailSource } from '../../mail-display.ts'
import { LockKeyhole, UserRound, Headset, Mail, Bell } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { type Detail } from './types.ts'
import { TicketFiles } from './composer.tsx'

export function TicketTimeline({detail,service,busy,drafts,edit,submit,files,updateFiles}: {
  files:Record<string,File[]>; updateFiles:(key:string,files:File[])=>void
  detail:Detail; service:boolean; busy:boolean; drafts:Record<string,string>
  edit:(key:string,text:string)=>void; submit:(event:FormEvent<HTMLFormElement>)=>Promise<boolean>
}) {
  const [note,setInternal] = useState(false)
  const internal = detail.private || note
  const [copies,setCopies] = useState<string[]>([])
  const cc = detail.cc ?? []
  const channel = internal ? 'internal' : 'public'
  const id = String(detail.ticket.id)
  const key = id+channel
  const draft = drafts[key] ?? ''
  return <div className="ticket-stream">
    {detail.messages.map(m=>{
      if (!service && m.internal) return null
      const customer = m.sender==='Customer'
      const date = <time dateTime={m.date}>{new Date(m.date).toLocaleString()}</time>
      const {reply,quote} = m.kind==='email' ? splitMail(m.body) : {reply:m.body,quote:''}
      const sources = m.attachments.filter(file=>isMailSource(m.kind,file.name))
      const link = (file:{id:number;name:string}) => <a key={file.id} className="text-link" download={file.name}
        href={'/api/v1/workspace/support/tickets/'+id+'/articles/'+m.id+'/attachments/'+file.id}>{file.name}</a>
      const content = <>
        <p>{reply}</p>
        {quote && <details className="mail-fold">
          <summary><span aria-hidden="true">•••</span> Quoted text</summary>
          <p>{quote}</p>
        </details>}
        {m.attachments.filter(file=>!isMailSource(m.kind,file.name)).map(link)}
        {sources.length>0 && <details className="mail-fold">
          <summary>Original email HTML</summary>{sources.map(link)}
        </details>}
      </>
      if (m.automatic) return <details className="stream-event" key={m.id}>
        <summary><Bell size={13}/> {m.subject || 'Automated email'}{m.to && ' → '+m.to} {date}</summary>
        {content}
      </details>
      return <article key={m.id} className={'stream-row '+(customer?'inbound':'outbound')+(m.internal?' private':'')}>
        <span className="stream-avatar">{customer?<UserRound size={17}/>:m.sender==='Agent'?<Headset size={17}/>:<Bell size={17}/>}</span>
        <div className="stream-body">
          <header><strong>{m.sender || 'System'}</strong>
            {m.internal && <LockKeyhole size={13}/>}
            {m.internal?'Internal '+(m.kind==='email'?'email':'note'):m.kind==='note'?'Public note':m.kind}
            {date}
          </header>
          {content}
        </div>
      </article>
    })}
    <form className={'stream-compose form-stack '+channel} data-channel={channel} onSubmit={event=>void submit(event).then(sent=>{if(sent && !internal)setCopies([])})}>
      {detail.private && <strong>Internal monitoring · Private notes only</strong>}
      {!detail.private && (service || cc.length>0) && <div className="actions">
        <button type="button" disabled={busy} aria-pressed={!internal && !copies.length} onClick={()=>{setInternal(false);setCopies([])}}><Mail size={15}/> Reply{internal && drafts[id+'public']?' •':''}</button>
        {cc.length>0 && <button type="button" disabled={busy} aria-pressed={!internal && copies.length>0}
          onClick={()=>{setInternal(false);setCopies(cc)}}>Reply all ({cc.length+1})</button>}
        {service && <button type="button" disabled={busy} aria-pressed={internal} onClick={()=>setInternal(true)}><LockKeyhole size={15}/> Internal note{!internal && drafts[id+'internal']?' •':''}</button>}
      </div>}
      {!internal && cc.length>0 && <fieldset className="reply-copies" disabled={busy}>
        <legend>CC · {service?'Latest customer email':'Latest public email'} · {copies.length} selected</legend>
        {cc.map(address=><label key={address}><input type="checkbox" name="cc" value={address}
          checked={copies.includes(address)} onChange={e=>setCopies(e.target.checked?[...copies,address]:copies.filter(a=>a!==address))}/>
          {address}</label>)}
      </fieldset>}
      {!service && copies.length>0 && <small>CSC will receive your reply in this ticket. Selected recipients will receive a copy by email from CSC.</small>}
      <label>{internal?'CSC only · No customer email':service?detail.recipient?'To: '+detail.recipient:'Requester email unavailable. Check Zammad.':'Reply to CSC'}
        <textarea key={channel} name="body" value={draft} disabled={busy} onChange={e=>edit(key,e.target.value)}
          placeholder={internal?'Share a note with the team…':'Write a reply…'} rows={4} required maxLength={16000}/>
      </label>
      <TicketFiles key={key} files={files[key] ?? emptyFiles} update={next=>updateFiles(key,next)} busy={busy}/>
      <button type="submit" className="button primary" disabled={busy || !draft.trim() || (service && !internal && !detail.recipient)}>
        {internal?<LockKeyhole size={15}/>:<Mail size={15}/>}{busy?'Sending…':internal?'Add internal note':service?(copies.length?'Send email to '+(copies.length+1):'Send email'):copies.length?'Reply to CSC + '+copies.length+' CC':'Send reply'}
      </button>
    </form>
  </div>
}

const emptyFiles: File[] = []
