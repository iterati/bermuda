import { describe, expect, it } from 'vitest'
import {
  apply,
  C,
  cornersOf,
  distance,
  form,
  homeFrame,
  homeOf,
  IDENTITY,
  inverse,
  linesOf,
  look,
  move,
  multiply,
  O,
  S,
  SPACES,
  START,
  tidy,
  toEdge,
  type Frame,
  type K,
  type Mat4,
  type Space,
  type Vec4,
} from './curved'

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const near = (a: Vec4, b: Vec4, eps = 1e-7) => a.every((x, i) => Math.abs(x - b[i]) < eps)
const inside = (s: Space, x: Vec4, eps = 1e-9) => s.faces.every((f) => form(x, f.normal, s.k) >= -eps)

// a random point of the room: a random point near O, brought home
function somewhere(s: Space, r: () => number): Vec4 {
  const v = [r() - 0.5, r() - 0.5, r() - 0.5]
  const len = Math.hypot(...v)
  const t = r() * s.inradius * 1.5
  const c = s.k === 1 ? Math.cos(t) : Math.cosh(t)
  const sn = s.k === 1 ? Math.sin(t) : Math.sinh(t)
  const x: Vec4 = [(sn * v[0]) / len, (sn * v[1]) / len, (sn * v[2]) / len, c]
  return apply(homeOf(s, x), x)
}

// The group the glues make, element by element, as far as distance `reach` from O (or all of it, when it's finite)
function group(s: Space, reach: number, cap = 3000): Mat4[] {
  const probe: Vec4 = (() => {
    const x: Vec4 = [0.031, 0.017, 0.023, 0]
    x[3] = Math.sqrt(1 - s.k * (x[0] ** 2 + x[1] ** 2 + x[2] ** 2) * 1) // on the model, near O
    if (s.k === -1) x[3] = Math.sqrt(1 + x[0] ** 2 + x[1] ** 2 + x[2] ** 2)
    return x
  })()
  const key = (m: Mat4) =>
    apply(m, probe)
      .map((x) => x.toFixed(5))
      .join(',')
  const seen = new Map<string, Mat4>([[key(IDENTITY), IDENTITY]])
  let frontier = [IDENTITY]
  while (frontier.length && seen.size < cap) {
    const next: Mat4[] = []
    for (const m of frontier)
      for (const f of s.faces) {
        const g = multiply(inverse(f.glue, s.k), m)
        if (distance(O, apply(g, O), s.k) > reach) continue
        const k = key(g)
        if (seen.has(k)) continue
        seen.set(k, g)
        next.push(g)
      }
    frontier = next
  }
  return [...seen.values()]
}

const byId = (id: string) => SPACES.find((s) => s.id === id)!

