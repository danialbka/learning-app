// Minimal IndexedDB helpers without external deps

export type IDBMessage = {
	id: string;
	role: "user" | "assistant";
	content: string;
	activities?: Array<Record<string, unknown>>;
	sessionId?: string;
};

export type IDBChatSession = {
	id: string;
	title: string;
	createdAt: number;
	updatedAt: number;
};

const DB_NAME = "learning_chat_db";
const STORE = "messages";
const STORE_SESSIONS = "sessions";
const INDEX_BY_SESSION = "by_session";
const VERSION = 2;

function openDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			// messages store
			let msgStore: IDBObjectStore;
			if (!db.objectStoreNames.contains(STORE)) {
				msgStore = db.createObjectStore(STORE, { keyPath: "id" });
			} else {
				msgStore = req.transaction!.objectStore(STORE);
			}
			// index by session
			if (!Array.from((msgStore.indexNames as unknown as string[])).includes(INDEX_BY_SESSION)) {
				try { msgStore.createIndex(INDEX_BY_SESSION, "sessionId", { unique: false }); } catch {}
			}
			// sessions store
			if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
				db.createObjectStore(STORE_SESSIONS, { keyPath: "id" });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

export async function idbSaveMessages(sessionId: string, messages: IDBMessage[]) {
	const db = await openDb();
	const tx = db.transaction(STORE, "readwrite");
	const store = tx.objectStore(STORE);
	await Promise.all(messages.map((m) => requestToPromise(store.put({ ...m, sessionId }))));
	await txComplete(tx);
	db.close();
}

export async function idbLoadMessages(sessionId?: string): Promise<IDBMessage[]> {
	const db = await openDb();
	const tx = db.transaction(STORE, "readonly");
	const store = tx.objectStore(STORE);
	let all: IDBMessage[] = [];
	if (sessionId) {
		try {
			const idx = store.index(INDEX_BY_SESSION);
			all = (await requestToPromise(idx.getAll(IDBKeyRange.only(sessionId)))) as IDBMessage[];
		} catch {
			all = (await requestToPromise(store.getAll())) as IDBMessage[];
		}
	} else {
		all = (await requestToPromise(store.getAll())) as IDBMessage[];
	}
	await txComplete(tx);
	db.close();
	return all.sort((a, b) => (a.id > b.id ? 1 : -1));
}

export async function idbClear() {
	const db = await openDb();
	const tx = db.transaction(STORE, "readwrite");
	await requestToPromise(tx.objectStore(STORE).clear());
	await txComplete(tx);
	db.close();
}

export async function idbListSessions(): Promise<IDBChatSession[]> {
	const db = await openDb();
	const tx = db.transaction(STORE_SESSIONS, "readonly");
	const store = tx.objectStore(STORE_SESSIONS);
	const all = (await requestToPromise(store.getAll())) as IDBChatSession[];
	await txComplete(tx);
	db.close();
	return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function idbCreateSession(title = "New Chat"): Promise<IDBChatSession> {
	const db = await openDb();
	const tx = db.transaction(STORE_SESSIONS, "readwrite");
	const store = tx.objectStore(STORE_SESSIONS);
	const now = Date.now();
	const session: IDBChatSession = {
		id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
		title,
		createdAt: now,
		updatedAt: now,
	};
	await requestToPromise(store.put(session));
	await txComplete(tx);
	db.close();
	return session;
}

export async function idbUpdateSession(id: string, update: Partial<Omit<IDBChatSession, "id">>) {
	const db = await openDb();
	const tx = db.transaction(STORE_SESSIONS, "readwrite");
	const store = tx.objectStore(STORE_SESSIONS);
	const existing = (await requestToPromise(store.get(id))) as IDBChatSession | undefined;
	if (!existing) {
		await txComplete(tx);
		db.close();
		return;
	}
	const next: IDBChatSession = { ...existing, ...update } as IDBChatSession;
	await requestToPromise(store.put(next));
	await txComplete(tx);
	db.close();
}

export async function idbDeleteSession(id: string) {
	const db = await openDb();
	const tx = db.transaction([STORE, STORE_SESSIONS], "readwrite");
	const sessions = tx.objectStore(STORE_SESSIONS);
	const messages = tx.objectStore(STORE);
	try {
		const idx = messages.index(INDEX_BY_SESSION);
		await new Promise<void>((resolve, reject) => {
			const range = IDBKeyRange.only(id);
			const cursorReq = idx.openKeyCursor(range);
			cursorReq.onsuccess = () => {
				const cursor = cursorReq.result as IDBCursor | null;
				if (!cursor) return resolve();
				messages.delete(cursor.primaryKey as IDBValidKey);
				cursor.continue();
			};
			cursorReq.onerror = () => reject(cursorReq.error);
		});
	} catch {
		// Fallback: clear all if index missing (older data)
		await requestToPromise(messages.clear());
	}
	await requestToPromise(sessions.delete(id));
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


