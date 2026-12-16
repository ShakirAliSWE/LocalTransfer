export type PeerInfo = {
  id: string;
  name: string;
};

export type JoinMessage = {
  type: "join";
  id: string;
  name: string;
};

export type PeersMessage = {
  type: "peers";
  peers: PeerInfo[];
};

export type OfferMessage = {
  type: "offer";
  sessionId: string;
  from: string;
  target: string;
  sdp: string;
};

export type AnswerMessage = {
  type: "answer";
  sessionId: string;
  from: string;
  target: string;
  sdp: string;
};

export type LeaveMessage = {
  type: "leave";
  id: string;
};

export type SignalingMessage =
  | JoinMessage
  | PeersMessage
  | OfferMessage
  | AnswerMessage
  | LeaveMessage;

export type FileMeta = {
  id: string;
  name: string;
  size: number;
  mime: string;
};

export type TransferProgress = {
  fileId: string;
  fileName: string;
  transferred: number;
  total: number;
  direction: "send" | "receive";
};

export type TransferState =
  | { status: "idle" }
  | { status: "connecting"; peerName: string; direction: "send" | "receive" }
  | {
      status: "transferring";
      peerName: string;
      direction: "send" | "receive";
      files: TransferProgress[];
    }
  | { status: "done"; peerName: string; direction: "send" | "receive"; fileCount: number }
  | { status: "error"; message: string };