describe('the dodecahedral spaces', () => {
  it('make the Poincaré room a tenth of π deep', () => {
    expect(byId('poincare').inradius).toBeCloseTo(Math.PI / 10, 12)
  })

  for (const s of SPACES) {
    describe(s.name, () => {
      const corners = cornersOf(s.inradius, s.k)

      it('glues with motions of the space', () => {
        const J = (i: number) => (i === 3 ? s.k : 1)
        for (const f of s.faces) {
          // mᵀ J m = J
          for (let a = 0; a < 4; a++)
            for (let b = 0; b < 4; b++) {
              let sum = 0
              for (let i = 0; i < 4; i++) sum += f.glue[a * 4 + i] * J(i) * f.glue[b * 4 + i]
              expect(sum).toBeCloseTo(a === b ? J(a) : 0, 10)
            }
          expect(form(f.normal, f.normal, s.k)).toBeCloseTo(1, 12)
          expect(form(O, f.normal, s.k)).toBeGreaterThan(0)
        }
      })

      it('has twenty corners, each on three faces and inside the rest', () => {
        expect(corners).toHaveLength(20)
        for (const c of corners) {
          expect(form(c.at, c.at, s.k)).toBeCloseTo(s.k, 10)
          c.faces.forEach((i) => expect(form(c.at, s.faces[i].normal, s.k)).toBeCloseTo(0, 10))
          expect(inside(s, c.at)).toBe(true)
        }
      })

      it('has thirty edges, through the corners, all as far from the centre', () => {
        expect(s.edges).toHaveLength(30)
        const at = (x: Vec4, e: (typeof s.edges)[number]) =>
          toEdge(form(x, s.faces[e.faces[0]].normal, s.k), form(x, s.faces[e.faces[1]].normal, s.k), e.cos, s.k)
        for (const c of corners) {
          const mine = s.edges.filter((e) => e.faces.every((f) => c.faces.includes(f)))
          expect(mine).toHaveLength(3)
          mine.forEach((e) => expect(at(c.at, e)).toBeCloseTo(0, 7))
        }
        const fromO = s.edges.map((e) => at(O, e))
        fromO.forEach((d) => expect(d).toBeCloseTo(fromO[0], 10))
        expect(fromO[0]).toBeGreaterThan(s.inradius)
      })

      it('glues each face onto its partner, corner onto corner', () => {
        s.faces.forEach((f, i) => {
          const mine = corners.filter((c) => c.faces.includes(i))
          const theirs = corners.filter((c) => c.faces.includes(f.partner))
          expect(mine).toHaveLength(5)
          for (const c of mine) {
            const moved = apply(f.glue, c.at)
            expect(theirs.some((t) => near(t.at, moved))).toBe(true)
          }
        })
      })

      it('puts each face halfway between the room and its neighbour', () => {
        s.faces.forEach((f, i) => {
          const neighbour = apply(inverse(f.glue, s.k), O)
          expect(distance(O, neighbour, s.k)).toBeCloseTo(2 * s.inradius, 10)
          for (const c of corners.filter((c) => c.faces.includes(i)))
            expect(distance(c.at, O, s.k)).toBeCloseTo(distance(c.at, neighbour, s.k), 10)
        })
      })

      it('makes a group with no copy nearer than the twelve neighbours', () => {
        // A wrong twist would make a group whose copies of the room overlap: some element would carry O much
        // closer to itself than the neighbours are.
        const g = group(s, s.k === 1 ? 10 : 3.2 * s.inradius)
        const d = g.map((m) => distance(O, apply(m, O), s.k)).filter((x) => x > 1e-9)
        expect(Math.min(...d)).toBeCloseTo(2 * s.inradius, 9)
        expect(d.filter((x) => Math.abs(x - 2 * s.inradius) < 1e-9)).toHaveLength(12)
        if (s.id === 'poincare') expect(g).toHaveLength(120) // the binary icosahedral group
        if (!s.mirrored) {
          // a manifold: no motion but the identity fixes any point
          const r = rng(7)
          for (let i = 0; i < 40; i++) {
            const x = somewhere(s, r)
            for (const m of g) {
              if (m === IDENTITY) continue
              expect(distance(x, apply(m, x), s.k)).toBeGreaterThan(0.05)
            }
          }
        }
      })

      it('brings any point home into the room', () => {
        const r = rng(3)
        for (let i = 0; i < 300; i++) {
          const x = somewhere(s, r)
          expect(inside(s, x, 1e-9)).toBe(true)
        }
      })

      it('brings the camera home without changing the view', () => {
        const r = rng(11)
        const ahead = (f: Frame, t: number) => {
          const p = move(f, 'forward', t, s.k).pos
          return apply(homeOf(s, p), p)
        }
        for (let i = 0; i < 100; i++) {
          let f: Frame = look(START, r() * 6, r() - 0.5)
          f = move(f, 'forward', r() * 3, s.k)
          f = move(f, 'right', r() - 0.5, s.k)
          const back = homeFrame(s, f)
          expect(inside(s, back.pos, 1e-9)).toBe(true)
          for (const v of [back.right, back.up, back.forward]) {
            expect(form(v, v, s.k)).toBeCloseTo(1, 9)
            expect(form(v, back.pos, s.k)).toBeCloseTo(0, 9)
          }
          for (const t of [0.05, 0.4, 1.3]) {
            const a = ahead(f, t)
            if (s.faces.some((face) => Math.abs(form(a, face.normal, s.k)) < 1e-6)) continue // on a wall: a tie
            expect(near(a, ahead(back, t), 1e-6)).toBe(true)
          }
        }
      })
    })
  }

  it('moves along geodesics and, tidied, keeps the frame orthonormal', () => {
    for (const k of [1, -1] as K[]) {
      let f = START
      for (let i = 0; i < 50; i++) f = tidy(look(move(f, 'forward', 0.3, k), 0.2, 0.1), k) // as the page does each frame
      // 15 units out in hyperbolic space the numbers run to millions, so only 7 places (the page comes home first)
      expect(form(f.pos, f.pos, k)).toBeCloseTo(k, 7)
      const axes = [f.right, f.up, f.forward]
      axes.forEach((a, i) => axes.forEach((b, j) => expect(form(a, b, k)).toBeCloseTo(i === j ? 1 : 0, 7)))
      expect(distance(START.pos, move(START, 'forward', 0.7, k).pos, k)).toBeCloseTo(0.7, 12)
    }
  })
})

const add4 = (a: number[], b: number[]) => a.map((x, i) => x + b[i]) as [number, number, number, number]
const scale4 = (a: number[], s: number) => a.map((x) => x * s)

describe('the room as lines', () => {
  it('has six pillars and thirty edges, each a true line of the space, lying on the room', () => {
    for (const s of SPACES) {
      const lines = linesOf(s)
      expect(lines.filter((l) => l.axis >= 0)).toHaveLength(6)
      expect(
        lines.filter((l) => l.axis < 0),
        s.id,
      ).toHaveLength(30)
      for (const l of lines) {
        expect(form(l.a, l.a, s.k)).toBeCloseTo(s.k, 9)
        expect(form(l.u, l.u, s.k)).toBeCloseTo(1, 9)
        expect(form(l.a, l.u, s.k)).toBeCloseTo(0, 9)
        // its ends and middle are in the room (on its surface or inside)
        for (const t of [l.lo, l.hi, (l.lo + l.hi) / 2]) {
          const x = add4(scale4(l.a, C(t, s.k)), scale4(l.u, S(t, s.k)))
          for (const f of s.faces) expect(form(x, f.normal, s.k), s.id).toBeGreaterThan(-1e-9)
        }
        // an edge runs between two corners: its far end is on two faces
        if (l.axis < 0) {
          const x = add4(scale4(l.a, C(l.hi, s.k)), scale4(l.u, S(l.hi, s.k)))
          expect(s.faces.filter((f) => Math.abs(form(x, f.normal, s.k)) < 1e-9).length).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
})
