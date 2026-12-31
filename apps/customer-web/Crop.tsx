import { t } from "../../packages/ui/locale";
import { useEffect, useRef, useState } from "react";
import { full, detect } from "../../packages/document-processing";
export default function Crop({ file, update }) {
  const [zoom, z] = useState(1),
    ref = useRef<HTMLCanvasElement>(null);
  const c = file.src;
  useEffect(() => {
    ref.current?.getContext("2d")?.drawImage(c, 0, 0);
  }, [c]);
  return (
    <div>
      <p>
        {file.detected
          ? "Edges detected. Check all four corners."
          : "Drag the corners to match the document edges."}
      </p>
      <div className="overflow-auto max-h-96 p-4">
        <div className="relative" style={{ width: zoom * 100 + "%" }}>
          <canvas
            className="w-full"
            ref={ref}
            width={c.width}
            height={c.height}
          />
          {file.points.map(([x, y], i) => (
            <button
              key={i}
              aria-label={"Corner " + (i + 1)}
              className="handle"
              style={{
                left: (x / c.width) * 100 + "%",
                top: (y / c.height) * 100 + "%",
              }}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                const r = ref.current!.getBoundingClientRect(),
                  clamp = (v) => Math.max(0, Math.min(1, v));
                const points = [...file.points];
                points[i] = [
                  clamp((e.clientX - r.left) / r.width) * c.width,
                  clamp((e.clientY - r.top) / r.height) * c.height,
                ];
                update({ points, detected: false });
              }}
            />
          ))}
        </div>
      </div>
      <div className="row">
        <input
          aria-label="Zoom"
          type="range"
          min="1"
          max="3"
          step=".1"
          value={zoom}
          onChange={(e) => z(+e.target.value)}
        />
        <button
          onClick={() => {
            update({ points: full(c), angle: 0, detected: false });
            z(1);
          }}
        >
          {t("Reset")}
        </button>
        <button
          onClick={async () => {
            const points = await detect(c);
            update({ points: points || full(c), detected: !!points });
          }}
        >
          {t("Find edges")}
        </button>
      </div>
    </div>
  );
}
