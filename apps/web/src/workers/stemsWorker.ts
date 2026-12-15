interface SeparateRequest {
  type: "separate";
  jobId: string;
  sampleRate: number;
  leftChannel: Float32Array;
  rightChannel: Float32Array;
}

const FFT_SIZE = 2048;
const HOP_SIZE = 512;
const HALF_BINS = FFT_SIZE / 2 + 1;

function createHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  const factor = (2 * Math.PI) / size;
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos(factor * i));
  }
  return win;
}

function buildBitReverseTable(size: number): Uint32Array {
  const bits = Math.log2(size);
  const table = new Uint32Array(size);
  for (let i = 0; i < size; i++) {
    let reversed = 0;
    for (let j = 0; j < bits; j++) {
      if ((i >> j) & 1) {
        reversed |= 1 << (bits - 1 - j);
      }
    }
    table[i] = reversed;
  }
  return table;
}

const BIT_REVERSE = buildBitReverseTable(FFT_SIZE);
const COS_TABLE = new Float32Array(FFT_SIZE / 2);
const SIN_TABLE = new Float32Array(FFT_SIZE / 2);

for (let i = 0; i < FFT_SIZE / 2; i++) {
  const angle = (-2 * Math.PI * i) / FFT_SIZE;
  COS_TABLE[i] = Math.cos(angle);
  SIN_TABLE[i] = Math.sin(angle);
}

function fftInPlace(
  real: Float32Array,
  imag: Float32Array,
  inverse: boolean,
): void {
  const n = FFT_SIZE;
  for (let i = 0; i < n; i++) {
    const rev = BIT_REVERSE[i]!;
    if (i < rev) {
      const tmpR = real[i]!;
      real[i] = real[rev]!;
      real[rev] = tmpR;

      const tmpI = imag[i]!;
      imag[i] = imag[rev]!;
      imag[rev] = tmpI;
    }
  }

  const sign = inverse ? -1 : 1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const idx = k * step;
        const cos = COS_TABLE[idx]!;
        const sin = sign * SIN_TABLE[idx]!;

        const evenIdx = start + k;
        const oddIdx = evenIdx + half;

        const oddR = real[oddIdx]!;
        const oddI = imag[oddIdx]!;

        const tR = oddR * cos - oddI * sin;
        const tI = oddR * sin + oddI * cos;

        real[oddIdx] = real[evenIdx]! - tR;
        imag[oddIdx] = imag[evenIdx]! - tI;
        real[evenIdx] = real[evenIdx]! + tR;
        imag[evenIdx] = imag[evenIdx]! + tI;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      real[i] = real[i]! * invN;
      imag[i] = imag[i]! * invN;
    }
  }
}

function buildVocalBandProfile(sampleRate: number): Float32Array {
  const profile = new Float32Array(HALF_BINS);
  const binHz = sampleRate / FFT_SIZE;

  for (let b = 0; b < HALF_BINS; b++) {
    const freq = b * binHz;
    if (freq < 140) {
      profile[b] = 0.02;
    } else if (freq < 260) {
      profile[b] = 0.25 + ((freq - 140) / 120) * 0.65;
    } else if (freq <= 3800) {
      profile[b] = 1.0;
    } else if (freq <= 6800) {
      profile[b] = 1.0 - ((freq - 3800) / 3000) * 0.68;
    } else {
      profile[b] = 0.14;
    }
  }
  return profile;
}

