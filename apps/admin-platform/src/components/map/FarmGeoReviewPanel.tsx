"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MapPinned } from "lucide-react";
import { AdminSection } from "@/components/layout/AdminSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  fetchDepartments,
  fetchFarmGeoReview,
  recomputeFarmGeo,
  setFarmDepartment,
  type FarmGeoRecomputeResult,
  type FarmGeoReviewRow
} from "@/lib/farm-geo-api";

/**
 * Superadmin : fermes dont le rattachement départemental est douteux.
 * Le département décide quelle direction départementale sera prévenue.
 */
export function FarmGeoReviewPanel({ token }: { token: string }) {
  const t = useTranslations("farmGeo");
  const [rows, setRows] = useState<FarmGeoReviewRow[]>([]);
  const [count, setCount] = useState(0);
  const [departments, setDepartments] = useState<
    Array<{ code: string; name: string }>
  >([]);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [note, setNote] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FarmGeoRecomputeResult | null>(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([fetchFarmGeoReview(token), fetchDepartments(token)])
      .then(([review, depts]) => {
        setRows(review.farms);
        setCount(review.count);
        setDepartments(depts.items);
      })
      .catch(() => setError(t("loadError")));
  }, [token, t]);

  useEffect(() => {
    load();
  }, [load]);

  async function save(row: FarmGeoReviewRow) {
    const code = choice[row.id] ?? row.departmentCode ?? "";
    if (!code) return;
    setBusy(row.id);
    setError(null);
    try {
      await setFarmDepartment(token, row.id, code, note[row.id]);
      load();
    } catch {
      setError(t("saveError"));
    } finally {
      setBusy(null);
    }
  }

  async function recompute(apply: boolean) {
    setBusy(apply ? "apply" : "preview");
    setError(null);
    try {
      const res = await recomputeFarmGeo(token, apply);
      setPreview(res);
      if (apply) load();
    } catch {
      setError(t("saveError"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminSection
      icon={MapPinned}
      title={t("title")}
      description={t("subtitle", { count })}
      bare
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy != null}
            onClick={() => void recompute(false)}
          >
            {t("previewRecompute")}
          </Button>
          {preview && !preview.applied && preview.changes.length > 0 ? (
            <Button
              type="button"
              size="sm"
              disabled={busy != null}
              onClick={() => void recompute(true)}
            >
              {t("applyRecompute", { count: preview.changes.length })}
            </Button>
          ) : null}
        </div>

        {preview ? (
          <p className="text-xs text-muted-foreground">
            {t(preview.applied ? "recomputeApplied" : "recomputePreview", {
              scanned: preview.scanned,
              moved: preview.changes.length,
              conflicts: preview.conflicts
            })}
          </p>
        ) : null}

        {error ? <p className="text-sm text-red-700">{error}</p> : null}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((row) => (
              <Card key={row.id}>
                <CardContent className="pt-4 space-y-2 text-sm">
                  <p className="font-semibold">{row.name}</p>
                  <div className="flex flex-wrap gap-1">
                    {row.reasons.map((r) => (
                      <Badge key={r} variant="outline" className="text-xs">
                        {t(`reason.${r}`)}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("stated", {
                      place:
                        row.locationCity ?? row.address ?? t("none"),
                      department: row.statedDepartmentName ?? t("none")
                    })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("current", {
                      department: row.departmentName ?? t("none"),
                      method: row.geoMatchMethod
                        ? t(`method.${row.geoMatchMethod}`)
                        : t("none")
                    })}
                  </p>
                  <select
                    className="w-full rounded-md border px-2 py-1 text-sm bg-background"
                    value={choice[row.id] ?? row.departmentCode ?? ""}
                    onChange={(e) =>
                      setChoice((c) => ({ ...c, [row.id]: e.target.value }))
                    }
                    aria-label={t("department")}
                  >
                    <option value="">{t("pickDepartment")}</option>
                    {departments.map((d) => (
                      <option key={d.code} value={d.code}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder={t("notePlaceholder")}
                    value={note[row.id] ?? ""}
                    onChange={(e) =>
                      setNote((n) => ({ ...n, [row.id]: e.target.value }))
                    }
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      busy != null ||
                      !(choice[row.id] ?? row.departmentCode)
                    }
                    onClick={() => void save(row)}
                  >
                    {t("confirm")}
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AdminSection>
  );
}
