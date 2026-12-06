import { get, set } from "idb-keyval";
import type { UseStore } from "idb-keyval";
import { StorageError } from "~/lib/errors";
import { getLocationsStore } from "~/lib/sync/stores";

export interface LocationCacheServiceStores {
  readonly locationsStore: UseStore;
}

export function makeLocationCacheService(stores: LocationCacheServiceStores) {
  const { locationsStore } = stores;
  return {
    async saveLocations(bookId: string, json: string) {
      try {
        await set(bookId, json, locationsStore);
      } catch (cause) {
        throw new StorageError({ operation: "saveLocations", cause });
      }
    },

    async getLocations(bookId: string) {
      try {
        return (await get<string>(bookId, locationsStore)) ?? null;
      } catch (cause) {
        throw new StorageError({ operation: "getLocations", cause });
      }
    },
  };
}

export const LocationCacheService = makeLocationCacheService({
  locationsStore: getLocationsStore(),
});
