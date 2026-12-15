import type { User } from "@prisma/client";
import type { PredictionsService } from "../predictions/predictions.service";
import type { ProfitabilityService } from "../profitability/profitability.service";
import { buildReportEnrichmentData, mapHorizon } from "./reports-enrichment";

const user = { id: "user-1" } as User;
const start = new Date("2026-11-01T00:00:00.000Z");
const end = new Date("2026-11-30T23:59:59.000Z");

const profitability = {
  getFarmProfitability: jest.fn().mockRejectedValue(new Error("no data")),
  getAllBatches: jest.fn().mockResolvedValue([])
} as unknown as ProfitabilityService;

function predictionsReturning(predictions: unknown): PredictionsService {
  return {
    getPredictions: jest.fn().mockResolvedValue({
      generated_at: "2026-12-14T21:00:00.000Z",
      predictions
    })
  } as unknown as PredictionsService;
}

describe("mapHorizon", () => {
  it("returns null when the finance block or its sub-blocks are missing", () => {
    expect(mapHorizon(undefined, "30j")).toBeNull();
    expect(mapHorizon({}, "30j")).toBeNull();
    expect(mapHorizon({ revenue_estimates: null }, "60j")).toBeNull();
  });

  it("maps a complete horizon", () => {
    expect(
      mapHorizon(
        {
          revenue_estimates: { "30j": { amount: 1000 } },
          expense_projections: { "30j": { total: 400 } },
          profitability_forecast: { "30j": { margin: 600, margin_pct: 60 } }
        },
        "30j"
      )
    ).toEqual({ revenue: 1000, expenses: 400, margin: 600, marginPct: 60 });
  });
});

describe("buildReportEnrichmentData", () => {
  it("does not throw when Gemini omits finance sub-blocks (Sentry NODE-NESTJS-B)", async () => {
    const partial = {
      cheptel_predictions: {},
      finance_predictions: {},
      stock_predictions: {},
      gestation_predictions: {},
      sale_timing: {},
      alerts: []
    };

    const result = await buildReportEnrichmentData(
      user,
      "farm-1",
      start,
      end,
      profitability,
      predictionsReturning(partial)
    );

    expect(result.predictions.available).toBe(true);
    expect(result.predictions.financeForecast).toEqual({
      horizon30: null,
      horizon60: null,
      horizon90: null,
      cashFlowAlert: { hasAlert: false, message: null }
    });
    expect(result.predictions.saleTiming).toBeNull();
    expect(result.predictions.herdEvolution).toBeNull();
    expect(result.predictions.animalsReady30).toBeNull();
    expect(result.predictions.upcomingBirths).toEqual([]);
    expect(result.profitability.available).toBe(false);
  });

  it("keeps no predictions section when the service returns none", async () => {
    const result = await buildReportEnrichmentData(
      user,
      "farm-1",
      start,
      end,
      profitability,
      predictionsReturning(null)
    );
    expect(result.predictions.available).toBe(false);
    expect(result.predictions.financeForecast.horizon30).toBeNull();
  });
});
