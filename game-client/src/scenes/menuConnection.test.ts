import { describe, expect, it, vi } from "vitest";
import type { ConnectionStatus } from "@/utils/class/SocketManager";
import { menuConnectionView, reconnectOnArrival } from "./menuConnection";

describe("menuConnectionView (FS-R6EYZ R15: the menu's primary button by the socket's status)", () => {
  it.each([
    ["connected", "enter"],
    ["connecting", null],
    ["disconnected", "reconnect"],
    ["error", "reconnect"],
  ] as const)("should offer %s the press %s", (status, press) => {
    expect(menuConnectionView(status).press).toBe(press);
  });
});

describe("reconnectOnArrival (FS-R6EYZ R14: the menu reconnects when it comes up with the socket down)", () => {
  it.each([
    ["disconnected", 1],
    ["error", 1],
    ["connected", 0],
    ["connecting", 0],
  ] as const)("should reconnect from the menu %s: %i time(s)", (status, times) => {
    const socket = {
      getConnectionStatus: (): ConnectionStatus => status,
      reconnectFromMenu: vi.fn(),
    };
    reconnectOnArrival(socket);
    expect(socket.reconnectFromMenu).toHaveBeenCalledTimes(times);
  });
});
