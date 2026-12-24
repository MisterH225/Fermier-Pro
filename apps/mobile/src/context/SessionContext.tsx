import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import type {
  AuthMeResponse,
  ClientConfigDto,
  ClientPlatformFeesDto,
  PlatformModuleDto,
  SupportContactDto
} from "../lib/api";
import { DEFAULT_PLATFORM_FEES, fetchAuthMe, fetchClientConfig } from "../lib/api";
import { formatApiError } from "../lib/apiErrors";
import { queryClient } from "../lib/queryClient";
import { resetNavigationToProfileHome } from "../lib/profileNavigationReset";
const STORAGE_PROFILE_KEY = "@fermier_pro/active_profile_id";
const AUTH_ME_CACHE_KEY = "@fermier_pro/auth_me_cache";

function isTransientAuthMeError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("internal server error") ||
    msg.includes("503") ||
    msg.includes("502") ||
    msg.includes("504")
  );
}

async function fetchAuthMeResilient(
  accessToken: string,
  activeProfileId?: string
) {
  const maxAttempts = 3;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fetchAuthMe(accessToken, activeProfileId);
    } catch (err) {
      lastErr = err;
      if (!isTransientAuthMeError(err) || attempt === maxAttempts - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastErr;
}

const DEFAULT_CLIENT_FEATURES: ClientConfigDto["features"] = {
  marketplace: true,
  chat: true,
  vetConsultations: true,
  tasks: true,
  finance: true,
  housing: true,
  feedStock: true,
  wallet: true
};

type SessionContextValue = {
  accessToken: string;
  signOut: () => Promise<void>;
  /** GET /auth/me (profils + profil actif côté API si header envoyé) */
  authMe: AuthMeResponse | null;
  authLoading: boolean;
  authError: string | null;
  activeProfileId: string | null;
  setActiveProfileId: (id: string | null) => Promise<void>;
  refreshAuthMe: () => Promise<void>;
  /** Recharge session / profils depuis l’API (ex. après erreur réseau). */
  reloadAuth: () => Promise<void>;
  /** GET /config/client — défaut tout activé si échec réseau */
  clientFeatures: ClientConfigDto["features"];
  platformModules: PlatformModuleDto[];
  /** Recharge les feature flags / modules plateforme (ex. mills). */
  refreshClientConfig: () => Promise<void>;
  /** Coordonnées support (téléphone / Telegram) depuis `/config/client`. */
  supportContact: SupportContactDto;
  /** Taux de commission plateforme (aperçu vendeur / véto). */
  platformFees: ClientPlatformFeesDto;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function isSelectableProfile(p: {
  profileStatus?: string | null;
}): boolean {
  return (p.profileStatus ?? "active") === "active";
}

function pickDefaultProfileId(me: AuthMeResponse): string | null {
  const selectable = me.profiles.filter(isSelectableProfile);
  if (me.activeProfile && isSelectableProfile(me.activeProfile)) {
    return me.activeProfile.id;
  }
  const def = selectable.find((p) => p.isDefault);
  if (def) {
    return def.id;
  }
  return selectable[0]?.id ?? null;
}

export function SessionProvider({
  accessToken,
  signOut: signOutProp,
  children
}: {
  accessToken: string;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const [authMe, setAuthMe] = useState<AuthMeResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeProfileId, setActiveProfileIdState] = useState<string | null>(
    null
  );
  const [clientFeatures, setClientFeatures] =
    useState<ClientConfigDto["features"]>(DEFAULT_CLIENT_FEATURES);
  const [platformModules, setPlatformModules] = useState<PlatformModuleDto[]>(
    []
  );
  const [supportContact, setSupportContact] = useState<SupportContactDto>({
    phone: null,
    telegramUrl: null
  });
  const [platformFees, setPlatformFees] =
    useState<ClientPlatformFeesDto>(DEFAULT_PLATFORM_FEES);

  const refreshClientConfig = useCallback(async () => {
    try {
      const cfg = await fetchClientConfig();
      setClientFeatures(cfg.features);
      setPlatformModules(cfg.modules ?? []);
      setSupportContact(cfg.support ?? { phone: null, telegramUrl: null });
      setPlatformFees(cfg.fees ?? DEFAULT_PLATFORM_FEES);
    } catch {
      /* conserve le dernier état connu en cas d'échec réseau */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchClientConfig()
      .then((cfg) => {
        if (!cancelled) {
          setClientFeatures(cfg.features);
          setPlatformModules(cfg.modules ?? []);
          setSupportContact(
            cfg.support ?? { phone: null, telegramUrl: null }
          );
          setPlatformFees(cfg.fees ?? DEFAULT_PLATFORM_FEES);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setClientFeatures({ ...DEFAULT_CLIENT_FEATURES });
          setPlatformModules([]);
          setSupportContact({ phone: null, telegramUrl: null });
          setPlatformFees(DEFAULT_PLATFORM_FEES);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const bootstrap = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const stored = await AsyncStorage.getItem(STORAGE_PROFILE_KEY);
      const initial = await fetchAuthMeResilient(accessToken);
      const selectableIds = new Set(
        initial.profiles.filter(isSelectableProfile).map((p) => p.id)
      );
      /** Dernier profil choisi (AsyncStorage), puis défaut serveur — actifs seulement. */
      const fromServer = pickDefaultProfileId(initial);
      let chosen: string | null = null;
      if (stored && selectableIds.has(stored)) {
        chosen = stored;
      } else if (fromServer) {
        chosen = fromServer;
      } else {
        chosen = pickDefaultProfileId(initial);
      }
      if (chosen && !selectableIds.has(chosen)) {
        chosen = pickDefaultProfileId(initial);
      }
      if (chosen) {
        await AsyncStorage.setItem(STORAGE_PROFILE_KEY, chosen);
        const withProfile = await fetchAuthMeResilient(accessToken, chosen);
        setAuthMe(withProfile);
        setActiveProfileIdState(chosen);
        await AsyncStorage.setItem(
          AUTH_ME_CACHE_KEY,
          JSON.stringify({ me: withProfile, profileId: chosen })
        );
      } else {
        setAuthMe(initial);
        setActiveProfileIdState(null);
        await AsyncStorage.setItem(
          AUTH_ME_CACHE_KEY,
          JSON.stringify({ me: initial, profileId: null })
        );
      }
    } catch (e) {
      const cachedRaw = await AsyncStorage.getItem(AUTH_ME_CACHE_KEY);
      if (cachedRaw) {
        try {
          const cached = JSON.parse(cachedRaw) as {
            me: AuthMeResponse;
            profileId: string | null;
          };
          setAuthMe(cached.me);
          setActiveProfileIdState(cached.profileId);
          setAuthError(null);
        } catch {
          setAuthError(formatApiError(e));
          setAuthMe(null);
          setActiveProfileIdState(null);
        }
      } else {
        setAuthError(formatApiError(e));
        setAuthMe(null);
        setActiveProfileIdState(null);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const refreshAuthMe = useCallback(async () => {
    try {
      setAuthError(null);
      const me = activeProfileId
        ? await fetchAuthMe(accessToken, activeProfileId)
        : await fetchAuthMe(accessToken);
      setAuthMe(me);
      await AsyncStorage.setItem(
        AUTH_ME_CACHE_KEY,
        JSON.stringify({ me, profileId: activeProfileId })
      );
    } catch (e) {
      setAuthError(formatApiError(e));
    }
  }, [accessToken, activeProfileId]);

  useEffect(() => {
    const onAppState = (state: AppStateStatus) => {
      if (state === "active") {
        void refreshAuthMe();
        void refreshClientConfig();
      }
    };
    const sub = AppState.addEventListener("change", onAppState);
    return () => sub.remove();
  }, [refreshAuthMe, refreshClientConfig]);

  useEffect(() => {
    if (authMe?.vetProfessional?.verificationStatus !== "pending") {
      return;
    }
    const id = setInterval(() => {
      void refreshAuthMe();
    }, 30_000);
    return () => clearInterval(id);
  }, [authMe?.vetProfessional?.verificationStatus, refreshAuthMe]);

  const reloadAuth = useCallback(async () => {
    await bootstrap();
  }, [bootstrap]);

  const setActiveProfileId = useCallback(
    async (id: string | null) => {
      setAuthError(null);
      setActiveProfileIdState(id);
      queryClient.removeQueries();
      if (id) {
        await AsyncStorage.setItem(STORAGE_PROFILE_KEY, id);
        try {
          const me = await fetchAuthMe(accessToken, id);
          setAuthMe(me);
          const profileType =
            me.activeProfile?.type ??
            me.profiles.find((p) => p.id === id)?.type;
          resetNavigationToProfileHome(profileType);
          await AsyncStorage.setItem(
            AUTH_ME_CACHE_KEY,
            JSON.stringify({ me, profileId: id })
          );
        } catch (e) {
          setAuthError(formatApiError(e));
        }
      } else {
        await AsyncStorage.removeItem(STORAGE_PROFILE_KEY);
        try {
          const me = await fetchAuthMe(accessToken);
          setAuthMe(me);
          resetNavigationToProfileHome(me.activeProfile?.type);
          await AsyncStorage.setItem(
            AUTH_ME_CACHE_KEY,
            JSON.stringify({ me, profileId: null })
          );
        } catch (e) {
          setAuthError(formatApiError(e));
        }
      }
    },
    [accessToken]
  );

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem(STORAGE_PROFILE_KEY).catch(() => undefined);
    await AsyncStorage.removeItem(AUTH_ME_CACHE_KEY).catch(() => undefined);
    await signOutProp();
  }, [signOutProp]);

  const value = useMemo<SessionContextValue>(
    () => ({
      accessToken,
      signOut,
      authMe,
      authLoading,
      authError,
      activeProfileId,
      setActiveProfileId,
      refreshAuthMe,
      reloadAuth,
      clientFeatures,
      platformModules,
      refreshClientConfig,
      supportContact,
      platformFees
    }),
    [
      accessToken,
      signOut,
      authMe,
      authLoading,
      authError,
      activeProfileId,
      setActiveProfileId,
      refreshAuthMe,
      reloadAuth,
      clientFeatures,
      platformModules,
      refreshClientConfig,
      supportContact,
      platformFees
    ]
  );

  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  );
}

/** Session si un `SessionProvider` est monté, sinon `null` (composants du kit). */
export function useOptionalSession() {
  return useContext(SessionContext);
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession hors SessionProvider");
  }
  return ctx;
}
