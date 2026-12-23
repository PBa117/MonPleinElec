/**
 * Limitation de débit en mémoire (fenêtre glissante). Les compteurs sont propres à chaque
 * instance du serveur : ce garde-fou freine les abus courants, sans remplacer un pare-feu applicatif.
 */

export function createRateLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();

  return {
    /** Enregistre un appel. Retourne 0 s'il est accepté, sinon le délai d'attente en secondes. */
    take(key: string): number {
      const time = now();
      const recent = (hits.get(key) ?? []).filter((t) => time - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return Math.max(1, Math.ceil((recent[0]! + windowMs - time) / 1000));
      }
      recent.push(time);
      hits.set(key, recent);
      if (hits.size > 5000) hits.delete(hits.keys().next().value!);
      return 0;
    },
  };
}

/** Adresse du visiteur telle que transmise par Firebase App Hosting. */
export function clientKey(headers: Headers): string {
  return (
    headers.get("x-fah-client-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "unknown"
  );
}

const perClient = createRateLimiter(10, 60_000);
const perInstance = createRateLimiter(60, 60_000);

export function checkEstimateRate(headers: Headers): number {
  return perClient.take(clientKey(headers)) || perInstance.take("all");
}
