import {useEffect, useRef} from 'react';
import * as echarts from 'echarts';
import type {EChartsOption} from 'echarts';

interface EChartBoxProps {
  option: EChartsOption;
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
