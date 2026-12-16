import { Redis } from "@upstash/redis";
import type { AnswerMessage, OfferMessage, PeerInfo } from "@/lib/core";

const PEER_TTL_MS = 15_000;
const MSG_TTL_SEC = 60;

type PresenceMap = Record<string, { name: string; exp: number }>;

type MemoryBox = {
  peers: PresenceMap;
  offers: Map<string, OfferMessage[]>;
  answers: Map<string, AnswerMessage[]>;
};

function memory(): MemoryBox {
  const g = globalThis as typeof globalThis & { __ltSignal?: MemoryBox };
  if (!g.__ltSignal) {
    g.__ltSignal = {
      peers: {},
      offers: new Map(),
      answers: new Map(),
    };
  }
  return g.__ltSignal;
}

let redisClient: Redis | null | undefined;

function redis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    redisClient = null;
    return null;
  }
  redisClient = new Redis({ url, token });
  return redisClient;
}

function prunePresence(peers: PresenceMap): PresenceMap {
  const now = Date.now();
  const next: PresenceMap = {};
  for (const [id, peer] of Object.entries(peers)) {
    if (peer.exp > now) next[id] = peer;
  }
  return next;
}

export function signalingConfigured(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
  );
}

export function usingRedis(): boolean {
  return redis() !== null;
}

/** One round-trip presence touch + peer list. */
export async function touchAndListPeers(
  id: string,
  name: string,
): Promise<PeerInfo[]> {
  const r = redis();
  const now = Date.now();

  if (r) {
    const raw = await r.get<PresenceMap | string>("lt:presence");
    let peers: PresenceMap =
      typeof raw === "string"
        ? (JSON.parse(raw) as PresenceMap)
        : raw && typeof raw === "object"
          ? raw
          : {};
    peers = prunePresence(peers);
    peers[id] = { name, exp: now + PEER_TTL_MS };
    await r.set("lt:presence", peers, { ex: 30 });
    return Object.entries(peers)
      .filter(([peerId]) => peerId !== id)
      .map(([peerId, peer]) => ({ id: peerId, name: peer.name }));
  }

  const box = memory();
  box.peers = prunePresence(box.peers);
  box.peers[id] = { name, exp: now + PEER_TTL_MS };
  return Object.entries(box.peers)
    .filter(([peerId]) => peerId !== id)
    .map(([peerId, peer]) => ({ id: peerId, name: peer.name }));
}

export async function removePeer(id: string): Promise<void> {
  const r = redis();
  if (r) {
    const raw = await r.get<PresenceMap | string>("lt:presence");
    const peers: PresenceMap =
      typeof raw === "string"
        ? (JSON.parse(raw) as PresenceMap)
        : raw && typeof raw === "object"
          ? { ...raw }
          : {};
    delete peers[id];
    await r.set("lt:presence", peers, { ex: 30 });
    return;
  }
  delete memory().peers[id];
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

/** Single poll: presence + drain inbox (fewer Redis round-trips). */
export async function pollMailbox(
  id: string,
  name: string,
): Promise<{
  peers: PeerInfo[];
  offers: OfferMessage[];
  answers: AnswerMessage[];
}> {
  const peers = await touchAndListPeers(id, name);
  const [offers, answers] = await Promise.all([
    dequeueOffers(id),
    dequeueAnswers(id),
  ]);
  return { peers, offers, answers };
}
