import type { RoutingProvider } from "./provider";

/** Cache mémoire borné avec expiration ; les appels en échec ne sont pas conservés. */
function memoize<T>(maxEntries: number, ttlMs: number) {
  const entries = new Map<string, { expires: number; value: Promise<T> }>();

  return (key: string, load: () => Promise<T>): Promise<T> => {
    const found = entries.get(key);
    if (found && found.expires > Date.now()) return found.value;

    const value = load();
    entries.delete(key);
    entries.set(key, { expires: Date.now() + ttlMs, value });
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function withCache(provider: RoutingProvider): RoutingProvider {
  const geocodes = memoize<Awaited<ReturnType<RoutingProvider["geocode"]>>>(500, DAY_MS);
  // Un itinéraire pèse plusieurs milliers de points : on en garde peu.
  const routes = memoize<Awaited<ReturnType<RoutingProvider["route"]>>>(50, DAY_MS);

  return {
    geocode: (query) => geocodes(query.trim().toLowerCase(), () => provider.geocode(query.trim())),
    route: (origin, destination) =>
      routes(`${origin.lon},${origin.lat};${destination.lon},${destination.lat}`, () =>
        provider.route(origin, destination),
      ),
  };
}
