import type { FileMeta, TransferProgress } from "./types";

const CHUNK_SIZE = 64 * 1024;

type FileListMessage = {
  type: "file-list";
  files: FileMeta[];
};

type FileDoneMessage = {
  type: "file-done";
  fileId: string;
};

type TransferCompleteMessage = {
  type: "transfer-complete";
};

type ControlMessage = FileListMessage | FileDoneMessage | TransferCompleteMessage;

export type ReceivedFile = {
  meta: FileMeta;
  blob: Blob;
};

function createPeerConnection(): RTCPeerConnection {
  // Local ICE only — same LAN required
  return new RTCPeerConnection({ iceServers: [] });
}

async function waitIceGathering(pc: RTCPeerConnection): Promise<void> {
  if (pc.iceGatheringState === "complete") return;

  await new Promise<void>((resolve) => {
    const check = () => {
      if (pc.iceGatheringState === "complete") {
        pc.removeEventListener("icegatheringstatechange", check);
        resolve();
      }
    };
    pc.addEventListener("icegatheringstatechange", check);
    // Fallback if gathering stalls with only host candidates
    setTimeout(() => {
      pc.removeEventListener("icegatheringstatechange", check);
      resolve();
    }, 2000);
  });
}

function sessionId(): string {
  return Math.random().toString(36).slice(2, 12);
}

async function sendFileOverChannel(
  channel: RTCDataChannel,
  file: File,
  meta: FileMeta,
  onProgress: (progress: TransferProgress) => void,
): Promise<void> {
  channel.bufferedAmountLowThreshold = CHUNK_SIZE * 2;

  let offset = 0;
  while (offset < file.size) {
    if (channel.bufferedAmount > CHUNK_SIZE * 8) {
      await new Promise<void>((resolve) => {
        const onLow = () => {
          channel.removeEventListener("bufferedamountlow", onLow);
          resolve();
        };
        channel.addEventListener("bufferedamountlow", onLow);
        if (channel.bufferedAmount <= CHUNK_SIZE * 2) {
          channel.removeEventListener("bufferedamountlow", onLow);
          resolve();
        }
      });
    }

    const slice = file.slice(offset, offset + CHUNK_SIZE);
    const buffer = await slice.arrayBuffer();
    channel.send(buffer);
    offset += buffer.byteLength;

    onProgress({
      fileId: meta.id,
      fileName: meta.name,
      transferred: offset,
      total: meta.size,
      direction: "send",
    });
  }

  channel.send(JSON.stringify({ type: "file-done", fileId: meta.id } satisfies FileDoneMessage));
}

export async function sendFiles(options: {
  targetId: string;
  files: File[];
  sendOffer: (target: string, sessionId: string, sdp: string) => void;
  waitForAnswer: (sessionId: string) => Promise<string>;
  peerName: string;
  onProgress: (progress: TransferProgress) => void;
}): Promise<void> {
  const { targetId, files, sendOffer, waitForAnswer, onProgress } = options;
  const pc = createPeerConnection();
  const channel = pc.createDataChannel("files", { ordered: true });
  channel.binaryType = "arraybuffer";

  const opened = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Data channel open timeout")), 20000);
    channel.onopen = () => {
      clearTimeout(timer);
      resolve();
    };
    channel.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Data channel error"));
    };
  });

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitIceGathering(pc);

  const sid = sessionId();
  sendOffer(targetId, sid, pc.localDescription!.sdp);
  const answerSdp = await waitForAnswer(sid);
  await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });

  await opened;

  const metas: FileMeta[] = files.map((file, index) => ({
    id: `f-${Date.now()}-${index}`,
    name: file.name,
    size: file.size,
    mime: file.type || "application/octet-stream",
  }));

  channel.send(JSON.stringify({ type: "file-list", files: metas } satisfies FileListMessage));

  for (let i = 0; i < files.length; i++) {
    await sendFileOverChannel(channel, files[i]!, metas[i]!, onProgress);
  }

  channel.send(JSON.stringify({ type: "transfer-complete" } satisfies TransferCompleteMessage));

  await new Promise((r) => setTimeout(r, 200));
  channel.close();
  pc.close();
}

export async function acceptIncomingOffer(options: {
  offerSdp: string;
  fromId: string;
  sessionId: string;
  sendAnswer: (target: string, sessionId: string, sdp: string) => void;
  onProgress: (progress: TransferProgress) => void;
  onFiles: (files: ReceivedFile[]) => void;
}): Promise<void> {
  const { offerSdp, fromId, sessionId: sid, sendAnswer, onProgress, onFiles } = options;
  const pc = createPeerConnection();

  const received: ReceivedFile[] = [];
  let currentMeta: FileMeta | null = null;
  let chunks: ArrayBuffer[] = [];
  let receivedBytes = 0;
  let pendingMetas: FileMeta[] = [];
  let metaIndex = 0;

  const done = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Receive timeout")), 120000);

    pc.ondatachannel = (event) => {
      const channel = event.channel;
      channel.binaryType = "arraybuffer";

      channel.onmessage = (msgEvent) => {
        const data = msgEvent.data;

        if (typeof data === "string") {
          const control = JSON.parse(data) as ControlMessage;

          if (control.type === "file-list") {
            pendingMetas = control.files;
            metaIndex = 0;
            currentMeta = pendingMetas[0] ?? null;
            chunks = [];
            receivedBytes = 0;
            return;
          }

          if (control.type === "file-done" && currentMeta) {
            const blob = new Blob(chunks, { type: currentMeta.mime });
            received.push({ meta: currentMeta, blob });
            chunks = [];
            receivedBytes = 0;
            metaIndex += 1;
            currentMeta = pendingMetas[metaIndex] ?? null;
            return;
          }

          if (control.type === "transfer-complete") {
            clearTimeout(timer);
            onFiles(received);
            channel.close();
            pc.close();
            resolve();
          }
          return;
        }

        if (data instanceof ArrayBuffer && currentMeta) {
          chunks.push(data);
          receivedBytes += data.byteLength;
          onProgress({
            fileId: currentMeta.id,
            fileName: currentMeta.name,
            transferred: receivedBytes,
            total: currentMeta.size,
            direction: "receive",
          });
        }
      };

      channel.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Receive channel error"));
      };
    };
  });

  await pc.setRemoteDescription({ type: "offer", sdp: offerSdp });
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);
  await waitIceGathering(pc);
  sendAnswer(fromId, sid, pc.localDescription!.sdp);

  await done;
}
