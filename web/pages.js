// 올린 악보의 쪽 그림을 이 기기(IndexedDB)에 남겨, 나중에 원본을 보며 고칠 수 있게 한다.
const open = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open("recorder-class", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("pages");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

// 저장할 수 없는 브라우저에서는 조용히 넘어간다
async function run(mode, action) {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("pages", mode);
      const request = action(transaction.objectStore("pages"));
      transaction.oncomplete = () => (db.close(), resolve(request.result));
      transaction.onabort = transaction.onerror = () => (db.close(), reject(transaction.error));
    });
  } catch {
    return undefined;
  }
}

export const savePages = (id, blobs) => run("readwrite", (store) => store.put(blobs, id));
export const loadPages = async (id) => (await run("readonly", (store) => store.get(id))) ?? [];
export const removePages = (id) => run("readwrite", (store) => store.delete(id));
