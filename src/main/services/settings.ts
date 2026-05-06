import { safeStorage } from 'electron';
import type { ApiKeyStatus, SettingsSnapshot } from '@shared/settings';

interface StoreShape {
  apiKeyEncrypted?: string; // base64
  outputDir?: string;
}

// electron-store v10은 ESM-only. CJS 번들로 컴파일되는 메인 프로세스에선
// 동적 import로 우회 (G-005 연관: dependencies 위치는 OK).
let storePromise: Promise<{ get<K extends keyof StoreShape>(k: K): StoreShape[K]; set<K extends keyof StoreShape>(k: K, v: StoreShape[K]): void; delete<K extends keyof StoreShape>(k: K): void }> | null = null;

async function getStore() {
  if (!storePromise) {
    storePromise = (async () => {
      const mod = await import('electron-store');
      const Store = mod.default;
      return new Store<StoreShape>({ name: 'shorts-editor-settings' });
    })();
  }
  return storePromise;
}

function ensureSafeStorage(): void {
  // G-007: app.whenReady 이후에만 호출 + isEncryptionAvailable 검증
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(
      'OS 키체인을 사용할 수 없습니다. macOS는 키체인 잠금 해제, Linux는 적절한 백엔드(libsecret 등) 설치가 필요합니다.',
    );
  }
}

function maskApiKey(key: string): string {
  if (key.length <= 8) return '••••••••';
  return `${key.slice(0, 4)}••••••••${key.slice(-3)}`;
}

export async function getSnapshot(): Promise<SettingsSnapshot> {
  const store = await getStore();
  const encrypted = store.get('apiKeyEncrypted');
  const outputDir = store.get('outputDir');

  let apiKey: ApiKeyStatus;
  if (encrypted) {
    try {
      ensureSafeStorage();
      const decrypted = safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
      apiKey = { hasKey: true, maskedPreview: maskApiKey(decrypted) };
    } catch {
      // 복호화 실패: 키체인 잠금 등. hasKey=false로 처리해 사용자에게 재입력 유도.
      apiKey = { hasKey: false };
    }
  } else {
    apiKey = { hasKey: false };
  }

  return { apiKey, outputDir };
}

export async function saveApiKey(key: string): Promise<ApiKeyStatus> {
  const trimmed = key.trim();
  if (!trimmed) throw new Error('API 키가 비어 있습니다.');
  ensureSafeStorage();
  const encrypted = safeStorage.encryptString(trimmed).toString('base64');
  const store = await getStore();
  store.set('apiKeyEncrypted', encrypted);
  return { hasKey: true, maskedPreview: maskApiKey(trimmed) };
}

export async function clearApiKey(): Promise<{ cleared: true }> {
  const store = await getStore();
  store.delete('apiKeyEncrypted');
  return { cleared: true };
}

export async function getApiKeyPlain(): Promise<string | undefined> {
  // 메인 프로세스 내부 사용 전용 (Gemini 호출 등). 렌더러로는 절대 노출 X.
  const store = await getStore();
  const encrypted = store.get('apiKeyEncrypted');
  if (!encrypted) return undefined;
  ensureSafeStorage();
  return safeStorage.decryptString(Buffer.from(encrypted, 'base64'));
}

export async function setOutputDir(dir: string): Promise<{ dir: string }> {
  const trimmed = dir.trim();
  if (!trimmed) throw new Error('출력 폴더 경로가 비어 있습니다.');
  const store = await getStore();
  store.set('outputDir', trimmed);
  return { dir: trimmed };
}
