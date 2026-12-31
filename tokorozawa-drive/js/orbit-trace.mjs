// Scene-agnostic sampler. Call after updating world transforms. No DOM, network, or disk writes.
function numeric(v, name) {
  if (!Number.isFinite(v)) throw new TypeError(name + " must be finite")
  return v
}
function vectors(input, n) {
  return Object.fromEntries(Object.entries(input).map(([key, src]) => {
    const v = typeof src?.toArray === "function" ? src.toArray() : Array.from(src)
    if (v.length !== n) throw new TypeError(key + " has wrong length")
    return [key, v.map(x => numeric(x, key))]
  }))
}

export function makeTrace(metresPerUnit = 1) {
  if (!(numeric(metresPerUnit, "metresPerUnit") > 0)) throw new RangeError("metresPerUnit")
  const frames = []
  return {
    sample({ frame, t, points, rotations = {}, locks = {}, cut = false, dt_ms }) {
      const last = frames[frames.length - 1]
      numeric(t, "t")
      if (!Number.isSafeInteger(frame) || (last && (frame <= last.frame || t <= last.t)))
        throw new RangeError("frame and t must strictly increase")
      if (typeof cut !== "boolean") throw new TypeError("cut must be boolean")
      const pos = vectors(points, 3)
      for (const v of Object.values(pos)) for (let i=0; i<3; i++) v[i] *= metresPerUnit
      const row = { frame, t, points: pos, rotations: vectors(rotations, 4), locks: {}, cut }
      row.locks = Object.fromEntries(Object.entries(locks).map(([name, pair]) => {
        if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] ||
            pair.some(k => typeof k !== 'string' || !Object.hasOwn(pos, k)))
          throw new TypeError("invalid lock " + name)
        return [name, [...pair]]
      }))
      if (dt_ms !== undefined) {
        if (!(numeric(dt_ms, "dt_ms") > 0)) throw new RangeError("dt_ms")
        row.dt_ms = dt_ms
      }
      frames.push(row)
    },
    toJSON: () => ({version: 1, units: "m", frames})
  }
}
