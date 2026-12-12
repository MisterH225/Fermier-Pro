import { apiFetch } from "./api";

export type FarmGeoReviewReason =
  | "unresolved"
  | "conflict"
  | "approximate_point"
  | "fuzzy_locality";

export type FarmGeoReviewRow = {
  id: string;
  name: string;
  locationCity: string | null;
  locationSector: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  departmentCode: string | null;
  departmentName: string | null;
  statedDepartmentCode: string | null;
  statedDepartmentName: string | null;
  geoResolutionSource: string;
  geoMatchMethod: string | null;
  reasons: FarmGeoReviewReason[];
};

export type FarmGeoRecomputeResult = {
  applied: boolean;
  scanned: number;
  conflicts: number;
  changes: Array<{
    farmId: string;
    farmName: string;
    before: string | null;
    after: string | null;
    conflict: boolean;
  }>;
};

export function fetchFarmGeoReview(token: string, limit = 100) {
  return apiFetch<{ count: number; farms: FarmGeoReviewRow[] }>(
    `/admin/farms/geo-review?limit=${limit}`,
    token
  );
}

export function fetchDepartments(token: string) {
  return apiFetch<{ items: Array<{ code: string; name: string }> }>(
    "/admin/farms/geo/departments",
    token
  );
}

export function setFarmDepartment(
  token: string,
  farmId: string,
  departmentCode: string,
  note?: string
) {
  return apiFetch<{ id: string; departmentCode: string; departmentName: string }>(
    `/admin/farms/${encodeURIComponent(farmId)}/geo`,
    token,
    {
      method: "PATCH",
      body: JSON.stringify({ departmentCode, note: note?.trim() || undefined })
    }
  );
}

export function recomputeFarmGeo(token: string, apply: boolean) {
  return apiFetch<FarmGeoRecomputeResult>(
    `/admin/farms/geo/recompute?apply=${apply ? "true" : "false"}`,
    token,
    { method: "POST" }
  );
}
