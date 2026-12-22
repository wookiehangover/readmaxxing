import { z } from "zod";

export const SyncedSettingsSchema = z.object({
  updatedAt: z.number().optional(),
});

export type SyncedSettings = z.infer<typeof SyncedSettingsSchema>;

const SyncedPreferencesSchema = SyncedSettingsSchema.omit({ updatedAt: true });
export const SYNCED_SETTINGS_KEYS = SyncedPreferencesSchema.keyof().options;

export function pickSyncedSettings(input: unknown): Record<string, unknown> | null {
  const result = SyncedPreferencesSchema.safeParse(input);
  if (!result.success || Object.keys(result.data).length === 0) return null;
  return result.data;
}
