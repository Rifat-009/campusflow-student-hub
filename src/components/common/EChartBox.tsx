import {useEffect, useRef} from 'react';
import * as echarts from 'echarts/core';
import type {EChartsCoreOption} from 'echarts/core';
import {BarChart, LineChart, PieChart} from 'echarts/charts';
import {GridComponent, LegendComponent, TooltipComponent} from 'echarts/components';
import {CanvasRenderer, SVGRenderer} from 'echarts/renderers';

echarts.use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  TooltipComponent,
  CanvasRenderer,
  SVGRenderer,
]);

let darkThemeRegistered = false;
function ensureDarkThemeRegistered() {
  if (darkThemeRegistered) return;
  darkThemeRegistered = true;
  const contrastColor = '#94A3B8';
  const axisCommon = {
    axisLine: {lineStyle: {color: '#475569'}},
    axisLabel: {color: contrastColor},
    splitLine: {lineStyle: {color: '#1E293B'}},
  };
  echarts.registerTheme('dark', {
    darkMode: true,
    backgroundColor: 'transparent',
    textStyle: {color: '#E2E8F0'},
    legend: {textStyle: {color: contrastColor}},
    tooltip: {
      backgroundColor: '#0F172A',
      borderColor: '#334155',
      textStyle: {color: '#F1F5F9'},
    },
    categoryAxis: {
      ...axisCommon,
      splitLine: {show: false},
    },
    valueAxis: axisCommon,
    timeAxis: axisCommon,
  });
}

interface EChartBoxProps {
  option: EChartsCoreOption;
  height?: number | string;
  isDark?: boolean;
  ariaLabel: string;
}

export function EChartBox({option, height = 280, isDark = false, ariaLabel}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    ensureDarkThemeRegistered();
    let chart: echarts.ECharts | null = null;
    try {
      const probe = document.createElement('canvas');
      const hasCanvas = Boolean(probe.getContext && probe.getContext('2d'));
      chart = echarts.init(el, isDark ? 'dark' : undefined, {
        renderer: hasCanvas ? 'canvas' : 'svg',
      });
      chartRef.current = chart;
    } catch {
      return;
    }

    const observer = new ResizeObserver(() => {
      chart?.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart?.dispose();
      chartRef.current = null;
    };
  }, [isDark]);

  useEffect(() => {
    if (!chartRef.current) return;
    try {
      chartRef.current.setOption(
        {
          backgroundColor: 'transparent',
          ...option,
        },
        true,
      );
    } catch {
      // ignore chart option update error in non-canvas environments
    }
  }, [option, isDark]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      style={{height: typeof height === 'number' ? `${height}px` : height, width: '100%'}}
    />
  );
}
