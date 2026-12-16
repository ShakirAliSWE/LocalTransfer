import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";

type PeerInfo = { id: string; name: string };

type JoinMessage = { type: "join"; id: string; name: string };
type OfferMessage = {
  type: "offer";
  sessionId: string;
  from: string;
  target: string;
  sdp: string;
};
type AnswerMessage = {
  type: "answer";
  sessionId: string;
  from: string;
  target: string;
  sdp: string;
};

type ClientMessage = JoinMessage | OfferMessage | AnswerMessage;

type Client = {
  ws: WebSocket;
  id: string | null;
  name: string | null;
};

const PORT = Number(process.env.PORT ?? 4001);
const clients = new Set<Client>();

function peersList(): PeerInfo[] {
  const peers: PeerInfo[] = [];
  for (const client of clients) {
    if (client.id && client.name) {
      peers.push({ id: client.id, name: client.name });
    }
  }
  return peers;
}

function broadcastPeers(): void {
  const payload = JSON.stringify({ type: "peers", peers: peersList() });
  for (const client of clients) {
    if (client.ws.readyState === 1) {
      client.ws.send(payload);
    }
  }
}

function findById(id: string): Client | undefined {
  for (const client of clients) {
    if (client.id === id) return client;
  }
  return undefined;
}

function relay(targetId: string, message: object, fromId: string): void {
  const target = findById(targetId);
  if (!target || target.ws.readyState !== 1) {
    console.log(`[relay] target ${targetId} not found (from ${fromId})`);
    return;
  }
  target.ws.send(JSON.stringify(message));
}

const server = createServer((_req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("LocalTransfer signaling OK\n");
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  const client: Client = { ws, id: null, name: null };
  clients.add(client);
  console.log(`[connect] clients=${clients.size}`);

  ws.on("message", (raw) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(String(raw)) as ClientMessage;
    } catch {
      return;
    }

    if (message.type === "join") {
      // Drop stale sockets with same device id
      for (const other of [...clients]) {
        if (other !== client && other.id === message.id) {
          other.ws.close();
          clients.delete(other);
        }
      }
      client.id = message.id;
      client.name = message.name;
      console.log(`[join] ${client.name} (${client.id})`);
      broadcastPeers();
      return;
    }

    if (!client.id) return;

    if (message.type === "offer" || message.type === "answer") {
      console.log(`[${message.type}] ${client.id} -> ${message.target} session=${message.sessionId}`);
      relay(message.target, message, client.id);
    }
  });

  ws.on("close", () => {
    clients.delete(client);
    if (client.id) {
      console.log(`[leave] ${client.name} (${client.id})`);
      broadcastPeers();
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`LocalTransfer signaling on ws://0.0.0.0:${PORT}`);
});
