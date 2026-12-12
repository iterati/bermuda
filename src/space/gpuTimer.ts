// How long the GPU takes to draw a frame, from WebGL timer queries. The answer arrives a frame or two late, so
// begin() and end() wrap the drawing, and done() hands over whatever times have come in since (in seconds). Where
// the browser has no timer queries, available is false and done() stays empty.
export function gpuTimer(gl: WebGL2RenderingContext) {
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
    TIME_ELAPSED_EXT: number
    GPU_DISJOINT_EXT: number
  } | null
  const waiting: WebGLQuery[] = []
  let current: WebGLQuery | null = null
  return {
    available: ext !== null,
    begin() {
      if (!ext || waiting.length > 4) return // the GPU is behind: skip this frame rather than pile up
      current = gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT, current)
    },
    end() {
      if (!ext || !current) return
      gl.endQuery(ext.TIME_ELAPSED_EXT)
      waiting.push(current)
      current = null
    },
    done(): number[] {
      if (!ext) return []
      const out: number[] = []
      // a disjoint (the GPU was interrupted, say by a power change) spoils whatever is waiting
      const spoilt = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean
      while (waiting.length && gl.getQueryParameter(waiting[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = waiting.shift()!
        if (!spoilt) out.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e9)
        gl.deleteQuery(q)
      }
      return out
    },
  }
}
