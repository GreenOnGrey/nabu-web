import { describe, expect, it } from "vitest";
import { connectionStatus } from "./Connections";

describe("connection access status", () => {
  it("FTR.NAB.CMN-0001 CAT-16 maps every state to one footer", () => {
    const base = { connected: true, mode: "personal" as const, expiresAt: null };
    expect(connectionStatus({ ...base, accessState: "valid", expiresAt: "2026-12-05T12:00:00Z" })).toEqual({ key: "connections.expiresAt", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "no_expiry" })).toEqual({ key: "connections.noExpiry", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "expired" })).toEqual({ key: "connections.expired", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "reconnect" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, mode: "platform", accessState: "none" })).toEqual({ key: "connections.sharedAccess", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "none" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, accessState: "valid" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, connected: false, accessState: "none" })).toBeNull();
  });
});
