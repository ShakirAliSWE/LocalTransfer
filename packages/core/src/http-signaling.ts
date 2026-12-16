import type { AnswerMessage, OfferMessage, PeerInfo } from "./types";
import type { SignalingHandlers } from "./signaling";

type PollResponse = {
  peers: PeerInfo[];
  offers: OfferMessage[];
  answers: AnswerMessage[];
};

/**
 * Same-origin HTTP signaling (works on Vercel HTTPS).
 * Polls for peers / offers / answers; heartbeats keep presence alive.
 */
export class HttpSignalingClient {
  private readonly baseUrl: string;
  private readonly device: { id: string; name: string };
  private readonly handlers: SignalingHandlers;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private intentionalClose = false;
  private seenOffers = new Set<string>();
  private connected = false;

  constructor(
    baseUrl: string,
    device: { id: string; name: string },
    handlers: SignalingHandlers,
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.device = device;
    this.handlers = handlers;
  }

  connect(): void {
    this.intentionalClose = false;
    void this.join()
      .then(() => {
        if (this.intentionalClose) return;
        this.connected = true;
        this.handlers.onOpen?.();
        this.startLoops();
      })
      .catch(() => {
        this.handlers.onClose?.();
        if (!this.intentionalClose) {
          setTimeout(() => this.connect(), 1500);
        }
      });
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.connected = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.pollTimer = null;
    this.heartbeatTimer = null;
    void fetch(`${this.baseUrl}/leave`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: this.device.id }),
      keepalive: true,
    }).catch(() => undefined);
    this.handlers.onClose?.();
  }

  sendOffer(target: string, sessionId: string, sdp: string): void {
    void fetch(`${this.baseUrl}/offer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "offer",
        sessionId,
        from: this.device.id,
        target,
        sdp,
      } satisfies OfferMessage),
    });
  }

  sendAnswer(target: string, sessionId: string, sdp: string): void {
    void fetch(`${this.baseUrl}/answer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "answer",
        sessionId,
        from: this.device.id,
        target,
        sdp,
      } satisfies AnswerMessage),
    });
  }

  updateName(name: string): void {
    this.device.name = name;
    void this.join();
  }

  private startLoops(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);

    this.pollTimer = setInterval(() => void this.poll(), 1000);
    this.heartbeatTimer = setInterval(() => void this.join(), 4000);
    void this.poll();
  }

  private async join(): Promise<void> {
    const res = await fetch(`${this.baseUrl}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: this.device.id, name: this.device.name }),
    });
    if (!res.ok) {
      throw new Error(`join failed: ${res.status}`);
    }
  }

  private async poll(): Promise<void> {
    if (this.intentionalClose) return;
    try {
      const res = await fetch(
        `${this.baseUrl}/poll?id=${encodeURIComponent(this.device.id)}&name=${encodeURIComponent(this.device.name)}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        if (this.connected) {
          this.connected = false;
          this.handlers.onClose?.();
        }
        return;
      }

      if (!this.connected) {
        this.connected = true;
        this.handlers.onOpen?.();
      }

      const data = (await res.json()) as PollResponse;
      this.handlers.onPeers(data.peers.filter((p) => p.id !== this.device.id));

      for (const offer of data.offers) {
        const key = `${offer.sessionId}:${offer.from}`;
        if (this.seenOffers.has(key)) continue;
        this.seenOffers.add(key);
        this.handlers.onOffer(offer);
      }

      for (const answer of data.answers) {
        this.handlers.onAnswer(answer);
      }
    } catch {
      if (this.connected) {
        this.connected = false;
        this.handlers.onClose?.();
      }
    }
  }
}
