import { defaults, normalize, type StudioSettings } from "./settings";

// Keep credentials out of the article database and every export. A separate
// database also avoids a blocked version upgrade when an old editor tab is open.
type RecordData = { key: CryptoKey; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };

async function store<T>(mode: IDBTransactionMode, operation: (table: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("inkflow-settings", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("settings", mode);
      const request = operation(tx.objectStore("settings"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function readSettings(): Promise<StudioSettings> {
  const record: RecordData | undefined = await store("readonly", table => table.get("providers"));
  if (!record) return defaults;
  const bytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: record.iv }, record.key, record.ciphertext);
  return normalize(JSON.parse(new TextDecoder().decode(bytes)));
}

export async function saveSettings(input: StudioSettings) {
  const settings = normalize(input);
  if (!globalThis.isSecureContext || !crypto.subtle) {
    throw new Error("Open Inkflow over HTTPS or localhost to save credentials.");
  }
  // This protects against plain-text storage dumps. The same browser profile
  // can automatically use the key, so it must be trusted.
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(JSON.stringify(settings));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes);
  await store("readwrite", table => table.put({ key, iv, ciphertext }, "providers"));
  return settings;
}

export function clearSettings() {
  return store("readwrite", table => table.delete("providers"));
}
