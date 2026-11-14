export type OfflineAttendanceEntry = {
  id: string;
  clientId: string;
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

export const listOfflineAttendance = () => run<OfflineAttendanceEntry[]>("readonly", (store) => store.getAll());
export const queueOfflineAttendance = (entry: OfflineAttendanceEntry) => run<IDBValidKey>("readwrite", (store) => store.put(entry));
export const removeOfflineAttendance = (id: string) => run<undefined>("readwrite", (store) => store.delete(id));