self.onmessage = (event: MessageEvent<SeparateRequest>) => {
  const data = event.data;
  if (data.type !== "separate") return;

  const { jobId, sampleRate, leftChannel, rightChannel } = data;
  const length = leftChannel.length;
  const hann = createHannWindow(FFT_SIZE);
  const vocalProfile = buildVocalBandProfile(sampleRate);

  const vocalLeft = new Float32Array(length);
  const vocalRight = new Float32Array(length);
  const instLeft = new Float32Array(length);
  const instRight = new Float32Array(length);
  const normBuffer = new Float32Array(length);

  const realL = new Float32Array(FFT_SIZE);
  const imagL = new Float32Array(FFT_SIZE);
  const realR = new Float32Array(FFT_SIZE);
  const imagR = new Float32Array(FFT_SIZE);

  const vRealL = new Float32Array(FFT_SIZE);
  const vImagL = new Float32Array(FFT_SIZE);
  const vRealR = new Float32Array(FFT_SIZE);
  const vImagR = new Float32Array(FFT_SIZE);

  const iRealL = new Float32Array(FFT_SIZE);
  const iImagL = new Float32Array(FFT_SIZE);
  const iRealR = new Float32Array(FFT_SIZE);
  const iImagR = new Float32Array(FFT_SIZE);

  const prevMag = new Float32Array(HALF_BINS);
  const totalFrames = Math.max(
    1,
    Math.ceil((length - FFT_SIZE) / HOP_SIZE) + 1,
  );
  let frameIndex = 0;
  let lastReportedPercent = -1;

  for (let offset = 0; offset < length; offset += HOP_SIZE) {
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = offset + i;
      const w = hann[i]!;
      realL[i] = idx < length ? (leftChannel[idx] ?? 0) * w : 0;
      imagL[i] = 0;
      realR[i] = idx < length ? (rightChannel[idx] ?? 0) * w : 0;
      imagR[i] = 0;
    }

    fftInPlace(realL, imagL, false);
    fftInPlace(realR, imagR, false);

    let frameFlux = 0;
    let frameEnergy = 1e-8;
    for (let b = 4; b < HALF_BINS; b++) {
      const magL = Math.hypot(realL[b]!, imagL[b]!);
      const magR = Math.hypot(realR[b]!, imagR[b]!);
      const avgMag = 0.5 * (magL + magR);
      const diff = Math.max(0, avgMag - prevMag[b]!);
      frameFlux += diff;
      frameEnergy += avgMag;
      prevMag[b] = avgMag;
    }

    const transientRatio = Math.min(1, frameFlux / frameEnergy);
    const percussiveDamping =
      transientRatio > 0.42
        ? Math.max(0.22, 1 - (transientRatio - 0.42) * 1.45)
        : 1;

    for (let b = 0; b < HALF_BINS; b++) {
      const rL = realL[b]!;
      const imL = imagL[b]!;
      const rR = realR[b]!;
      const imR = imagR[b]!;

      const midR = 0.5 * (rL + rR);
      const midI = 0.5 * (imL + imR);
      const sideR = 0.5 * (rL - rR);
      const sideI = 0.5 * (imL - imR);

      const midPow = midR * midR + midI * midI;
      const sidePow = sideR * sideR + sideI * sideI;
      const centerCoherence = midPow / (midPow + sidePow * 1.85 + 1e-12);

      const bandWeight = vocalProfile[b]!;
      const rawMask =
        Math.pow(centerCoherence, 1.35) * bandWeight * percussiveDamping;
      const vocalMask = Math.max(0, Math.min(0.98, rawMask));
      const instMask = 1 - vocalMask;

      vRealL[b] = rL * vocalMask;
      vImagL[b] = imL * vocalMask;
      vRealR[b] = rR * vocalMask;
      vImagR[b] = imR * vocalMask;

      iRealL[b] = rL * instMask;
      iImagL[b] = imL * instMask;
      iRealR[b] = rR * instMask;
      iImagR[b] = imR * instMask;

      if (b > 0 && b < FFT_SIZE / 2) {
        const mirror = FFT_SIZE - b;
        vRealL[mirror] = vRealL[b]!;
        vImagL[mirror] = -vImagL[b]!;
        vRealR[mirror] = vRealR[b]!;
        vImagR[mirror] = -vImagR[b]!;

        iRealL[mirror] = iRealL[b]!;
        iImagL[mirror] = -iImagL[b]!;
        iRealR[mirror] = iRealR[b]!;
        iImagR[mirror] = -iImagR[b]!;
      }
    }

    fftInPlace(vRealL, vImagL, true);
    fftInPlace(vRealR, vImagR, true);
    fftInPlace(iRealL, iImagL, true);
    fftInPlace(iRealR, iImagR, true);

    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = offset + i;
      if (idx >= length) break;
      const w = hann[i]!;
      vocalLeft[idx] = vocalLeft[idx]! + vRealL[i]! * w;
      vocalRight[idx] = vocalRight[idx]! + vRealR[i]! * w;
      instLeft[idx] = instLeft[idx]! + iRealL[i]! * w;
      instRight[idx] = instRight[idx]! + iRealR[i]! * w;
      normBuffer[idx] = normBuffer[idx]! + w * w;
    }

    frameIndex++;
    const percent = Math.min(99, Math.floor((frameIndex / totalFrames) * 100));
    if (percent !== lastReportedPercent && percent % 4 === 0) {
      lastReportedPercent = percent;
      self.postMessage({ type: "progress", jobId, progress: percent });
    }
  }

  for (let i = 0; i < length; i++) {
    const norm = Math.max(1e-6, normBuffer[i]!);
    vocalLeft[i] = vocalLeft[i]! / norm;
    vocalRight[i] = vocalRight[i]! / norm;
    instLeft[i] = instLeft[i]! / norm;
    instRight[i] = instRight[i]! / norm;
  }

  self.postMessage(
    {
      type: "complete",
      jobId,
      vocalLeft,
      vocalRight,
      instLeft,
      instRight,
    },
    [
      vocalLeft.buffer,
      vocalRight.buffer,
      instLeft.buffer,
      instRight.buffer,
    ] as unknown as Transferable[],
  );
};
