import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { PlotlyFigureJson } from '../ml/constants.ts';

interface PlotlyChartProps {
  figure: PlotlyFigureJson | null;
  testId?: string;
  className?: string;
  minHeight?: number;
  ariaLabel: string;
}

export function PlotlyChart({
  figure,
  testId,
  className = 'w-full',
  minHeight = 320,
  ariaLabel,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !figure) return;

    const layout = {
      ...figure.layout,
      autosize: true,
    };

    Plotly.react(
      el,
      figure.data as Plotly.Data[],
      layout as Partial<Plotly.Layout>,
      {
        responsive: true,
        displayModeBar: false,
      }
    );

    const handleResize = () => {
      if (containerRef.current) {
        Plotly.Plots.resize(containerRef.current);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [figure]);

  useEffect(() => {
    const el = containerRef.current;
    return () => {
      if (el) {
        Plotly.purge(el);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      role="img"
      aria-label={ariaLabel}
      style={{ minHeight }}
      className={className}
    />
  );
}

export default PlotlyChart;
