/**
 * Fake Supabase pour tests unitaires de services (aucune base réelle).
 * Chaîne de requête thenable : toute séquence de méthodes se résout vers le
 * résultat configuré (queue ordonnée par appel).
 */

export interface FakeResult {
  data?: unknown
  error?: { code?: string; message: string } | null
  count?: number | null
}

export interface RecordedCall {
  table: string
  method: string
  args: unknown[]
}

function makeChain(result: FakeResult, log: RecordedCall[], table: string) {
  const chain: Record<string, unknown> = {}
  const methods = [
    "select",
    "insert",
    "update",
    "delete",
    "upsert",
    "order",
    "limit",
    "eq",
    "neq",
    "or",
    "not",
    "is",
    "in",
    "ilike",
  ]

  for (const method of methods) {
    chain[method] = (...args: unknown[]) => {
      log.push({ table, method, args })
      return chain
    }
  }

  const single = () => {
    log.push({ table, method: "single", args: [] })
    return chain
  }
  chain.single = single
  chain.maybeSingle = single

  chain.then = (
    onFulfilled: (value: FakeResult) => unknown,
    onRejected: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(onFulfilled, onRejected)

  return chain
}

export function makeFakeSupabase(resultsPerTable: Record<string, FakeResult[]>) {
  const queues: Record<string, FakeResult[]> = {}
  for (const [table, results] of Object.entries(resultsPerTable)) {
    queues[table] = [...results]
  }
  const log: RecordedCall[] = []

  const client = {
    from(table: string) {
      const queue = queues[table] ?? [{ data: null, error: null }]
      const result = queue.length > 1 ? (queue.shift() as FakeResult) : (queue[0] as FakeResult)
      return makeChain(result, log, table)
    },
    storage: {
      from(bucket: string) {
        return {
          upload: async (...args: unknown[]) => {
            log.push({ table: `storage:${bucket}`, method: "upload", args })
            return { data: { path: String(args[0]) }, error: null }
          },
          remove: async (...args: unknown[]) => {
            log.push({ table: `storage:${bucket}`, method: "remove", args })
            return { data: [], error: null }
          },
          createSignedUrl: async (...args: unknown[]) => {
            log.push({ table: `storage:${bucket}`, method: "createSignedUrl", args })
            return { data: { signedUrl: "https://signed.example/x" }, error: null }
          },
          getPublicUrl: (...args: unknown[]) => {
            log.push({ table: `storage:${bucket}`, method: "getPublicUrl", args })
            return { data: { publicUrl: "https://public.example/x" } }
          },
        }
      },
    },
    auth: {
      admin: {
        createUser: async (...args: unknown[]) => {
          log.push({ table: "auth.admin", method: "createUser", args })
          const configured = (queues["auth.admin"] ?? [])[0]
          if (configured?.error) return { data: null, error: configured.error }
          return { data: { user: { id: "new-user-uuid" } }, error: null }
        },
      },
    },
    _log: log,
  }

  return client
}
