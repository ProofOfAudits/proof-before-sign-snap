/**
 * Task 8 stub for builds without POA_TASK8_PREVIEW=1. scripts/snap-dependencies.mjs swaps ./poa/index.ts for this
 * file in the release build, so the default bundle carries no Task 8 code (same mechanism as monitoring).
 */
import type { Task8Config } from './config';

export function readBuildConfig(): Pick<Task8Config, 'enabled'> {
  return { enabled: false };
}
export const PRIVACY_TEXT = '';
export function previewPrivacySection(): null {
  return null;
}
export function isPreviewEvent(): boolean {
  return false;
}
export function previewTransaction(): never {
  throw new Error('task8_disabled');
}
export function handlePreviewInput(): never {
  throw new Error('task8_disabled');
}
