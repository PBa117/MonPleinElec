import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeOperatorName, resolveOperator } from "@/core/operators";

const aliases = JSON.parse(
  fs.readFileSync(path.resolve(import.meta.dirname, "../../data/operators/aliases.json"), "utf8"),
);

describe("normalizeOperatorName", () => {
  it("met en minuscules et retire les accents", () => {
    expect(normalizeOperatorName("ENGIE Vianéo")).toBe("engie vianeo");
  });

  it("retire les suffixes d'interopérabilité | FR*XXX", () => {
    expect(normalizeOperatorName("Atlante | FR*ATL")).toBe("atlante");
    expect(normalizeOperatorName("Freshmile | FR*FR1")).toBe("freshmile");
  });

  it("normalise la ponctuation en espaces", () => {
    expect(normalizeOperatorName("Power  Dot-France")).toBe("power dot france");
  });
});

describe("resolveOperator", () => {
  it("résout les variantes connues vers l'identifiant canonique", () => {
    expect(resolveOperator("IONITY", aliases)).toBe("ionity");
    expect(resolveOperator("Ionity", aliases)).toBe("ionity");
    expect(resolveOperator("LIDL France", aliases)).toBe("lidl");
    expect(resolveOperator("Lidl France", aliases)).toBe("lidl");
    expect(resolveOperator("Power Dot France", aliases)).toBe("powerdot");
    expect(resolveOperator("TotalEnergies Marketing France", aliases)).toBe("totalenergies");
    expect(resolveOperator("Atlante | FR*ATL", aliases)).toBe("atlante");
    expect(resolveOperator("NW IECharge", aliases)).toBe("iecharge");
    expect(resolveOperator("Fastned France", aliases)).toBe("fastned");
    expect(resolveOperator("ENGIE Vianeo", aliases)).toBe("engie-vianeo");
    expect(resolveOperator("Allego", aliases)).toBe("allego");
    expect(resolveOperator("Electra", aliases)).toBe("electra");
  });

  it("retourne null pour un opérateur inconnu ou vide", () => {
    expect(resolveOperator("Bouygues Energies & Services", aliases)).toBeNull();
    expect(resolveOperator("", aliases)).toBeNull();
  });
});
