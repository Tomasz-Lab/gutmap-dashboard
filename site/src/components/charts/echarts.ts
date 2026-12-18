/**
 * Tree-shaken ECharts build (ADR 0005). Register every chart type and component the
 * dashboard uses here, once, so feature code imports from this module only.
 */
import { BarChart, MapChart } from 'echarts/charts'
import {
  BrushComponent,
  DataZoomComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components'
import * as echarts from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([
  BarChart,
  MapChart,
  BrushComponent,
  DataZoomComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
  LabelLayout,
  CanvasRenderer,
])

export { echarts }
export type { EChartsCoreOption as EChartsOption, ECharts } from 'echarts/core'
