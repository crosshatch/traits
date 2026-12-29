import * as OfflineProvider from "./OfflineProvider.ts"

globalThis.fetch = OfflineProvider.fetch
