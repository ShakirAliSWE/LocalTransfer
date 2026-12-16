"use client";

import {
  HttpSignalingClient,
  SignalingClient,
  acceptIncomingOffer,
  loadOrCreateDevice,
  sendFiles,
  type OfferMessage,
  type PeerInfo,
  type TransferProgress,
  type TransferState,
} from "@localtransfer/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { downloadBlob, formatBytes, playReceiveSound, unlockAudio } from "@/lib/notify";

type AnySignaling = SignalingClient | HttpSignalingClient;

/** Default: same-origin HTTP (Vercel-friendly). Optional: ws:// or wss:// for separate signaling. */
function createSignaling(
  device: { id: string; name: string },
  handlers: ConstructorParameters<typeof HttpSignalingClient>[2],
): AnySignaling {
  const url = process.env.NEXT_PUBLIC_SIGNALING_URL?.trim();
  if (url && (url.startsWith("ws://") || url.startsWith("wss://"))) {
    return new SignalingClient(url, device, handlers);
  }
  return new HttpSignalingClient("/api/signaling", device, handlers);
}

export function TransferApp() {
  const [device, setDevice] = useState<{ id: string; name: string } | null>(null);
  const [connected, setConnected] = useState(false);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [transfer, setTransfer] = useState<TransferState>({ status: "idle" });
  const [receivePulse, setReceivePulse] = useState(false);
  const [busy, setBusy] = useState(false);

  const signalingRef = useRef<AnySignaling | null>(null);
  const answerWaiters = useRef(
    new Map<string, { resolve: (sdp: string) => void; reject: (err: Error) => void }>(),
  );
  const peersRef = useRef<PeerInfo[]>([]);
  const busyRef = useRef(false);
  const receivingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  const selectedPeer = useMemo(
    () => peers.find((p) => p.id === selectedPeerId) ?? null,
    [peers, selectedPeerId],
  );

  const handleOffer = useCallback(async (message: OfferMessage) => {
    if (receivingRef.current || busyRef.current) {
      return;
    }
    receivingRef.current = true;
    setBusy(true);
    setReceivePulse(true);
    void playReceiveSound();

    const peerName =
      peersRef.current.find((p) => p.id === message.from)?.name ?? "Nearby device";

    setTransfer({
      status: "connecting",
      peerName,
      direction: "receive",
    });

    try {
      await acceptIncomingOffer({
        offerSdp: message.sdp,
        fromId: message.from,
        sessionId: message.sessionId,
        sendAnswer: (target, sessionId, sdp) => {
          signalingRef.current?.sendAnswer(target, sessionId, sdp);
        },
        onProgress: (progress: TransferProgress) => {
          setTransfer({
            status: "transferring",
            peerName,
            direction: "receive",
            files: [progress],
          });
        },
        onFiles: (received) => {
          for (const file of received) {
            downloadBlob(file.blob, file.meta.name);
          }
          setTransfer({
            status: "done",
            peerName,
            direction: "receive",
            fileCount: received.length,
          });
        },
      });
    } catch (error) {
      setTransfer({
        status: "error",
        message: error instanceof Error ? error.message : "Receive failed",
      });
    } finally {
      receivingRef.current = false;
      setBusy(false);
      setTimeout(() => setReceivePulse(false), 900);
    }
  }, []);

  const handleOfferRef = useRef(handleOffer);
  useEffect(() => {
    handleOfferRef.current = handleOffer;
  }, [handleOffer]);

  useEffect(() => {
    const unlock = () => {
      void unlockAudio();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const identity = loadOrCreateDevice();
    setDevice(identity);

    const client = createSignaling(identity, {
      onOpen: () => setConnected(true),
      onClose: () => setConnected(false),
      onPeers: (next) => {
        setPeers(next);
        setSelectedPeerId((current) => {
          if (current && next.some((p) => p.id === current)) return current;
          return next[0]?.id ?? null;
        });
      },
      onOffer: (message) => {
        void handleOfferRef.current(message);
      },
      onAnswer: (message) => {
        const waiter = answerWaiters.current.get(message.sessionId);
        if (waiter) {
          waiter.resolve(message.sdp);
          answerWaiters.current.delete(message.sessionId);
        }
      },
    });

    signalingRef.current = client;
    client.connect();
    const waiters = answerWaiters.current;

    return () => {
      client.disconnect();
      signalingRef.current = null;
      for (const waiter of waiters.values()) {
        waiter.reject(new Error("Disconnected"));
      }
      waiters.clear();
    };
  }, []);

  const waitForAnswer = useCallback((sessionId: string) => {
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        answerWaiters.current.delete(sessionId);
        reject(new Error("No answer from peer (same Wi‑Fi required)"));
      }, 20000);
      answerWaiters.current.set(sessionId, {
        resolve: (sdp) => {
          clearTimeout(timer);
          resolve(sdp);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
    });
  }, []);

  const onSend = async () => {
    if (!selectedPeer || files.length === 0 || busy) return;
    setBusy(true);
    setTransfer({
      status: "connecting",
      peerName: selectedPeer.name,
      direction: "send",
    });

    try {
      await sendFiles({
        targetId: selectedPeer.id,
        files,
        peerName: selectedPeer.name,
        sendOffer: (target, sessionId, sdp) => {
          signalingRef.current?.sendOffer(target, sessionId, sdp);
        },
        waitForAnswer,
        onProgress: (progress) => {
          setTransfer({
            status: "transferring",
            peerName: selectedPeer.name,
            direction: "send",
            files: [progress],
          });
        },
      });
      setTransfer({
        status: "done",
        peerName: selectedPeer.name,
        direction: "send",
        fileCount: files.length,
      });
      setFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (error) {
      setTransfer({
        status: "error",
        message: error instanceof Error ? error.message : "Send failed",
      });
    } finally {
      setBusy(false);
    }
  };

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <div className={`app-shell ${receivePulse ? "receive-pulse" : ""}`}>
      <div className="atmosphere" aria-hidden />
      <div className="noise" aria-hidden />

      <main className="stage">
        <header className="brand-block">
          <p className="eyebrow">Same network · No account</p>
          <h1 className="brand">LocalTransfer</h1>
          <p className="tagline">
            Drop files to nearby devices. They hear a chime — transfer starts
            instantly.
          </p>
        </header>

        <section className="identity-card" aria-label="This device">
          <div>
            <span className="label">You are</span>
            <strong className="device-name">{device?.name ?? "…"}</strong>
          </div>
          <div className={`status-pill ${connected ? "online" : "offline"}`}>
            <span className="dot" />
            {connected ? "Online" : "Connecting…"}
          </div>
        </section>

        <div className="panels">
          <section className="panel peers-panel">
            <div className="panel-head">
              <h2>Nearby</h2>
              <span className="count">{peers.length}</span>
            </div>

            {peers.length === 0 ? (
              <div className="empty">
                <p>Waiting for another device on this Wi‑Fi…</p>
                <p className="hint">
                  Open LocalTransfer on a second phone or laptop.
                </p>
              </div>
            ) : (
              <ul className="peer-list">
                {peers.map((peer) => (
                  <li key={peer.id}>
                    <button
                      type="button"
                      className={`peer ${selectedPeerId === peer.id ? "selected" : ""}`}
                      onClick={() => setSelectedPeerId(peer.id)}
                    >
                      <span className="peer-avatar" aria-hidden>
                        {peer.name.slice(0, 1)}
                      </span>
                      <span className="peer-name">{peer.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel send-panel">
            <div className="panel-head">
              <h2>Send</h2>
            </div>

            <label className="file-drop">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
              <span className="file-drop-title">
                {files.length > 0
                  ? `${files.length} file${files.length > 1 ? "s" : ""} · ${formatBytes(totalSize)}`
                  : "Choose files"}
              </span>
              <span className="file-drop-sub">Tap to browse · works on mobile</span>
            </label>

            {files.length > 0 && (
              <ul className="file-list">
                {files.map((file) => (
                  <li key={`${file.name}-${file.size}-${file.lastModified}`}>
                    <span>{file.name}</span>
                    <span>{formatBytes(file.size)}</span>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              className="cta"
              disabled={!selectedPeer || files.length === 0 || busy || !connected}
              onClick={() => void onSend()}
            >
              {busy && transfer.status !== "idle" && "direction" in transfer && transfer.direction === "send"
                ? "Sending…"
                : selectedPeer
                  ? `Send to ${selectedPeer.name}`
                  : "Select a device"}
            </button>
          </section>
        </div>

        <TransferStatus transfer={transfer} />
      </main>
    </div>
  );
}

function TransferStatus({ transfer }: { transfer: TransferState }) {
  if (transfer.status === "idle") return null;

  if (transfer.status === "error") {
    return (
      <aside className="transfer-banner error" role="status">
        <strong>Transfer failed</strong>
        <p>{transfer.message}</p>
      </aside>
    );
  }

  if (transfer.status === "done") {
    return (
      <aside className="transfer-banner done" role="status">
        <strong>
          {transfer.direction === "send" ? "Sent" : "Received"}{" "}
          {transfer.fileCount} file{transfer.fileCount === 1 ? "" : "s"}
        </strong>
        <p>
          {transfer.direction === "send" ? "To" : "From"} {transfer.peerName}
        </p>
      </aside>
    );
  }

  if (transfer.status === "connecting") {
    return (
      <aside className="transfer-banner" role="status">
        <strong>
          {transfer.direction === "send" ? "Connecting…" : "Incoming transfer…"}
        </strong>
        <p>{transfer.peerName}</p>
        <div className="progress-track indeterminate">
          <div className="progress-bar" />
        </div>
      </aside>
    );
  }

  const file = transfer.files[0];
  const pct = file ? Math.min(100, Math.round((file.transferred / file.total) * 100)) : 0;

  return (
    <aside className="transfer-banner" role="status">
      <strong>
        {transfer.direction === "send" ? "Sending" : "Receiving"} · {pct}%
      </strong>
      <p>
        {file?.fileName} · {formatBytes(file?.transferred ?? 0)} /{" "}
        {formatBytes(file?.total ?? 0)}
      </p>
      <div className="progress-track">
        <div className="progress-bar" style={{ width: `${pct}%` }} />
      </div>
    </aside>
  );
}
