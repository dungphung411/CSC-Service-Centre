import { X, Paperclip } from 'lucide-react'
import { useEffect, useState } from 'react'
import { workspaceApi } from '../../workspace-api.ts'
import { type Queue } from './types.ts'
import { options } from './shared.tsx'

export function RequesterFields({customers,names,locked}:{customers:string[];names:Record<string,string>;locked?:string}) {
  const [tenant,setTenant] = useState(locked??'')
  const [emails,setEmails] = useState<string[]>([])
  useEffect(()=>{
    if(!tenant)return
    const controller = new AbortController()
    workspaceApi<string[]>('/support/requesters?tenant='+encodeURIComponent(tenant),{signal:controller.signal})
      .then(list=>{if(!controller.signal.aborted)setEmails(list)}).catch(()=>{})
    return ()=>controller.abort()
  },[tenant])
  return <div className="actions">
    <label>Customer<select required name="tenant" value={tenant} onChange={e=>{setEmails([]);setTenant(e.target.value)}}>
      <option value="">Select customer</option>
      {customers.filter(slug=>!locked||slug===locked).map(slug=><option key={slug} value={slug}>{names[slug]??slug}</option>)}</select></label>
    <label>Requester email<input key={tenant} list="requester-emails" disabled={!tenant} required type="email" name="email" maxLength={254}
      placeholder={tenant?'Select or enter a Zammad email':'Select a customer first'}/>
      <datalist id="requester-emails">{emails.map(email=><option key={email} value={email}/>)}</datalist>
    </label>
  </div>
}

export function encodeTicketFile(file:File) {
  return new Promise<{filename:string;data:string}>((resolve,reject)=>{
    const reader = new FileReader()
    reader.onerror = ()=>reject(new Error('Could not read the attachment. Remove it and select the file again.'))
    reader.onload = ()=>resolve({filename:file.name,data:String(reader.result).split(',')[1]})
    reader.readAsDataURL(file)
  })
}

export function TicketFiles({files,update,busy}:{files:File[];update:(files:File[])=>void;busy:boolean}) {
  const [error,setError] = useState('')
  const [urls,setUrls] = useState<string[]>([])
  useEffect(()=>{
    const previews = files.map(f=>/^image\/(png|jpeg|gif|webp)$/.test(f.type)?URL.createObjectURL(f):'')
    setUrls(previews)
    return ()=>previews.forEach(url=>{if(url)URL.revokeObjectURL(url)})
  },[files])
  function add(items:FileList|null) {
    if(!items || busy)return
    const next = [...files,...Array.from(items)]
    if(next.length>5 || next.reduce((n,f)=>n+f.size,0)>10*1024*1024)return setError('Maximum 5 files and 10 MB combined.')
    if(next.some(f=>!f.size || f.name.length>180 || !/\.(png|jpe?g|gif|webp|pdf|txt|csv|log|zip|docx|xlsx|pptx)$/i.test(f.name)))return setError('Check file types, names and empty files.')
    setError('')
    update(next)
  }
  return <div className="ticket-files">
    <label onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();add(e.dataTransfer.files)}}>
      <Paperclip size={20}/><b>Attach File</b>
      <small>Drop files here or browse</small>
      <small>PNG, JPG, GIF, WebP, PDF, TXT, CSV, LOG, ZIP, DOCX, XLSX, PPTX · 5 files · 10 MB total</small>
      <input type="file" multiple disabled={busy} accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.csv,.log,.zip,.docx,.xlsx,.pptx"
        onChange={e=>{add(e.target.files);e.target.value=''}}/>
    </label>
    {error && <small role="alert">{error}</small>}
    {files.map((f,i)=><div key={i}>
      {urls[i]?<img src={urls[i]} alt=""/>:<Paperclip size={18}/>}
      <span>{f.name}</span><small>{f.name.split('.').pop()?.toUpperCase()} · {Math.ceil(f.size/1024)} KB</small>
      <button type="button" className="icon-button" aria-label={'Remove '+f.name} disabled={busy}
        onClick={()=>{setError('');update(files.filter((_,j)=>i!==j))}}><X size={16}/></button>
    </div>)}
  </div>
}

export function routeFields(data: Queue) {
  return <div className="actions">
    <label>Product line<select name="group" required defaultValue="">
      <option value="">Select product</option>{options(data.groups)}</select></label>
    <label>Priority<select name="priority" required defaultValue="">
      <option value="">Select priority</option>{options(data.priorities)}</select></label>
  </div>
}
