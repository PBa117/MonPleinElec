/**
 * Normalisation des noms d'opérateurs — CDC v2 §7.2.
 * Les noms bruts ODRE varient (casse, accents, suffixes d'interopérabilité
 * "| FR*XXX"). On les ramène à une forme canonique avant résolution.
 * Module pur.
 */

/** Forme canonique d'un nom brut : minuscules, sans accents ni suffixes. */
export function normalizeOperatorName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\|\s*[a-z]{2}\*[a-z0-9]+/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type OperatorAliases = Record<string, string[]>;

/**
 * Résout un nom brut vers un identifiant d'opérateur canonique.
 * Retourne null si l'opérateur n'est pas dans la table (rapport d'import).
 */
export function resolveOperator(raw: string, aliases: OperatorAliases): string | null {
  const normalized = normalizeOperatorName(raw);
  if (!normalized) return null;
  for (const [operatorId, names] of Object.entries(aliases)) {
    if (names.some((name) => normalizeOperatorName(name) === normalized)) {
      return operatorId;
    }
  }
  return null;
}
