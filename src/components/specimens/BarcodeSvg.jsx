import { useMemo } from "react";

// Standard Code 128 bar/space module widths (codes 0..106)
const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312",
  "132212", "221213", "221312", "231212", "112232", "122132", "122231", "113222",
  "123122", "123221", "223211", "221132", "221231", "213212", "223112", "312131",
  "311222", "321122", "321221", "312212", "322112", "322211", "212123", "212321",
  "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121",
  "313121", "211331", "231131", "213113", "213311", "213131", "311123", "311321",
  "331121", "312113", "312311", "332111", "314111", "221411", "431111", "111224",
  "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
  "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112",
  "421211", "212141", "214121", "412121", "111143", "111341", "131141", "114113",
  "114311", "411113", "411311", "113141", "114131", "311141", "411131",
  "211412", // 103: Start A
  "211214", // 104: Start B
  "211232", // 105: Start C
  "2331112", // 106: Stop
];

/**
 * Encode an ASCII string using Code 128B and return bar rectangles + total module width.
 */
export function encodeCode128B(rawValue) {
  const value = String(rawValue || "").trim();
  if (!value) return { bars: [], totalWidth: 0, text: "" };

  const START_B = 104;
  const STOP = 106;
  const codes = [START_B];
  let checksum = START_B;

  for (let i = 0; i < value.length; i += 1) {
    const ascii = value.charCodeAt(i);
    // Code 128B supports ASCII 32..126; fallback to '?' (31) if out of range
    const code = ascii >= 32 && ascii <= 126 ? ascii - 32 : 31;
    codes.push(code);
    checksum += code * (i + 1);
  }

  codes.push(checksum % 103);
  codes.push(STOP);

  const quietZone = 10;
  let x = quietZone;
  const bars = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i += 1) {
      const width = Number(pattern[i]);
      const isBar = i % 2 === 0;
      if (isBar) {
        bars.push({ x, width });
      }
      x += width;
    }
  }

  return {
    bars,
    totalWidth: x + quietZone,
    text: value,
  };
}

export default function BarcodeSvg({
  value,
  height = 42,
  showText = true,
  fontSize = 11,
  className = "",
}) {
  const encoded = useMemo(() => encodeCode128B(value), [value]);

  if (!encoded.totalWidth) {
    return null;
  }

  const textHeight = showText ? fontSize + 5 : 0;
  const svgHeight = height + textHeight;

  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} ${svgHeight}`}
      className={`block select-none ${className}`}
      role="img"
      aria-label={`Barcode ${encoded.text}`}
      shapeRendering="crispEdges"
    >
      <rect x="0" y="0" width={encoded.totalWidth} height={svgHeight} fill="#ffffff" />
      {encoded.bars.map((bar, idx) => (
        <rect
          key={idx}
          x={bar.x}
          y={2}
          width={bar.width}
          height={height - 2}
          fill="#000000"
        />
      ))}
      {showText && (
        <text
          x={encoded.totalWidth / 2}
          y={height + fontSize}
          textAnchor="middle"
          fontFamily="monospace"
          fontWeight="700"
          fontSize={fontSize}
          fill="#000000"
          letterSpacing="1"
        >
          {encoded.text}
        </text>
      )}
    </svg>
  );
}
