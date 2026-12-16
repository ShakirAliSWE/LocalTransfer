import type {
  AnswerMessage,
  OfferMessage,
  PeerInfo,
  SignalingMessage,
} from "./types";

export type SignalingHandlers = {
  onPeers: (peers: PeerInfo[]) => void;
  onOffer: (message: OfferMessage) => void;
  onAnswer: (message: AnswerMessage) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (error: Event) => void;
};

export class SignalingClient {
  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly device: { id: string; name: string };
  private readonly handlers: SignalingHandlers;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionalClose = false;

  constructor(url: string, device: { id: string; name: string }, handlers: SignalingHandlers) {
    this.url = url;
    this.device = device;
    this.handlers = handlers;
  }

  connect(): void {
    this.intentionalClose = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const ws = new WebSocket(this.url);
    this.ws = ws;

    ws.onopen = () => {
      this.send({
        type: "join",
        id: this.device.id,
        name: this.device.name,
      });
      this.handlers.onOpen?.();
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as SignalingMessage;
        this.handleMessage(message);
      } catch {
        // ignore malformed
      }
    };

    ws.onerror = (error) => {
      this.handlers.onError?.(error);
    };

    ws.onclose = () => {
      this.handlers.onClose?.();
      if (!this.intentionalClose) {
        this.reconnectTimer = setTimeout(() => this.connect(), 1500);
      }
    };
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }

  sendOffer(target: string, sessionId: string, sdp: string): void {
    this.send({
      type: "offer",
      sessionId,
      from: this.device.id,
      target,
      sdp,
    });
  }

  sendAnswer(target: string, sessionId: string, sdp: string): void {
    this.send({
      type: "answer",
      sessionId,
      from: this.device.id,
      target,
      sdp,
    });
  }

  updateName(name: string): void {
    this.device.name = name;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.send({
        type: "join",
        id: this.device.id,
        name,
      });
    }
  }

  private send(message: SignalingMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  private handleMessage(message: SignalingMessage): void {
    switch (message.type) {
      case "peers":
        this.handlers.onPeers(message.peers.filter((p) => p.id !== this.device.id));
        break;
      case "offer":
        if (message.target === this.device.id) {
          this.handlers.onOffer(message);
        }
        break;
      case "answer":
        if (message.target === this.device.id) {
          this.handlers.onAnswer(message);
        }
        break;
      default:
        break;
    }
  }
}
