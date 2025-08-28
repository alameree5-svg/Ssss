// Minimal IndexedDB helper for Sona Recruitment Office
const DB_NAME = 'sona_hr_db';
const DB_VERSION = 1;

const stores = {
  users: { keyPath: 'id', autoIncrement: true, idx: ['username', 'role'] },
  tempContracts: { keyPath: 'id', autoIncrement: true, idx: ['secondParty', 'empName', 'createdAt'] },
  permContracts: { keyPath: 'id', autoIncrement: true, idx: ['sponsorName', 'empName', 'start', 'end'] },
  payments: { keyPath: 'id', autoIncrement: true, idx: ['date', 'employee', 'method'] },
};

let dbPromise = null;

function openDB(){
  if(dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject)=>{
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev)=>{
      const db = ev.target.result;
      for(const [name, def] of Object.entries(stores)){
        if(!db.objectStoreNames.contains(name)){
          const os = db.createObjectStore(name, { keyPath: def.keyPath, autoIncrement: def.autoIncrement });
          (def.idx||[]).forEach(idx => os.createIndex(idx, idx));
        }
      }
    };
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  });
  return dbPromise;
}

async function txStore(name, mode='readonly'){
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function add(store, value){
  const s = await txStore(store, 'readwrite');
  return new Promise((resolve, reject)=>{
    const req = s.add(value);
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  });
}

export async function put(store, value){
  const s = await txStore(store, 'readwrite');
  return new Promise((resolve, reject)=>{
    const req = s.put(value);
    req.onsuccess = ()=>resolve(req.result);
    req.onerror = ()=>reject(req.error);
  });
}

export async function del(store, key){
  const s = await txStore(store, 'readwrite');
  return new Promise((resolve, reject)=>{
    const req = s.delete(key);
    req.onsuccess = ()=>resolve();
    req.onerror = ()=>reject(req.error);
  });
}

export async function getAll(store){
  const s = await txStore(store, 'readonly');
  return new Promise((resolve, reject)=>{
    const req = s.getAll();
    req.onsuccess = ()=>resolve(req.result || []);
    req.onerror = ()=>reject(req.error);
  });
}

export async function getByKey(store, key){
  const s = await txStore(store, 'readonly');
  return new Promise((resolve, reject)=>{
    const req = s.get(key);
    req.onsuccess = ()=>resolve(req.result || null);
    req.onerror = ()=>reject(req.error);
  });
}

export async function clearStore(store){
  const s = await txStore(store, 'readwrite');
  return new Promise((resolve, reject)=>{
    const req = s.clear();
    req.onsuccess = ()=>resolve();
    req.onerror = ()=>reject(req.error);
  });
}
