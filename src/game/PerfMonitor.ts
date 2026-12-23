export interface PerfCounterSummary {
  avgMs: number;
  maxMs: number;
  lastMs: number;
  calls: number;
}

export interface PerfSnapshot {
  enabled: boolean;
  frameCount: number;
  avgFrameMs: number;
  maxFrameMs: number;
  lastFrameMs: number;
  raycastsLastFrame: number;
  raycastCandidatesLastFrame: number;
  raycastTotalTargetsLastFrame: number;
  errorCount: number;
  timings: Record<string, PerfCounterSummary>;
  counts: Record<string, number>;
}

const SAMPLE_WINDOW = 120;
const SLOW_FRAME_WARN_MS = 50;
const WARN_COOLDOWN_MS = 3000;

interface MetricBucket {
  samples: Float64Array;
  index: number;
  count: number;
  maxMs: number;
  lastMs: number;
  calls: number;
}

function createBucket(): MetricBucket {
  return {
    samples: new Float64Array(SAMPLE_WINDOW),
    index: 0,
    count: 0,
    maxMs: 0,
    lastMs: 0,
    calls: 0,
  };
}

function detectDevEnabled(): boolean {
  const g = globalThis as { __EMBERFALL_PERF__?: boolean };
  if (typeof g.__EMBERFALL_PERF__ === 'boolean') return g.__EMBERFALL_PERF__;
  try {
    return Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV);
  } catch {
    return false;
  }
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Lightweight, zero-dependency dev-only performance monitor.
 * Keeps bounded circular buffers (no heap growth) and rate-limits warnings.
 */
export class PerfMonitor {
  public enabled: boolean;
  private frameBucket = createBucket();
  private frameCount = 0;
  private errorCount = 0;
  private lastWarnMs = -WARN_COOLDOWN_MS;
  private raycastsThisFrame = 0;
  private raycastCandidatesThisFrame = 0;
  private raycastTotalTargetsThisFrame = 0;
  private raycastsLastFrame = 0;
  private raycastCandidatesLastFrame = 0;
  private raycastTotalTargetsLastFrame = 0;
  private buckets = new Map<string, MetricBucket>();
  private counts: Record<string, number> = {};

  constructor(enabled = detectDevEnabled()) {
    this.enabled = enabled;
  }

  public startTimer(): number {
    return this.enabled ? nowMs() : 0;
  }

  public endTimer(name: string, startMs: number): number {
    if (!this.enabled) return 0;
    const elapsed = Math.max(0, nowMs() - startMs);
    this.record(name, elapsed);
    return elapsed;
  }

  public record(name: string, durationMs: number): void {
    if (!this.enabled) return;
    let bucket = this.buckets.get(name);
    if (!bucket) {
      bucket = createBucket();
      this.buckets.set(name, bucket);
    }
    bucket.samples[bucket.index] = durationMs;
    bucket.index = (bucket.index + 1) % SAMPLE_WINDOW;
    if (bucket.count < SAMPLE_WINDOW) bucket.count += 1;
    bucket.lastMs = durationMs;
    if (durationMs > bucket.maxMs) bucket.maxMs = durationMs;
    bucket.calls += 1;
  }

  public recordRaycast(candidateCount: number, totalTargets: number): void {
    if (!this.enabled) return;
    this.raycastsThisFrame += 1;
    this.raycastCandidatesThisFrame += candidateCount;
    this.raycastTotalTargetsThisFrame += totalTargets;
  }

  public setCount(name: string, value: number): void {
    if (!this.enabled) return;
    this.counts[name] = value;
  }

  public recordError(): void {
    this.errorCount += 1;
  }

  public endFrame(frameDurationMs: number): void {
    this.frameCount += 1;
    if (!this.enabled) return;

    this.frameBucket.samples[this.frameBucket.index] = frameDurationMs;
    this.frameBucket.index = (this.frameBucket.index + 1) % SAMPLE_WINDOW;
    if (this.frameBucket.count < SAMPLE_WINDOW) this.frameBucket.count += 1;
    this.frameBucket.lastMs = frameDurationMs;
    if (frameDurationMs > this.frameBucket.maxMs) this.frameBucket.maxMs = frameDurationMs;
    this.frameBucket.calls += 1;

    this.raycastsLastFrame = this.raycastsThisFrame;
    this.raycastCandidatesLastFrame = this.raycastCandidatesThisFrame;
    this.raycastTotalTargetsLastFrame = this.raycastTotalTargetsThisFrame;
    this.raycastsThisFrame = 0;
    this.raycastCandidatesThisFrame = 0;
    this.raycastTotalTargetsThisFrame = 0;

    if (frameDurationMs >= SLOW_FRAME_WARN_MS) {
      const t = nowMs();
      if (t - this.lastWarnMs >= WARN_COOLDOWN_MS) {
        this.lastWarnMs = t;
        console.warn(
          `[EmberfallPerf] Slow frame: ${frameDurationMs.toFixed(1)}ms | raycasts=${this.raycastsLastFrame} (${this.raycastCandidatesLastFrame}/${this.raycastTotalTargetsLastFrame} targets)`,
          this.counts
        );
      }
    }
  }

  private summarize(bucket: MetricBucket): PerfCounterSummary {
    let sum = 0;
    for (let i = 0; i < bucket.count; i++) sum += bucket.samples[i];
    return {
      avgMs: bucket.count > 0 ? Number((sum / bucket.count).toFixed(3)) : 0,
      maxMs: Number(bucket.maxMs.toFixed(3)),
      lastMs: Number(bucket.lastMs.toFixed(3)),
      calls: bucket.calls,
    };
  }

  public snapshot(): PerfSnapshot {
    const frame = this.summarize(this.frameBucket);
    const timings: Record<string, PerfCounterSummary> = {};
    for (const [key, bucket] of this.buckets) {
      timings[key] = this.summarize(bucket);
    }
    return {
      enabled: this.enabled,
      frameCount: this.frameCount,
      avgFrameMs: frame.avgMs,
      maxFrameMs: frame.maxMs,
      lastFrameMs: frame.lastMs,
      raycastsLastFrame: this.raycastsLastFrame,
      raycastCandidatesLastFrame: this.raycastCandidatesLastFrame,
      raycastTotalTargetsLastFrame: this.raycastTotalTargetsLastFrame,
      errorCount: this.errorCount,
      timings,
      counts: { ...this.counts },
    };
  }

  public reset(): void {
    this.frameBucket = createBucket();
    this.frameCount = 0;
    this.errorCount = 0;
    this.raycastsThisFrame = 0;
    this.raycastCandidatesThisFrame = 0;
    this.raycastTotalTargetsThisFrame = 0;
    this.raycastsLastFrame = 0;
    this.raycastCandidatesLastFrame = 0;
    this.raycastTotalTargetsLastFrame = 0;
    this.buckets.clear();
    this.counts = {};
  }
}

export const perfMonitor = new PerfMonitor();
