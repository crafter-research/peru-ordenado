import { expect, test } from "bun:test";
import { gridLayout, LABEL_H, labelWidth, mapLayout } from "@/lib/layout";
import { type Shape, value } from "@/lib/shapes";

const sq = (id: string, size: number, x = 0): Shape => ({
  id,
  name: id,
  dep: "01",
  area: size * size,
  bbox: [x, 0, x + size, size],
  d: "",
});

test("map layout fits the set and keeps one scale", () => {
  const places = mapLayout([sq("a", 10), sq("b", 10, 90)], {
    w: 200,
    h: 100,
    pad: 0,
  });
  expect(places.get("a")?.s).toBe(2);
  expect(places.get("a")?.x).toBe(10);
  expect(places.get("b")?.x).toBe(190);
});

test("grid layout keeps relative size and stays inside the box", () => {
  const order = [
    sq("big", 40),
    ...Array.from({ length: 30 }, (_, i) => sq(`s${i}`, 5)),
  ];
  const box = { w: 400, h: 300, pad: 10 };
  const places = gridLayout(order, box);
  const big = places.get("big");
  const small = places.get("s0");
  expect(big?.s).toBe(small?.s);
  for (const sh of order) {
    const p = places.get(sh.id);
    if (!p) throw new Error(sh.id);
    const half = ((sh.bbox[2] - sh.bbox[0]) * p.s) / 2;
    expect(p.x - half).toBeGreaterThanOrEqual(box.pad - 0.01);
    expect(p.x + half).toBeLessThanOrEqual(box.w - box.pad + 0.01);
    expect(p.y + half).toBeLessThanOrEqual(box.h - box.pad + 0.01);
  }
  expect(big?.y).toBeLessThan(small?.y ?? 0);
});

test("oklch converts to the expected sRGB", async () => {
  const { toRgb } = await import("@/lib/color");
  expect(toRgb("oklch(1 0 0)")).toBe("rgb(255,255,255)");
  expect(toRgb("oklch(0 0 0)")).toBe("rgb(0,0,0)");
  // oklch(0.628 0.2577 29.23) is sRGB red
  expect(toRgb("oklch(0.628 0.2577 29.23)")).toBe("rgb(255,0,0)");
});

test("titles agree in gender with the level", async () => {
  const { selectionTitle } = await import("@/lib/selection");
  expect(
    selectionTitle({ level: "prov", view: "ordenado", metric: "area" }, 196),
  ).toStartWith("196 provincias ordenadas");
  expect(
    selectionTitle({ level: "dist", view: "ordenado", metric: "area" }, 1873),
  ).toStartWith("1,873 distritos ordenados");
});

test("label width without a measurer keeps the OG geometry", () => {
  for (const name of ["Ica", "Barranquita", "Mariscal Ramón Castilla"]) {
    expect(labelWidth(name)).toBe(44);
  }
});

test("label width grows with the measured name and is bounded", () => {
  // 6 px per uppercase character, like the 9.5 px Inter face at this size.
  const measure = (text: string) => text.length * 6;
  expect(labelWidth("Ica", measure)).toBe(44);
  expect(labelWidth("Barranquita", measure)).toBeGreaterThan(44);
  expect(labelWidth("Barranquita", measure)).toBeGreaterThanOrEqual(11 * 6 + 4);
  expect(
    labelWidth("Mariscal Ramón Castilla de la Frontera Norte", measure),
  ).toBe(150);
});

const named = (id: string, name: string, w: number, h = w): Shape => ({
  ...sq(id, 1),
  id,
  name,
  area: w * h,
  bbox: [0, 0, w, h],
});

/** Cell width `gridLayout` uses for a shape in the `all` mode of the districts view. */
const cellOf = (sh: Shape, s: number, measure?: (text: string) => number) => {
  const w = (sh.bbox[2] - sh.bbox[0]) * s;
  return Math.max(w, labelWidth(sh.name, measure));
};

