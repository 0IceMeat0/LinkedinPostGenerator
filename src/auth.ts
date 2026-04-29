import fs from 'fs';
import path from 'path';

const STORAGE_PATH = path.join(process.cwd(), 'authorized_users.json');

interface AuthStore {
  userIds: number[];
}

function readStore(): AuthStore {
  try {
    if (!fs.existsSync(STORAGE_PATH)) {
      return { userIds: [] };
    }
    const raw = fs.readFileSync(STORAGE_PATH, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { userIds: [] };
  }
}

function writeStore(store: AuthStore): void {
  fs.writeFileSync(STORAGE_PATH, JSON.stringify(store, null, 2));
}

export function isAuthorized(userId: number): boolean {
  const store = readStore();
  return store.userIds.includes(userId);
}

export function listAuthorized(): number[] {
  return readStore().userIds;
}

export function authorize(userId: number): void {
  const store = readStore();
  if (!store.userIds.includes(userId)) {
    store.userIds.push(userId);
    writeStore(store);
  }
}

export function revoke(userId: number): void {
  const store = readStore();
  store.userIds = store.userIds.filter((id) => id !== userId);
  writeStore(store);
}
