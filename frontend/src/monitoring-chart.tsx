import { useContext } from 'react'
import { PreferencesContext } from './preferences.ts'
import * as echarts from 'echarts/core'
import { useEffect, useRef } from 'react'
import './charts.tsx'

export function MonitoringHistoryChart({ name, units, points }: {
  name: string; units: string; points: { clock: number; value: number }[]
}) {
  const { theme, palette } = useContext(PreferencesContext)
  const plot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!plot.current) return
    const chart = echarts.init(plot.current)
    const style = getComputedStyle(plot.current)
    const ink = style.getPropertyValue('--muted').trim()
    const accent = style.getPropertyValue('--primary').trim()
    chart.setOption({
      color: [accent], textStyle: { color: ink },
      animation: false, tooltip: { trigger: 'axis' },
      grid: { top: 24, bottom: 36, left: 80, right: 32 },
      xAxis: { type: 'time', axisLabel: { color: ink } }, yAxis: { type: 'value', axisLabel: { color: ink }, splitLine: { lineStyle: { color: style.getPropertyValue('--border').trim(), type: 'dashed' } }, scale: true, name: units },
      series: [{ type: 'line', name, lineStyle: { width: 2.5 }, areaStyle: { color: new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:accent},{offset:1,color:'transparent'}]), opacity: .32 }, data: points.map(point => [point.clock * 1000, point.value]), showSymbol: points.length < 4 }],
    })
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(plot.current)
    return () => { resize.disconnect(); chart.dispose() }
  }, [name, units, points, theme, palette])
  return <div className="pilot-chart" ref={plot} role="img" aria-label={name + ' history chart'} />
}
