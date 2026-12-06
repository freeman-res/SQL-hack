import { useRef, useState } from "react";
import type { Geometry, MapFeature } from "../api/featureTypes";
import { geometryPolygons } from "../utils/featureHelpers";
import { useApi } from "../api/useApi";

type Point = number[];
type View = { x: number; y: number; width: number; height: number };
function extent(points: Point[]): View | null {
  if (!points.length) return null;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const width = Math.max(.002, Math.max(...xs) - Math.min(...xs)) * 1.4;
  const height = Math.max(.002, Math.max(...ys) - Math.min(...ys), width / 2) * 1.4;
  return { x, y, width: Math.max(width, height * 2), height };
}
export default function BoundaryEditor({ fieldId, boundary, source: initialSource, features, onSaved, onCancel }: {
  fieldId: number; boundary: Geometry | null; source: string; features: MapFeature[];
  onSaved: () => void; onCancel: () => void;
}) {
  const api = useApi();
  const initial = boundary?.type === "Polygon" ? boundary.coordinates.map(r => r.slice(0, -1)) : [[]];
  const [rings, setRings] = useState<Point[][]>(initial);
  const [undo, setUndo] = useState<Point[][][]>([]);
  const [ring, setRing] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<View | null>(() => extent([
    ...initial.flat(), ...features.flatMap(f => f.geometry ? geometryPolygons(f.geometry).flat(2) : []),
  ]));
  const [longitude, setLongitude] = useState("");
  const [latitude, setLatitude] = useState("");
  const [source, setSource] = useState(initialSource);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);
  const project = ([x, y]: Point) => view ? [(x - view.x) / view.width * 800 + 400, 200 - (y - view.y) / view.height * 400] : [0, 0];
  const unproject = (clientX: number, clientY: number) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix || !view) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return [Math.max(-180, Math.min(180, view.x + (p.x - 400) / 800 * view.width)),
      Math.max(-90, Math.min(90, view.y - (p.y - 200) / 400 * view.height))];
  };
  function change(next: Point[][]) { setUndo(old => [...old.slice(-49), rings]); setRings(next); }
  function move(index: number, point: Point) { setRings(old => old.map((r, i) => i === ring ? r.map((p, j) => j === index ? point : p) : r)); }
  function zoom(factor: number) { setView(old => old ? { ...old, width: Math.min(360, Math.max(.00001, old.width * factor)), height: Math.min(180, Math.max(.000005, old.height * factor)) } : old); }
  async function save() {
    if (!api.write || rings.some(r => r.length < 3) || !source.trim()) return;
    setBusy(true); setError("");
    try {
      await api.write(`/fields/${fieldId}/boundary`, "PUT", {
        geometry: { type: "Polygon", coordinates: rings.map(r => [...r, r[0]]) }, source: source.trim(),
      });
      onSaved();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Не удалось сохранить границу"); }
    finally { setBusy(false); }
  }
  return <section className="features-panel" aria-label="Редактор границы">
    <h3>Редактор границы поля</h3>
    <p>Нажмите на карту, чтобы добавить вершину. Перетащите вершину для изменения границы; стрелки перемещают выбранную вершину. Сохранение проверяет пересечения.</p>
    <p>Координатная карта WGS 84: контуры снимков служат ориентиром. Спутниковая подложка не подключена.</p>
    {error && <p role="alert">{error}</p>}
    {!view && <div className="features-form">
      <p>Нет границы или снимков с координатами. Укажите центр участка, чтобы начать рисование.</p>
      <label>Долгота центра <input type="number" min="-180" max="180" step="any" value={longitude} onChange={e => setLongitude(e.target.value)} /></label>
      <label>Широта центра <input type="number" min="-90" max="90" step="any" value={latitude} onChange={e => setLatitude(e.target.value)} /></label>
      <button className="features-button" type="button" disabled={!longitude || !latitude || Math.abs(Number(longitude)) > 180 || Math.abs(Number(latitude)) > 90}
        onClick={() => setView({ x: Number(longitude), y: Number(latitude), width: .02, height: .01 })}>Открыть участок</button>
    </div>}
    {view && <>
      <div className="features-actions">
        <button className="features-button" type="button" onClick={() => zoom(.7)}>Приблизить редактор</button>
        <button className="features-button" type="button" onClick={() => zoom(1.4)}>Отдалить редактор</button>
        {([[-1,0,"Запад"],[1,0,"Восток"],[0,1,"Север"],[0,-1,"Юг"]] as const).map(([dx,dy,label]) =>
          <button className="features-button" type="button" key={label} onClick={() => setView({ ...view, x: Math.max(-180,Math.min(180,view.x+dx*view.width/4)), y: Math.max(-90,Math.min(90,view.y+dy*view.height/4)) })}>{label}</button>)}
      </div>
      <p>Центр: {view.y.toFixed(6)}, {view.x.toFixed(6)} · вершин: {rings[ring].length}</p>
      {rings.length > 1 && <label>Контур <select value={ring} onChange={e => { setRing(Number(e.target.value)); setSelected(null); }}>
        {rings.map((_, i) => <option key={i} value={i}>{i ? `Внутренний контур ${i}` : "Внешний контур"}</option>)}
      </select></label>}
      <svg ref={svg} viewBox="0 0 800 400" className="features-map__svg" style={{ touchAction: "none" }} role="group" aria-label="Карта редактирования границы"
        onPointerDown={e => {
          if (busy || e.button !== 0 || dragging.current !== null) return;
          const p = unproject(e.clientX, e.clientY);
          if (p) { change(rings.map((r, i) => i === ring ? [...r, p] : r)); setSelected(rings[ring].length); }
        }}
        onPointerMove={e => { if (dragging.current !== null && !busy) { const p = unproject(e.clientX, e.clientY); if (p) move(dragging.current, p); } }}
        onPointerUp={() => { dragging.current = null; }} onPointerCancel={() => { dragging.current = null; }}>
        <rect width="800" height="400" fill="#eef4ef" />
        {features.filter(f => f.layer !== "boundary").flatMap(f => f.geometry ? geometryPolygons(f.geometry).map((poly, i) =>
          <path key={`${f.id}:${i}`} pointerEvents="none" d={poly.map(r => r.map((p,j) => `${j ? "L" : "M"}${project(p).join(" ")}`).join(" ")+"Z").join(" ")} fill={f.color} fillOpacity=".12" stroke={f.color} fillRule="evenodd" />) : [])}
        <path pointerEvents="none" d={rings.map(r => r.map((p,i) => `${i ? "L" : "M"}${project(p).join(" ")}`).join(" ")+(r.length > 2 ? "Z" : "")).join(" ")} fill="#478567" fillOpacity=".25" stroke="#236343" strokeWidth="2" fillRule="evenodd" />
        {rings[ring].map((p, i) => <circle key={i} cx={project(p)[0]} cy={project(p)[1]} r="7" fill={selected === i ? "#e4a126" : "#236343"} stroke="white" tabIndex={0} role="button" aria-label={`Вершина ${i+1}`}
          onPointerDown={e => { e.stopPropagation(); if (busy) return; setSelected(i); setUndo(old => [...old.slice(-49), rings]); dragging.current = i; e.currentTarget.setPointerCapture(e.pointerId); }}
          onKeyDown={e => {
            if (busy || !["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)) return;
            e.preventDefault(); setSelected(i);
            const next = [Math.max(-180,Math.min(180,p[0]+(e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0)*view.width/800)), Math.max(-90,Math.min(90,p[1]+(e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0)*view.height/400))];
            change(rings.map((r,j) => j === ring ? r.map((v,k) => k === i ? next : v) : r));
          }} />)}
      </svg>
    </>}
    <div className="features-actions">
      <button className="features-button" type="button" disabled={busy || selected === null} onClick={() => { change(rings.map((r,i) => i === ring ? r.filter((_,j) => j !== selected) : r)); setSelected(null); }}>Удалить вершину</button>
      <button className="features-button" type="button" disabled={busy || !undo.length} onClick={() => { setRings(undo[undo.length-1]); setUndo(undo.slice(0,-1)); setSelected(null); }}>Отменить правку</button>
    </div>
    <label>Источник границы <input maxLength={255} value={source} onChange={e => setSource(e.target.value)} disabled={busy} /></label>
    <button className="features-button" type="button" disabled={busy || !source.trim() || rings.some(r => r.length < 3)} onClick={() => void save()}>Сохранить границу</button>
    <button className="features-button" type="button" disabled={busy} onClick={onCancel}>Отменить редактирование</button>
  </section>;
}
