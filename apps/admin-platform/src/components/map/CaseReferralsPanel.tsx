"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldAlert } from "lucide-react";
import {
  ApiError,
  acknowledgeAuthorityCaseReferral,
  closeAuthorityCaseReferral,
  fetchAuthorityCaseReferrals,
  type AuthorityCaseReferralDto
} from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

type Filter = "open" | "acknowledged" | "closed";

/**
 * Signalements de maladies à déclaration obligatoire pour la direction
 * départementale connectée (ou le superadmin). Masqué si le compte ne reçoit
 * pas de signalements.
 */
export function CaseReferralsPanel({ token }: { token: string }) {
  const t = useTranslations("caseReferrals");
  const [filter, setFilter] = useState<Filter>("open");
  const [items, setItems] = useState<AuthorityCaseReferralDto[] | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const reload = useCallback(async () => {
    try {
      const res = await fetchAuthorityCaseReferrals(token, filter);
      setItems(res.items);
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) {
        setHidden(true);
        return;
      }
      setError(t("loadError"));
    }
  }, [token, filter, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (hidden) return null;

  const acknowledge = async (id: string) => {
    setBusyId(id);
    try {
      await acknowledgeAuthorityCaseReferral(token, id);
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("actionError"));
    } finally {
      setBusyId(null);
    }
  };

  const close = async (
    row: AuthorityCaseReferralDto,
    decision: "confirmed" | "ruled_out"
  ) => {
    if (note.trim().length < 3) {
      setError(t("noteRequired"));
      return;
    }
    setBusyId(row.id);
    try {
      await closeAuthorityCaseReferral(token, row.id, {
        decision,
        diseaseCode: decision === "confirmed" ? row.diseaseCode : undefined,
        note: note.trim()
      });
      setClosingId(null);
      setNote("");
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("actionError"));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader className="space-y-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4" />
          {t("title")}
        </CardTitle>
        <p className="text-xs text-muted-foreground">{t("lead")}</p>
        <div className="flex gap-2">
          {(["open", "acknowledged", "closed"] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              onClick={() => setFilter(f)}
            >
              {t(`filter.${f}`)}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {items === null ? (
          <p className="text-sm text-muted-foreground">…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="space-y-3">
            {items.map((r) => (
              <li key={r.id} className="rounded-lg border p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{r.diseaseLabel}</p>
                  <Badge variant="outline">
                    {t(`confirmation.${r.confirmationStatus ?? "suspected"}`)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {r.departmentName ?? t("noDepartment")} ·{" "}
                  {new Date(r.createdAt).toLocaleDateString()}
                </p>
                {r.farm ? (
                  <p className="text-xs">
                    {t("farmLine", {
                      name: r.farm.name,
                      place: r.farm.locationCity ?? r.farm.address ?? "—",
                      owner: r.farm.ownerName ?? "—",
                      phone: r.farm.ownerPhone ?? "—"
                    })}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("anonymous")}</p>
                )}
                {r.status === "open" ? (
                  <Button
                    size="sm"
                    disabled={busyId === r.id}
                    onClick={() => void acknowledge(r.id)}
                  >
                    {t("acknowledge")}
                  </Button>
                ) : null}
                {r.status === "acknowledged" ? (
                  closingId === r.id ? (
                    <div className="space-y-2">
                      <Textarea
                        value={note}
                        placeholder={t("notePlaceholder")}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={busyId === r.id}
                          onClick={() => void close(r, "confirmed")}
                        >
                          {t("confirm")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === r.id}
                          onClick={() => void close(r, "ruled_out")}
                        >
                          {t("ruleOut")}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setClosingId(null);
                            setNote("");
                          }}
                        >
                          {t("cancel")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setClosingId(r.id);
                        setNote("");
                      }}
                    >
                      {t("recordOutcome")}
                    </Button>
                  )
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
