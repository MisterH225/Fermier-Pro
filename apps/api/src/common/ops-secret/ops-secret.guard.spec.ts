import { NotFoundException, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { OpsSecretGuard, type OpsSecretOptions } from "./ops-secret.guard";
import { MIN_OPS_SECRET_LENGTH } from "./ops-secret.util";

const SECRET = "s".repeat(MIN_OPS_SECRET_LENGTH);

describe("OpsSecretGuard", () => {
  let env: Record<string, string | undefined>;
  let options: OpsSecretOptions | undefined;

  const config = { get: jest.fn((key: string) => env[key]) };
  const reflector = {
    getAllAndOverride: jest.fn(() => options)
  } as unknown as Reflector;
  const guard = new OpsSecretGuard(reflector, config as never);

  function ctx(headers: Record<string, string | string[] | undefined>) {
    const req = {
      method: "POST",
      originalUrl: "/api/v1/internal/vet-profiles/v1/verify",
      ip: "10.0.0.1",
      headers
    };
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => req })
    } as never;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    env = { OPS_SECRET: SECRET };
    options = { secretEnv: "OPS_SECRET", header: "x-ops-secret" };
  });

  it("autorise avec le bon secret", () => {
    expect(guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toBe(true);
  });

  it("401 avec un mauvais secret ou sans en-tête", () => {
    expect(() => guard.canActivate(ctx({ "x-ops-secret": "nope" }))).toThrow(
      UnauthorizedException
    );
    expect(() => guard.canActivate(ctx({}))).toThrow(UnauthorizedException);
  });

  it("404 (désactivé) si le secret n'est pas configuré", () => {
    env = {};
    expect(() => guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toThrow(
      NotFoundException
    );
  });

  it("404 (désactivé) si le secret configuré est trop court", () => {
    env = { OPS_SECRET: "short" };
    expect(() => guard.canActivate(ctx({ "x-ops-secret": "short" }))).toThrow(
      NotFoundException
    );
  });

  it("404 si le flag d'activation n'est pas à true", () => {
    options = { ...options!, enabledFlagEnv: "OPS_ENABLED" };
    expect(() => guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toThrow(
      NotFoundException
    );
    env.OPS_ENABLED = "false";
    expect(() => guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toThrow(
      NotFoundException
    );
    env.OPS_ENABLED = "true";
    expect(guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toBe(true);
  });

  it("404 si la route n'a pas de métadonnées @OpsSecret (fail closed)", () => {
    options = undefined;
    expect(() => guard.canActivate(ctx({ "x-ops-secret": SECRET }))).toThrow(
      NotFoundException
    );
  });

  it("journalise chaque appel sans jamais écrire le secret", () => {
    const logSpy = jest
      .spyOn((guard as unknown as { logger: { log: () => void } }).logger, "log")
      .mockImplementation(() => undefined);
    const warnSpy = jest
      .spyOn((guard as unknown as { logger: { warn: () => void } }).logger, "warn")
      .mockImplementation(() => undefined);

    guard.canActivate(ctx({ "x-ops-secret": SECRET }));
    expect(() => guard.canActivate(ctx({ "x-ops-secret": "bad" }))).toThrow();

    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const written = [...logSpy.mock.calls, ...warnSpy.mock.calls]
      .flat()
      .join(" ");
    expect(written).toContain("10.0.0.1");
    expect(written).not.toContain(SECRET);
    logSpy.mockRestore();
    warnSpy.mockRestore();
  });
});
