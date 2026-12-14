// The browser samples animation callbacks, not GPU presentation events.
// Include the first wait and all stalls in throughput. Empty windows have no rate.
export function frameStatistics(intervals) {
  const sorted = intervals.filter(ms => Number.isFinite(ms) && ms > 0).sort((a,b) => a-b);
  const frames = sorted.length;
  const elapsedMs = sorted.reduce((sum, ms) => sum + ms, 0);
  const at = p => frames ? +sorted[Math.ceil(p*frames)-1].toFixed(1) : null;
  // Reciprocal of the mean duration of the slowest one percent of frames.
  const slowest=sorted.slice(-Math.ceil(frames/100));
  return {
    frames,
    fps: frames ? +(1000 * frames / elapsedMs).toFixed(2) : null,
    minimumFps: frames ? +(1000 / sorted.at(-1)).toFixed(2) : null,
    onePercentLowFps: frames ? +(1000 * slowest.length / slowest.reduce((a,b)=>a+b,0)).toFixed(2) : null,
    elapsedMs: +elapsedMs.toFixed(1),
    medianFrameMs: at(.5), p95FrameMs: at(.95), p99FrameMs: at(.99), worstFrameMs: at(1),
    stallsAtLeastMs: Object.fromEntries([50,100,250,1000].map(limit =>
      [limit, sorted.filter(ms => ms >= limit).length])),
  };
}
