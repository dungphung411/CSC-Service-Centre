const attribution = /^(?:On .+ wrote\s*:|(?:Vào|Vào) .+ đã viết\s*:|Le .+ a écrit\s*:|Am .+ schrieb .+:)$/iu
const original = /^-{2,}\s*(?:Original Message|Thư gốc)\s*-{2,}$/iu

function quoteStart(lines: string[], i: number) {
  const line = lines[i].trim()
  if (original.test(line)) return true
  if (/^(On|Vào|Le|Am)\s/iu.test(line)) {
    // Mail clients sometimes wrap the date, display name and address.
    let header = ''
    for (const part of lines.slice(i,i+5)) {
      header = (header+' '+part.trim()).trim()
      if (header.length > 1000) break
      if (attribution.test(header) && /@|\d/.test(header)) return true
    }
  }
  if (/^(From|Từ)\s*:/iu.test(line)) {
    const fields = lines.slice(i,i+14).map(s=>s.trim())
    return fields.some(s=>/^(Sent|Date|Đã gửi|Ngày gửi)\s*:/iu.test(s))
      && fields.some(s=>/^(To|Đến|Tới)\s*:/iu.test(s))
      && fields.some(s=>/^(Subject|Chủ đề|Tiêu đề)\s*:/iu.test(s))
  }
  return false
}

export function splitMail(body: string) {
  const lines = body.replace(/\r\n?/g,'\n').split('\n')
  let hasReply = false
  for (let i=0;i<lines.length-1;i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (hasReply && quoteStart(lines,i)) {
      let start = i
      while (start && /^[_-]{5,}$/.test(lines[start-1].trim())) start--
      const reply = lines.slice(0,start).join('\n').trimEnd()
      if (!reply.trim() || !lines.slice(i+1).join('').trim()) break
      // Keep inline replies visible if quoted lines resume and stop.
      const tail = lines.slice(i+1).filter(s=>s.trim())
      const first = tail.findIndex(s=>s.trimStart().startsWith('>'))
      if (first>=0 && tail.slice(first).some(s=>!s.trimStart().startsWith('>'))) break
      return {reply, quote:lines.slice(start).join('\n')}
    }
    hasReply = true
  }
  return {reply:body,quote:''}
}

export function isMailSource(kind:string|undefined,name:string) {
  return kind==='email' && name.toLowerCase()==='message.html'
}
