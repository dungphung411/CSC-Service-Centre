import {
  Activity, BookOpen, Boxes, Building2, ChartNoAxesCombined, CircleAlert,
  FileCheck, Headset, LayoutDashboard, Network, Settings, Sparkles,
} from 'lucide-react'

export const navigation = [
  { title: 'Workspace', items: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'customers', label: 'Customers', icon: Building2 },
  ] },
  { title: 'Operations', items: [
    { id: 'monitoring', label: 'Monitoring', icon: Activity },
    { id: 'support', label: 'Support', icon: Headset },
    { id: 'incidents', label: 'Incidents', icon: CircleAlert },
  ] },
  { title: 'Infrastructure', items: [
    { id: 'assets', label: 'Assets', icon: Boxes },
    { id: 'topology', label: 'Topology', icon: Network },
  ] },
  { title: 'Intelligence', items: [
    { id: 'ai', label: 'AI Assistant', icon: Sparkles },
    { id: 'knowledge', label: 'Knowledge', icon: BookOpen },
  ] },
  { title: 'Business', items: [
    { id: 'contracts', label: 'Contract & SLA', icon: FileCheck },
    { id: 'reports', label: 'Reports', icon: ChartNoAxesCombined },
  ] },
  { title: 'Administration', items: [
    { id: 'settings', label: 'Settings', icon: Settings },
  ] },
]

export const routes = navigation.flatMap(group => group.items)
export const customerRoutes = ['overview', 'monitoring', 'support', 'assets', 'ai', 'knowledge', 'reports']

export function href(route: string) {
  return '#/' + route
}
