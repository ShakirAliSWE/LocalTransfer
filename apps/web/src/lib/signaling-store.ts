import { Redis } from "@upstash/redis";
import type { AnswerMessage, OfferMessage, PeerInfo } from "@localtransfer/core";

const PEER_TTL_SEC = 12;
const MSG_TTL_SEC = 60;

type MemoryBox = {
  peers: Map<string, { name: string; expires: number }>;
  offers: Map<string, OfferMessage[]>;
  answers: Map<string, AnswerMessage[]>;
};

function memory(): MemoryBox {
  const g = globalThis as typeof globalThis & { __ltSignal?: MemoryBox };
  if (!g.__ltSignal) {
    g.__ltSignal = {
      peers: new Map(),
      offers: new Map(),
      answers: new Map(),
    };
  }
  return g.__ltSignal;
}

function redis(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return new Redis({ url, token });
}

function prunePeers(box: MemoryBox): void {
  const now = Date.now();
  for (const [id, peer] of box.peers) {
    if (peer.expires < now) box.peers.delete(id);
  }
}

export function signalingConfigured(): boolean {
  // Local/memory always works for `next dev`. Production needs Redis.
  if (process.env.NODE_ENV !== "production") return true;
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

export function usingRedis(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

export async function upsertPeer(id: string, name: string): Promise<void> {
  const r = redis();
  if (r) {
    await r.set(`lt:peer:${id}`, name, { ex: PEER_TTL_SEC });
    await r.sadd("lt:peers", id);
    return;
  }
  const box = memory();
  box.peers.set(id, { name, expires: Date.now() + PEER_TTL_SEC * 1000 });
}

export async function removePeer(id: string): Promise<void> {
  const r = redis();
  if (r) {
    await r.del(`lt:peer:${id}`);
    await r.srem("lt:peers", id);
    return;
  }
  memory().peers.delete(id);
}

export async function listPeers(): Promise<PeerInfo[]> {
  const r = redis();
  if (r) {
    const ids = await r.smembers("lt:peers");
    if (!ids.length) return [];
    const peers: PeerInfo[] = [];
    const stale: string[] = [];
    const pipeline = r.pipeline();
    for (const id of ids) pipeline.get(`lt:peer:${id}`);
    const values = await pipeline.exec();
    ids.forEach((id, i) => {
      const name = values[i];
      if (typeof name === "string" && name) {
        peers.push({ id, name });
      } else {
        stale.push(id);
      }
    });
    if (stale.length) {
      await r.srem("lt:peers", ...stale);
    }
    return peers;
  }

  const box = memory();
  prunePeers(box);
  return [...box.peers.entries()].map(([id, peer]) => ({
    id,
    name: peer.name,
  }));
}

export async function enqueueOffer(offer: OfferMessage): Promise<void> {
  const r = redis();
  if (r) {
    const key = `lt:offers:${offer.target}`;
    await r.rpush(key, JSON.stringify(offer));
    await r.expire(key, MSG_TTL_SEC);
    return;
  }
  const box = memory();
  const list = box.offers.get(offer.target) ?? [];
  list.push(offer);
  box.offers.set(offer.target, list);
}

export async function dequeueOffers(targetId: string): Promise<OfferMessage[]> {
  const r = redis();
  if (r) {
    const key = `lt:offers:${targetId}`;
    const raw = await r.lrange(key, 0, -1);
    if (!raw.length) return [];
    await r.del(key);
    return raw.map((item) =>
      typeof item === "string"
        ? (JSON.parse(item) as OfferMessage)
        : (item as OfferMessage),
    );
  }
  const box = memory();
  const list = box.offers.get(targetId) ?? [];
  box.offers.delete(targetId);
  return list;
}

export async function enqueueAnswer(answer: AnswerMessage): Promise<void> {
  const r = redis();
  if (r) {
    const key = `lt:answers:${answer.target}`;
    await r.rpush(key, JSON.stringify(answer));
    await r.expire(key, MSG_TTL_SEC);
    return;
  }
  const box = memory();
  const list = box.answers.get(answer.target) ?? [];
  list.push(answer);
  box.answers.set(answer.target, list);
}

export async function dequeueAnswers(
  targetId: string,
): Promise<AnswerMessage[]> {
  const r = redis();
  if (r) {
    const key = `lt:answers:${targetId}`;
    const raw = await r.lrange(key, 0, -1);
    if (!raw.length) return [];
    await r.del(key);
    return raw.map((item) =>
      typeof item === "string"
        ? (JSON.parse(item) as AnswerMessage)
        : (item as AnswerMessage),
    );
  }
  const box = memory();
  const list = box.answers.get(targetId) ?? [];
  box.answers.delete(targetId);
  return list;
}
