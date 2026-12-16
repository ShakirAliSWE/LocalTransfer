const ADJECTIVES = [
  "Swift",
  "Quiet",
  "Bright",
  "Calm",
  "Bold",
  "Clear",
  "Warm",
  "Cool",
  "Keen",
  "Soft",
  "Sharp",
  "Fresh",
  "Steady",
  "Quick",
  "Lucky",
  "Noble",
];

const NOUNS = [
  "Cedar",
  "Falcon",
  "River",
  "Maple",
  "Orchid",
  "Comet",
  "Harbor",
  "Pine",
  "Ember",
  "Coral",
  "Willow",
  "Sparrow",
  "Meadow",
  "Canyon",
  "Aurora",
  "Nimbus",
];

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)]!;
}

export function generateDeviceName(): string {
  return `${pick(ADJECTIVES)} ${pick(NOUNS)}`;
}

export function generateDeviceId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `lt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const ID_KEY = "localtransfer.deviceId";
const NAME_KEY = "localtransfer.deviceName";

export type DeviceIdentity = {
  id: string;
  name: string;
};

export function loadOrCreateDevice(): DeviceIdentity {
  if (typeof localStorage === "undefined") {
    return { id: generateDeviceId(), name: generateDeviceName() };
  }

  let id = localStorage.getItem(ID_KEY);
  let name = localStorage.getItem(NAME_KEY);

  if (!id) {
    id = generateDeviceId();
    localStorage.setItem(ID_KEY, id);
  }
  if (!name) {
    name = generateDeviceName();
    localStorage.setItem(NAME_KEY, name);
  }

  return { id, name };
}

export function setDeviceName(name: string): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(NAME_KEY, name.trim() || generateDeviceName());
  }
}
