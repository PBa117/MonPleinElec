import { describe, expect, it, vi } from "vitest";
import { clientKey, createRateLimiter } from "@/lib/rate-limit";
import { withCache } from "@/lib/routing/cache";
import type { RoutingProvider } from "@/lib/routing/provider";

describe("createRateLimiter", () => {
  it("bloque au-delà du maximum puis rouvre après la fenêtre", () => {
    let time = 0;
    const limiter = createRateLimiter(2, 60_000, () => time);
    expect(limiter.take("a")).toBe(0);
    expect(limiter.take("a")).toBe(0);
    expect(limiter.take("a")).toBe(60);
    expect(limiter.take("b")).toBe(0);
    time = 60_000;
    expect(limiter.take("a")).toBe(0);
  });

  it("privilégie l'en-tête App Hosting, sinon la dernière adresse transmise", () => {
    expect(clientKey(new Headers({ "x-fah-client-ip": "1.1.1.1" }))).toBe("1.1.1.1");
    expect(clientKey(new Headers({ "x-forwarded-for": "6.6.6.6, 2.2.2.2" }))).toBe("2.2.2.2");
    expect(clientKey(new Headers())).toBe("unknown");
  });
});

describe("withCache", () => {
  it("réutilise une réponse et ne conserve pas les échecs", async () => {
    const geocode = vi
      .fn<RoutingProvider["geocode"]>()
      .mockRejectedValueOnce(new Error("panne"))
      .mockResolvedValue([{ label: "Paris", lon: 2, lat: 48 }]);
    const provider = withCache({ geocode, route: vi.fn() });

    await expect(provider.geocode("Paris")).rejects.toThrow("panne");
    await provider.geocode("Paris");
    await provider.geocode(" paris ");
    expect(geocode).toHaveBeenCalledTimes(2);
  });
});
