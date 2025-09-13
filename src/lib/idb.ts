// Minimal IndexedDB helpers without external deps

export type IDBMessage = {
	id: string;
	role: "user" | "assistant";
	content: string;
	activities?: any[];
};

const DB_NAME = "learning_chat_db";
const STORE = "messages";
const VERSION = 1;

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(STORE)) {
				db.createObjectStore(STORE, { keyPath: "id" });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

export async function idbSaveMessages(messages: IDBMessage[]) {
	const db = await openDb();
	const tx = db.transaction(STORE, "readwrite");
	const store = tx.objectStore(STORE);
	await Promise.all(messages.map((m) => requestToPromise(store.put(m))));
	await txComplete(tx);
	db.close();
}

export async function idbLoadMessages(): Promise<IDBMessage[]> {
	const db = await openDb();
	const tx = db.transaction(STORE, "readonly");
	const store = tx.objectStore(STORE);
	const all = (await requestToPromise(store.getAll())) as IDBMessage[];
	await txComplete(tx);
	db.close();
	// Sort by id timestamp if encoded; fallback to insertion order
	return all.sort((a, b) => (a.id > b.id ? 1 : -1));
}

export async function idbClear() {
	const db = await openDb();
	const tx = db.transaction(STORE, "readwrite");
	await requestToPromise(tx.objectStore(STORE).clear());
	await txComplete(tx);
	db.close();
}

function requestToPromise<T = unknown>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

function txComplete(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
		tx.onabort = () => reject(tx.error);
	});
}