type Rect = { id: string; l: number; r: number; t: number; b: number };

const rectOf = (
  sh: Shape,
  p: { x: number; y: number; s: number; label: boolean },
  measure?: (text: string) => number,
): Rect => {
  const cell = cellOf(sh, p.s, measure);
  const h = (sh.bbox[3] - sh.bbox[1]) * p.s;
  return {
    id: sh.id,
    l: p.x - cell / 2,
    r: p.x + cell / 2,
    t: p.y - h / 2,
    b: p.y + h / 2 + (p.label ? LABEL_H : 0),
  };
};

const expectNoOverlap = (rects: Rect[]) => {
  const eps = 0.01;
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const hit =
        a.l < b.r - eps &&
        b.l < a.r - eps &&
        a.t < b.b - eps &&
        b.t < a.b - eps;
      if (hit) throw new Error(`${a.id} overlaps ${b.id}`);
    }
  }
};

const districts = [
  named("a", "Mariscal Ramón Castilla", 30, 12),
  named("b", "Barranquita", 20, 30),
  named("c", "Raimondi", 12, 8),
  named("d", "Las Piedras", 8, 18),
  named("e", "Trompeteros", 6, 6),
  named("f", "Putumayo", 24, 9),
  named("g", "Yurúa", 10, 22),
];

test("grid layout packs with the measured label width without any 2D overlap", () => {
  const measure = (text: string) => text.length * 6;
  const box = { w: 420, h: 300, pad: 12 };
  const places = gridLayout(districts, box, true, measure);
  const rects = districts.map((sh) => {
    const p = places.get(sh.id);
    if (!p) throw new Error(sh.id);
    return rectOf(sh, p, measure);
  });
  for (const r of rects) {
    expect(r.l).toBeGreaterThanOrEqual(box.pad - 0.01);
    expect(r.r).toBeLessThanOrEqual(box.w - box.pad + 0.01);
    expect(r.t).toBeGreaterThanOrEqual(box.pad - 0.01);
    expect(r.b).toBeLessThanOrEqual(box.h - box.pad + 0.01);
  }
  expectNoOverlap(rects);
  const wide = districts.find((sh) => sh.id === "a");
  if (!wide) throw new Error("missing district");
  const p = places.get("a");
  if (!p) throw new Error("missing place");
  // Non-vacuous: the packed cell really grew past the 44 px minimum, so a layout that ignored
  // the measurer would overlap the neighbour instead of passing this file.
  expect(cellOf(wide, p.s, measure)).toBeGreaterThan(44);
  expect(cellOf(wide, p.s, measure)).toBeLessThanOrEqual(
    Math.max((wide.bbox[2] - wide.bbox[0]) * p.s, 150),
  );
});

test("grid layout matches the arguments the OG image passes", () => {
  // `og.tsx` sorts by the selected metric and calls `gridLayout(order, {w: 640, h: 590, pad: 16})`
  // without `all` and without a measurer, so labels must stay at the 44 px minimum there.
  const box = { w: 640, h: 590, pad: 16 };
  const sorted = [...districts].sort(
    (a, b) => (value(b, "area") ?? -1) - (value(a, "area") ?? -1),
  );
  const places = gridLayout(sorted, box);
  const floor = gridLayout(sorted, box, false, () => 0);
  const rects = sorted.map((sh) => {
    const p = places.get(sh.id);
    if (!p) throw new Error(sh.id);
    expect(floor.get(sh.id)).toEqual(p);
    return rectOf(sh, p);
  });
  for (const r of rects) {
    expect(r.l).toBeGreaterThanOrEqual(box.pad - 0.01);
    expect(r.r).toBeLessThanOrEqual(box.w - box.pad + 0.01);
    expect(r.t).toBeGreaterThanOrEqual(box.pad - 0.01);
    expect(r.b).toBeLessThanOrEqual(box.h - box.pad + 0.01);
  }
  expectNoOverlap(rects);
});
