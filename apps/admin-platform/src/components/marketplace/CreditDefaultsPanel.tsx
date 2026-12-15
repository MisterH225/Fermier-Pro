"use client";

import { currencyDisplayLabel } from "@/lib/currency";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  adminReviewCreditDefault,
  fetchAdminCreditDefaults,
  type AdminCreditDefaultFilter,
  type AdminCreditDefaultRow
} from "@/lib/api";
import { FilterPills } from "@/components/layout/FilterPills";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";

const FILTERS = ["contested", "active", "all"] as const;

type Props = {
  token: string;
};

function money(v: number, currency: string): string {
  if (!Number.isFinite(v)) return "—";
  return `${Math.round(v).toLocaleString("fr-FR")} ${currencyDisplayLabel(currency)}`;
}

/** Impayés crédit : revue des contestations acheteur (maintenir / annuler). */
export function CreditDefaultsPanel({ token }: Props) {
  const t = useTranslations("marketplace");
  const [filter, setFilter] = useState<AdminCreditDefaultFilter>("contested");
  const [rows, setRows] = useState<AdminCreditDefaultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows((await fetchAdminCreditDefaults(token, filter)) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("loadError"));
    } finally {
      setLoading(false);
    }
  }, [token, filter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (
    row: AdminCreditDefaultRow,
    outcome: "upheld" | "overturned"
  ) => {
    const question =
      outcome === "overturned"
        ? t("creditDefaults.confirmOverturn")
        : t("creditDefaults.confirmUphold");
    if (!window.confirm(question)) return;
    setBusyId(row.id);
    setError(null);
    try {
      await adminReviewCreditDefault(token, row.id, outcome, notes[row.id]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("creditDefaults.reviewError"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("creditDefaults.lead")}</p>
      <FilterPills
        items={[...FILTERS]}
        value={filter}
        onChange={setFilter}
        label={(id) => t(`creditDefaults.filter.${id}`)}
      />
      {error ? (
        <p className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="text-muted-foreground">{t("loading")}</p>
      ) : rows.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            {t("creditDefaults.empty")}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("creditDefaults.colListing")}</TableHead>
                  <TableHead>{t("creditDefaults.colBuyer")}</TableHead>
                  <TableHead>{t("creditDefaults.colSeller")}</TableHead>
                  <TableHead className="text-right">
                    {t("creditDefaults.colAmount")}
                  </TableHead>
                  <TableHead>{t("creditDefaults.colDeclared")}</TableHead>
                  <TableHead>{t("creditDefaults.colStatus")}</TableHead>
                  <TableHead>{t("creditDefaults.colContest")}</TableHead>
                  <TableHead>{t("creditDefaults.colActions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const reviewable =
                    row.status === "contested" && !row.reviewedAt;
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium max-w-[180px] truncate">
                        {row.listingTitle}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.buyer?.fullName ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {row.seller?.fullName ?? "—"}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {money(row.balanceAmount, row.currency)}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {row.declaredAt
                          ? new Date(row.declaredAt).toLocaleDateString("fr-FR")
                          : "—"}
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {t(`creditDefaults.status.${row.status}`)}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm max-w-[280px] whitespace-pre-wrap">
                        {row.contestReason ?? "—"}
                        {row.reviewNotes ? (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            {row.reviewNotes}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {reviewable ? (
                          <div className="flex min-w-[220px] flex-col gap-2">
                            <textarea
                              className="min-h-[60px] rounded-md border border-input bg-background px-2 py-1 text-sm"
                              placeholder={t("creditDefaults.notesPlaceholder")}
                              maxLength={2000}
                              value={notes[row.id] ?? ""}
                              onChange={(e) =>
                                setNotes((prev) => ({
                                  ...prev,
                                  [row.id]: e.target.value
                                }))
                              }
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyId === row.id}
                                onClick={() => void review(row, "overturned")}
                              >
                                {busyId === row.id
                                  ? t("creditDefaults.saving")
                                  : t("creditDefaults.overturn")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyId === row.id}
                                onClick={() => void review(row, "upheld")}
                              >
                                {t("creditDefaults.uphold")}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-sm text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
