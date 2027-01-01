import { newDraft, type Draft } from "./types";

let db: Promise<IDBDatabase> | undefined;
function database() {
  if (!db) db = new Promise((resolve, reject) => {
    const request = indexedDB.open("inkflow", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return db;
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const connection = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = connection.transaction("drafts", mode);
    const result = action(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = () => reject(tx.error);
  });
}

// Read and compare inside the same write transaction. A tab can queue several
// keystrokes before its first save completes, but cannot overwrite another tab.
let session: string | undefined;
const clean = new WeakSet<Draft>();
// New drafts don't have a revision in memory. Once saved, a missing row
// means another tab purged it and edits must go to a new recovered copy.
const known = new Set<string>();
export class DraftConflict extends Error {
  constructor(readonly latest?: Draft) { super("Draft changed in another tab."); }
}

export async function saveDraft(draft: Draft, operation: "edit" | "trash" | "restore" | "purge" = "edit") {
  if (operation === "edit" && clean.has(draft)) return;
  const connection = await database();
  const savedBy = session ??= crypto.randomUUID();
  await new Promise<void>((resolve, reject) => {
    const tx = connection.transaction("drafts", "readwrite");
    const store = tx.objectStore("drafts");
    const request = store.get(draft.id);
    request.onsuccess = () => {
      const old: Draft | undefined = request.result;
      if ((old && old.savedBy !== savedBy && old.revision !== draft.revision) ||
          (!old && (known.has(draft.id) || draft.revision || operation !== "edit")) ||
          (old && !!old.deletedAt !== (operation === "restore" || operation === "purge"))) {
        tx.abort();
        reject(new DraftConflict(old));
        return;
      }
      if (operation === "purge") store.delete(draft.id);
      else store.put({ ...draft, savedBy, revision:crypto.randomUUID(),
        deletedAt:operation === "trash" ? Date.now() : undefined });
    };
    tx.oncomplete = () => {
      known.add(draft.id);
      if (operation === "edit") clean.add(draft);
      resolve();
    };
    tx.onabort = () => reject(tx.error);
  });
}

export async function importDrafts(drafts: Draft[]) {
  const connection = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = connection.transaction("drafts", "readwrite");
    for (const draft of drafts) tx.objectStore("drafts").add(draft);
    tx.oncomplete = () => {
      drafts.forEach(d => known.add(d.id));
      resolve();
    };
    tx.onabort = () => reject(tx.error);
  });
}

export async function readTrash() {
  const all: Draft[] = await transaction("readonly", store => store.getAll());
  return all.filter(d => d.deletedAt).sort((a,b) => b.deletedAt! - a.deletedAt!);
}

export async function loadDrafts(chinese = false): Promise<Draft[]> {
  const rows: Draft[] = await transaction("readonly", store => store.getAll());
  const all = rows.filter(d => !d.deletedAt);
  all.forEach(d => { clean.add(d); known.add(d.id); });
  if (!all.length) return [newDraft(!rows.length, chinese)];
  const current = localStorage.getItem("inkflow:current");
  return all.sort((a,b) => a.id === current ? -1 : b.id === current ? 1 : b.updated - a.updated);
}
