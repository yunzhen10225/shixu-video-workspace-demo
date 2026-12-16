// Small, equally sized RGBA samples. Pixel change captures composition changes;
// a coarse color histogram discounts movement within the same scene.
export function frameDifference(previous, current) {
  const length = previous.length;
  if (!length || length % 4 || current.length !== length) {
    throw new RangeError('请使用尺寸相同的两帧 RGBA 图像。');
  }
  const bins = new Int32Array(3 * 16);
  let difference = 0;
  for (let i = 0; i < length; i += 4) {
    for (let channel = 0; channel < 3; channel++) {
      const a = previous[i + channel], b = current[i + channel];
      difference += Math.abs(a - b);
      bins[16 * channel + (a >> 4)]++;
      bins[16 * channel + (b >> 4)]--;
    }
  }
  const size = length / 4 * 3;
  let distance = 0;
  for (const count of bins) distance += Math.abs(count);
  const colorChange = distance / (2 * size);
  return (difference / (255 * size)) * (0.6 + 0.4 * colorChange);
}

const MIN_SHOT = 0.4;
const FLOOR = 0.12;

// Two similarly strong transitions one sample apart are usually a flash.
// With scalar differences alone they can also be an extremely brief insert.
function flash(a, b) {
  return a && b && b.time - a.time <= 0.24 &&
    Math.min(a.diff, b.diff) >= 0.8 * Math.max(a.diff, b.diff);
}

export function detectCuts(samples, duration) {
  if (!Number.isFinite(duration) || duration < MIN_SHOT * 2) return [];
  const peaks = [];
  for (let i = 1; i < samples.length; i++) {
    const frame = samples[i];
    const {time, diff} = frame;
    if (!Number.isFinite(time) || !Number.isFinite(diff) || diff < FLOOR ||
        time < MIN_SHOT || time > duration - MIN_SHOT) continue;
    if (flash(samples[i - 1], frame) || flash(frame, samples[i + 1])) continue;

    // Exclude the synthetic zero at time 0. The median resists isolated cuts
    // while adapting to handheld footage or a sustained camera move.
    const neighborhood = [];
    const end = Math.min(samples.length - 1, i + 5);
    for (let j = Math.max(1, i - 5); j <= end; j++) {
      if (j !== i) neighborhood.push(samples[j].diff);
    }
    neighborhood.sort((a, b) => a - b);
    const baseline = neighborhood[Math.floor(neighborhood.length / 2)] ?? 0;
    if (diff >= baseline * 2.2 + 0.025) peaks.push(frame);
  }
  const cuts = [];
  for (const peak of peaks) {
    const last = cuts.at(-1);
    if (!last || peak.time - last.time >= MIN_SHOT) cuts.push(peak);
    else if (peak.diff > last.diff) cuts[cuts.length - 1] = peak;
  }
  return cuts.map(cut => cut.time);
}
