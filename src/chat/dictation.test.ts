// FTR.NAB.CHAT-0007 qa: STR-13
import { describe, expect, it, vi } from "vitest";
import { dictationURL, openDictation, streamBase } from "./dictation";

/** The WebSocket of the api, driven by the test. */
class FakeSocket {
  static last: FakeSocket;
  readyState = 0;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: (string | ArrayBuffer)[] = [];

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(data: string | ArrayBuffer) {
    this.sent.push(data);
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.();
  }

  open() {
    this.readyState = 1;
    this.onopen?.();
  }

  push(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const connect = (url: string) => new FakeSocket(url) as unknown as WebSocket;

describe("live dictation (FTR.NAB.CHAT-0007 R1, R2)", () => {
  it("STR-06 asks the stream of the api on the ws scheme of the page", () => {
    expect(dictationURL("ru", "https://nabu.example.org")).toBe("wss://nabu.example.org/api/v1/voice/stream?language=ru");
    expect(dictationURL("en", "http://localhost:5173/")).toBe("ws://localhost:5173/api/v1/voice/stream?language=en");
    // FTR.NAB.CHAT-0007 tech §4: the stream goes to the API of the build, not to the site that serves the page
    expect(dictationURL("ru", "https://nabu-api.paas-lab.example")).toBe("wss://nabu-api.paas-lab.example/api/v1/voice/stream?language=ru");
  });

  it("STR-13 the API of the build wins over the origin of the page", () => {
    // a stand whose site and API are two domains: /api/* of the site is its own page, not the proxy
    expect(streamBase("https://nabu-api.example.org", "https://nabu.example.org")).toBe("https://nabu-api.example.org");
    // one origin (compose, the dev server): the page is the API
    expect(streamBase("", "http://localhost:5173")).toBe("http://localhost:5173");
  });

  it("STR-13 sends the frames, shows the text so far and takes the final one after the stop", async () => {
    const seen: string[] = [];
    const opened = openDictation("ru", { onText: (t) => seen.push(t), onError: () => undefined }, "https://nabu.test", connect);
    const sock = FakeSocket.last;
    sock.open();
    const dictation = await opened;
    expect(dictation).not.toBeNull();

    dictation?.push(new ArrayBuffer(3200));
    expect(sock.sent[0]).toBeInstanceOf(ArrayBuffer);

    sock.push({ text: "при", final: false });
    sock.push({ text: "привет", final: false });
    expect(seen).toEqual(["при", "привет"]);

    const final = dictation?.end("stop");
    expect(JSON.parse(String(sock.sent[1]))).toEqual({ stop: true });
    sock.push({ text: "привет, мир", final: true });
    expect(await final).toBe("привет, мир");
  });

  it("STR-13 drops the dictation on cancel and tells about a broken stream", async () => {
    const onError = vi.fn();
    const opened = openDictation("ru", { onText: () => undefined, onError }, "https://nabu.test", connect);
    FakeSocket.last.open();
    const dictation = await opened;
    expect(await dictation?.end("cancel")).toBeNull();
    expect(FakeSocket.last.readyState).toBe(3);
    expect(onError).not.toHaveBeenCalled();

    const again = openDictation("ru", { onText: () => undefined, onError }, "https://nabu.test", connect);
    FakeSocket.last.open();
    const second = await again;
    FakeSocket.last.push({ error: { code: "recognition_failed", message: "boom" } });
    expect(onError).toHaveBeenCalled();
    expect(second).not.toBeNull();
  });

  it("STR-14 reports an interrupted socket once and keeps the shown text", async () => {
    const onError = vi.fn();
    const opened = openDictation("ru", { onText: () => undefined, onError }, "https://nabu.test", connect);
    const sock = FakeSocket.last;
    sock.open();
    const dictation = await opened;
    sock.push({ text: "черновик", final: false });

    sock.close();
    sock.onerror?.();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(await dictation?.end("stop")).toBe("черновик");
  });

  it("STR-13 refuses the dictation when the stream does not open", async () => {
    const opened = openDictation("ru", { onText: () => undefined, onError: () => undefined }, "https://nabu.test", connect);
    FakeSocket.last.onerror?.();
    expect(await opened).toBeNull();
  });
});
