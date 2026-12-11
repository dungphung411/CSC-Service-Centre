import * as echarts from 'echarts/core'
import { useEffect, useRef } from 'react'
import './charts.tsx'

export function MonitoringHistoryChart({ name, units, points }: {
  name: string; units: string; points: { clock: number; value: number }[]
}) {
  const plot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!plot.current) return
    const chart = echarts.init(plot.current)
    chart.setOption({
      animation: false, tooltip: { trigger: 'axis' },
      grid: { top: 24, bottom: 36, left: 80, right: 32 },
      xAxis: { type: 'time' }, yAxis: { type: 'value', scale: true, name: units },
      series: [{ type: 'line', name, data: points.map(point => [point.clock * 1000, point.value]), showSymbol: points.length < 4 }],
    })
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(plot.current)
    return () => { resize.disconnect(); chart.dispose() }
  }, [name, units, points])
  return <div className="pilot-chart" ref={plot} role="img" aria-label={name + ' history chart'} />
}
