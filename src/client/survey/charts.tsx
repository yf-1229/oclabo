/** 分析カード用の軽量 SVG チャートと PNG 保存。依存ライブラリなし。 */

import type { ReactNode } from "react";

/** 横棒グラフ (構成比・度数分布・回答率の共用)。 */
export function HorizontalBars({
  id,
  items,
  percent,
}: {
  id: string;
  items: Array<{ label: string; count: number; ratio: number }>;
  percent?: boolean;
}) {
  const width = 320;
  const labelWidth = 132;
  const barHeight = 18;
  const gap = 6;
  const height = items.length * (barHeight + gap) + 4;
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <svg
      id={id}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      style={{ maxWidth: "100%", height: "auto" }}
    >
      {items.map((item, index) => {
        const y = index * (barHeight + gap) + 2;
        const barWidth = Math.max(2, (item.count / max) * (width - labelWidth - 48));
        return (
          <g key={item.label}>
            <text x={labelWidth - 6} y={y + barHeight / 2 + 4} textAnchor="end" fontSize={11} fill="currentColor">
              {item.label.length > 10 ? `${item.label.slice(0, 9)}…` : item.label}
            </text>
            <rect x={labelWidth} y={y} width={barWidth} height={barHeight} rx={3} fill="currentColor" opacity={0.75} />
            <text x={labelWidth + barWidth + 6} y={y + barHeight / 2 + 4} fontSize={11} fill="currentColor">
              {item.count}
              {percent ? ` (${Math.round(item.ratio * 100)}%)` : ""}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** 縦棒グラフ (ヒストグラム・時系列の共用)。 */
export function VerticalBars({
  id,
  items,
  rotateLabels,
}: {
  id: string;
  items: Array<{ label: string; count: number }>;
  rotateLabels?: boolean;
}) {
  const width = 320;
  const height = 150;
  const bottom = rotateLabels ? 42 : 24;
  const max = Math.max(1, ...items.map((item) => item.count));
  const slot = width / Math.max(1, items.length);
  const barWidth = Math.max(4, slot - 8);
  return (
    <svg
      id={id}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      style={{ maxWidth: "100%", height: "auto" }}
    >
      {items.map((item, index) => {
        const barHeight = max > 0 ? (item.count / max) * (height - bottom - 10) : 0;
        const x = index * slot + 4;
        return (
          <g key={`${item.label}-${index}`}>
            <rect
              x={x}
              y={height - bottom - barHeight}
              width={barWidth}
              height={barHeight}
              fill="currentColor"
              opacity={0.75}
            />
            <text
              x={x + barWidth / 2}
              y={height - bottom - barHeight - 4}
              fontSize={10}
              textAnchor="middle"
              fill="currentColor"
            >
              {item.count}
            </text>
            {rotateLabels ? (
              <text
                x={x + barWidth / 2}
                y={height - bottom + 12}
                fontSize={9}
                textAnchor="end"
                fill="currentColor"
                transform={`rotate(-60, ${x + barWidth / 2}, ${height - bottom + 12})`}
              >
                {item.label}
              </text>
            ) : (
              <text
                x={x + barWidth / 2}
                y={height - 6}
                fontSize={9}
                textAnchor="middle"
                fill="currentColor"
              >
                {item.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** SVG を白背景の PNG data URL にする (PNG 保存と PDF 埋め込みの共用)。 */
export async function svgToPngDataUrl(svg: SVGSVGElement): Promise<{ dataUrl: string; width: number; height: number }> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = "text { fill: #000000 } rect { fill: #1976d2 }";
  clone.insertBefore(style, clone.firstChild);

  const data = new XMLSerializer().serializeToString(clone);
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("画像化に失敗しました"));
    image.src = source;
  });

  const scale = 2;
  const width = (svg.clientWidth || 320) * scale;
  const height = (svg.clientHeight || 150) * scale;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("画像化に失敗しました");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { dataUrl: canvas.toDataURL("image/png"), width, height };
}

/** 円 (ドーナツ) グラフ。構成比の表示用。凡例付き。 */
export const CHART_COLORS = [
  "#1976d2",
  "#e53935",
  "#43a047",
  "#fb8c00",
  "#8e24aa",
  "#00acc1",
  "#5d4037",
  "#7cb342",
  "#f06292",
  "#5c6bc0",
];

export function DonutChart({
  id,
  items,
}: {
  id: string;
  items: Array<{ label: string; count: number; ratio: number }>;
}) {
  const slices = items.slice(0, 10);
  const cx = 75;
  const cy = 75;
  const outer = 70;
  const inner = 38;
  const legendWidth = 170;
  const width = cx * 2 + legendWidth;
  const height = Math.max(150, slices.length * 22 + 12);

  let angle = -Math.PI / 2;
  const paths = slices.map((slice, index) => {
    const sweep = (slices.length === 1 ? 1 : slice.ratio) * Math.PI * 2;
    const start = angle;
    const end = angle + sweep;
    angle = end;
    const large = sweep > Math.PI ? 1 : 0;
    if (slices.length === 1) {
      // 単一要素のときは塗りつぶしのリング 1 枚にする。
      return (
        <path
          key={slice.label}
          d={`M ${cx + outer} ${cy} A ${outer} ${outer} 0 1 1 ${cx - outer} ${cy} Z M ${cx - inner} ${cy} A ${inner} ${inner} 0 1 0 ${cx + inner} ${cy} Z`}
          fill={CHART_COLORS[index % CHART_COLORS.length]}
          fillRule="evenodd"
        />
      );
    }
    const x1 = cx + outer * Math.cos(start);
    const y1 = cy + outer * Math.sin(start);
    const x2 = cx + outer * Math.cos(end);
    const y2 = cy + outer * Math.sin(end);
    const x3 = cx + inner * Math.cos(end);
    const y3 = cy + inner * Math.sin(end);
    const x4 = cx + inner * Math.cos(start);
    const y4 = cy + inner * Math.sin(start);
    return (
      <path
        key={slice.label}
        d={`M ${x1} ${y1} A ${outer} ${outer} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`}
        fill={CHART_COLORS[index % CHART_COLORS.length]}
      />
    );
  });

  return (
    <svg
      id={id}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      style={{ maxWidth: "100%", height: "auto" }}
    >
      {paths}
      <text x={cx} y={cy + 4} fontSize={13} textAnchor="middle" fill="currentColor" fontWeight="bold">
        {slices.reduce((acc, slice) => acc + slice.count, 0)}
      </text>
      {slices.map((slice, index) => (
        <g key={slice.label}>
          <rect
            x={cx * 2 + 10}
            y={index * 22 + 4}
            width={11}
            height={11}
            fill={CHART_COLORS[index % CHART_COLORS.length]}
          />
          <text
            x={cx * 2 + 27}
            y={index * 22 + 13}
            fontSize={11}
            fill="currentColor"
          >
            {`${slice.label.length > 12 ? `${slice.label.slice(0, 11)}…` : slice.label} ${Math.round(slice.ratio * 100)}%`}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** SVG 要素を PNG 画像として保存する。黒文字・白背景で焼き込む。 */
export async function exportSvgToPng(svg: SVGSVGElement, fileName: string) {
  const { dataUrl } = await svgToPngDataUrl(svg);
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.click();
}
