import { describe, expect, it } from "vitest";
import { cardActions, connectAction, connectionStatus } from "./Connections";

describe("connection access status", () => {
  it("FTR.NAB.CMN-0001 CAT-16 maps every state to one footer", () => {
    const base = { connected: true, mode: "personal" as const, expiresAt: null, type: "mcp" as const };
    expect(connectionStatus({ ...base, accessState: "valid", expiresAt: "2026-12-05T12:00:00Z" })).toEqual({ key: "connections.expiresAt", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "no_expiry" })).toEqual({ key: "connections.noExpiry", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "expired" })).toEqual({ key: "connections.expired", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "reconnect" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, mode: "platform", accessState: "none" })).toEqual({ key: "connections.sharedAccess", tone: "muted" });
    expect(connectionStatus({ ...base, accessState: "none" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, accessState: "valid" })).toEqual({ key: "connections.reconnectRequired", tone: "err-t" });
    expect(connectionStatus({ ...base, connected: false, accessState: "none" })).toBeNull();
    // a connected skill or context has no personal credential: no footer
    expect(connectionStatus({ ...base, type: "skill", mode: null, accessState: "none" })).toBeNull();
    expect(connectionStatus({ ...base, type: "context", mode: null, accessState: "none" })).toBeNull();
  });
});

describe("the actions of a catalog card", () => {
  it("FTR.NAB.CMN-0001 CAT-12: a refused access is renewed, not revoked, and its state is drawn once", () => {
    const healthy = { connected: true, needsReconnect: false };
    expect(cardActions(healthy)).toEqual({ state: true, reconnect: false, revoke: true, connect: false });
    expect(cardActions({ ...healthy, needsReconnect: true })).toEqual({ state: false, reconnect: true, revoke: false, connect: false });
    expect(cardActions({ connected: false, needsReconnect: false })).toEqual({ state: true, reconnect: false, revoke: false, connect: true });
  });
});

describe("one context per user", () => {
  it("FTR.NAB.CMN-0011 CTX-19, CTX-20: a second context asks to replace the current one", () => {
    const first = { id: "a", type: "context" as const };
    const second = { id: "b", type: "context" as const };
    const mcp = { id: "c", type: "mcp" as const };
    // nothing connected: a plain connect
    expect(connectAction(first, null)).toBe("connect");
    // the same context again: not a replacement
    expect(connectAction(first, first)).toBe("connect");
    // another context: the dialog
    expect(connectAction(second, first)).toBe("replace");
    // an MCP item is never replaced by a context
    expect(connectAction(mcp, first)).toBe("connect");
    expect(connectAction(second, mcp)).toBe("connect");
  });
});
