export type OfflineAttendanceEntry = {
  id: string;
  clientId: string;
  userId: string;
  organizationId: string;
  employeeId: string;
  type: "in" | "out" | "break_start" | "break_end";
  timestamp: string;
  breakPaid: boolean;
};

const databaseName = "chkdor-offline-attendance-v1";
const storeName = "entries";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("Este navegador no permite guardar checadas sin conexión."));
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) request.result.createObjectStore(storeName, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No se pudo abrir la cola local."));
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const request = action(transaction.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No se pudo actualizar la cola local."));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => { db.close(); reject(transaction.error); };
  });
}

export const listOfflineAttendance = async (userId: string) => (await run<OfflineAttendanceEntry[]>("readonly", (store) => store.getAll())).filter((entry) => entry.userId === userId);
export const claimLegacyOfflineAttendance = async (userId: string) => {
  const db = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.getAll();
    request.onsuccess = () => {
      for (const entry of request.result as OfflineAttendanceEntry[]) {
        if (!entry.userId) store.put({ ...entry, userId });
      }
    };
    request.onerror = () => { db.close(); reject(request.error ?? new Error("No se pudo recuperar la cola local.")); };
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error("No se pudo recuperar la cola local.")); };
  });
};
export const queueOfflineAttendance = (entry: OfflineAttendanceEntry) => run<IDBValidKey>("readwrite", (store) => store.put(entry));
export const removeOfflineAttendance = (id: string) => run<undefined>("readwrite", (store) => store.delete(id));
