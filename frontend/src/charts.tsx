import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useEffect, useRef } from 'react'
import { trend } from './demo.ts'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

export function TrendChart({ range, theme }: { range: keyof typeof trend; theme: 'light' | 'dark' }) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!container.current) return
    const chart = echarts.init(container.current)
    const data = trend[range]
    const text = theme === 'dark' ? '#a5b4ce' : '#566781'
    const grid = theme === 'dark' ? '#2b3951' : '#e8edf5'
    chart.setOption({
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      grid: { left: 40, right: 20, top: 18, bottom: 30 },
      tooltip: { trigger: 'axis', valueFormatter: (value: unknown) => String(value) + '%' },
      xAxis: { type: 'category', boundaryGap: false, data: data.labels, axisLabel: { color: text }, axisTick: { show: false }, axisLine: { lineStyle: { color: grid } } },
      yAxis: { type: 'value', min: 0, max: 100, interval: 25, axisLabel: { color: text, formatter: '{value}%' }, splitLine: { lineStyle: { color: grid, type: 'dashed' } } },
      series: [
        { name: 'Healthy', type: 'line', data: data.healthy, smooth: true, symbol: 'circle', symbolSize: 6,
          itemStyle: { color: '#3d72fe' }, lineStyle: { width: 3 },
          areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(61,114,254,.24)' }, { offset: 1, color: 'rgba(61,114,254,0)' },
          ]) } },
        { name: 'Affected or stale', type: 'line', data: data.affected, smooth: true, symbol: 'circle', symbolSize: 5,
          itemStyle: { color: '#f0a33c' }, lineStyle: { width: 2, type: 'dashed' } },
      ],
    })
    const resize = new ResizeObserver(() => chart.resize())
    resize.observe(container.current)
    return () => { resize.disconnect(); chart.dispose() }
  }, [range, theme])

  const data = trend[range]
  return <div ref={container} className="trend-chart" role="img"
    aria-label={'Sample infrastructure trend. ' + data.labels.map((label, index) => label + ': ' + data.healthy[index] + '% healthy').join(', ')} />
}
