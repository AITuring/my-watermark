import { clearFileSession } from '@/utils/file-storage';

const FILE_KEY = 'integrated-workbench-files-v1';
const META_KEY = 'integrated-workbench-session-v1';

export type LogoResource = { file: File; url: string };
export type SourceResource = { file: File; url: string };

export async function clearWorkbenchSession() {
  try {
    window.localStorage.removeItem(META_KEY);
  } catch {
    // Ignore storage cleanup errors.
  }
  await clearFileSession(FILE_KEY);
}
