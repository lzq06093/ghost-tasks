// Public entry point of the storage layer. Other layers import storage only
// through this module.

export type { StorageLike, LoadResult, SaveResult, StoredStateCheck } from './types.ts'
export { STORAGE_KEY, BACKUP_KEY_PREFIX, FOG_HINT_SEEN_KEY } from './keys.ts'
export { validateStoredState } from './validate.ts'
export { load } from './load.ts'
export { save } from './save.ts'
export { browserStorage } from './browser-storage.ts'

export { readFogHintSeen, writeFogHintSeen, clearFogHintSeen } from './fog-hint.ts'
