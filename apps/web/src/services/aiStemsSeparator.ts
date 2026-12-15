export interface SeparatedTwoStems {
  vocals: AudioBuffer;
  instrumental: AudioBuffer;
}

interface WorkerProgressMessage {
  type: "progress";
  jobId: string;
  progress: number;
}

interface WorkerCompleteMessage {
  type: "complete";
  jobId: string;
  vocalLeft: Float32Array;
  vocalRight: Float32Array;
  instLeft: Float32Array;
  instRight: Float32Array;
}

type WorkerResponse = WorkerProgressMessage | WorkerCompleteMessage;

const stemCache = new WeakMap<AudioBuffer, SeparatedTwoStems>();

export async function separateTwoStemsInBrowser(
  context: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  onProgress?: (percent: number) => void,
): Promise<SeparatedTwoStems> {
  const cached = stemCache.get(sourceBuffer);
  if (cached) {
    onProgress?.(100);
    return cached;
  }

  const sampleRate = sourceBuffer.sampleRate;
  const leftCopy = new Float32Array(sourceBuffer.getChannelData(0));
  const rightCopy =
    sourceBuffer.numberOfChannels > 1
      ? new Float32Array(sourceBuffer.getChannelData(1))
      : new Float32Array(leftCopy);

  const worker = new Worker(
    new URL("../workers/stemsWorker.ts", import.meta.url),
    {
      type: "module",
    },
  );
  const jobId = crypto.randomUUID();

  return await new Promise<SeparatedTwoStems>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (msg.jobId !== jobId) return;

      if (msg.type === "progress") {
        onProgress?.(msg.progress);
        return;
      }

      if (msg.type === "complete") {
        worker.terminate();

        const vocalsBuffer = context.createBuffer(
          2,
          msg.vocalLeft.length,
          sampleRate,
        );
        vocalsBuffer.copyToChannel(msg.vocalLeft, 0);
        vocalsBuffer.copyToChannel(msg.vocalRight, 1);

        const instBuffer = context.createBuffer(
          2,
          msg.instLeft.length,
          sampleRate,
        );
        instBuffer.copyToChannel(msg.instLeft, 0);
        instBuffer.copyToChannel(msg.instRight, 1);

        const result: SeparatedTwoStems = {
          vocals: vocalsBuffer,
          instrumental: instBuffer,
        };
        stemCache.set(sourceBuffer, result);
        onProgress?.(100);
        resolve(result);
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(err.message || "Error al separar stems con IA ligera."));
    };

    worker.postMessage(
      {
        type: "separate",
        jobId,
        sampleRate,
        leftChannel: leftCopy,
        rightChannel: rightCopy,
      },
      [leftCopy.buffer, rightCopy.buffer],
    );
  });
}
