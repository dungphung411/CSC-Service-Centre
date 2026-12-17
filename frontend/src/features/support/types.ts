export type LineStyle = {label?:string; color?:number; icon?:string; order?:number; hidden?:boolean}
export type Option = LineStyle & { domain?: string; active?: boolean; id: number; name: string }
export type Catalog = { groups: Option[]; priorities: Option[]; organizations: Option[] }

export type Config = {
  styles:Record<number,LineStyle>
  name: string; enabled: boolean; revision: number; url: string; products: number[]; mappings: Record<string, number>
  notifications: boolean; acknowledgement: string
}
export type Ticket = {
  customerReplied?:boolean; escalationAt?:string | null
  organization_id: number | null; created_at: string; id: number; number: string; title: string; state: string; organization: string; updated_at: string
  group: string; group_id: number; priority: string; priority_id: number
}
export type Queue = Pick<Catalog, 'groups' | 'priorities'> & { server?: string; lines: Option[]; mappings: Record<string, number>; states: Option[]; selectedState: string; tickets: Ticket[]; customers: string[] }
export type Detail = { private?:boolean; cc?:string[]; recipient?: string | null; ticket: Ticket; messages: { kind?:string; automatic?:boolean; subject?:string; to?:string; attachments: {id:number; name:string}[]; id: number; sender: string; date: string; internal: boolean; body: string }[] }
export type Session = { onExpired: () => void }
