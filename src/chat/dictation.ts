// Live dictation of the site (FTR.NAB.CHAT-0007 R1): a WebSocket to the api of Nabu, frames of 16 kHz mono
// s16le PCM in, the text of the utterance so far out. The api proxies the stream to the recogniser and writes
// the audit; the site only shows the text and never sends the message itself.

/** One dictation: frames go in, the final text comes out of `end`. */
export interface Dictation {
  push(frame: ArrayBuffer): void;
  /** `stop`/`limit` ask for the last packet and wait for the final text; `cancel` drops the dictation. */
  end(reason: "stop" | "limit" | "cancel"): Promise<string | null>;
}

export interface DictationHandlers {
  /** The text of the utterance so far: the whole text, not a piece of it. */
  onText(text: string): void;
  /** The stream broke or the recogniser refused: the shown text stays, the user is told. */
  onError(): void;
}

/** How a WebSocket is made: the tests give a fake one. */
export type Connect = (url: string) => WebSocket;

/** The address the stream is opened on: the API of the build, else the origin of the page (tech §4). On a stand where
 *  the site and the API are two domains, the site answers `/api/*` with its own page and the handshake gets HTML
 *  instead of a refusal — the dictation then looks broken while the recogniser is fine. */
export function streamBase(apiBase: string, origin: string): string {
  return apiBase || origin;
}

/** The address of the stream: `base` with the ws scheme and the path of the proxy (tech §4). */
export function dictationURL(language: string, base: string): string {
  const scheme = base.replace(/^http/, "ws").replace(/\/+$/, "");
  return `${scheme}/api/v1/voice/stream?language=${encodeURIComponent(language)}`;
}

const OPEN_TIMEOUT = 5000;
const FINAL_TIMEOUT = 5000;
// WebSocket.OPEN: the constant of the browser object, written out for the tests that fake the socket.
const OPEN = 1;

/** Opens a dictation; `null` when the stream does not open — the composer records a file then (R4). */
export function openDictation(
  language: string,
  handlers: DictationHandlers,
  base: string,
  connect: Connect = (url) => new WebSocket(url),
): Promise<Dictation | null> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = connect(dictationURL(language, base));
    } catch {
      resolve(null);
      return;
    }
    ws.binaryType = "arraybuffer";
    let opened = false;
    let text = "";
    let finish: ((value: string | null) => void) | null = null;
    let expectedClose = false;
    let errorShown = false;
    const settle = (value: string | null) => {
      const done = finish;
      finish = null;
      done?.(value);
    };
    const reportError = () => {
      if (errorShown) return;
      errorShown = true;
      handlers.onError();
    };
    const closeSocket = () => {
      expectedClose = true;
      try {
        ws.close();
      } catch {
        // already closed
      }
    };
    const openTimer = setTimeout(() => {
      if (opened) return;
      closeSocket();
      resolve(null);
    }, OPEN_TIMEOUT);

    ws.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      resolve({
        push(frame) {
          if (ws.readyState === OPEN) ws.send(frame);
        },
        end(reason) {
          if (reason === "cancel") {
            closeSocket();
            return Promise.resolve(null);
          }
          if (ws.readyState !== OPEN) return Promise.resolve(text || null);
          return new Promise<string | null>((done) => {
            const timer = setTimeout(() => {
              closeSocket();
              settle(text || null);
            }, FINAL_TIMEOUT);
            finish = (value) => {
              clearTimeout(timer);
              done(value);
            };
            ws.send(JSON.stringify({ stop: true }));
          });
        },
      });
    };
    ws.onmessage = (ev) => {
      let message: { text?: string; final?: boolean; error?: { code?: string } };
      try {
        message = JSON.parse(typeof ev.data === "string" ? ev.data : "") as typeof message;
      } catch {
        return;
      }
      if (message.error) {
        reportError();
        return;
      }
      if (typeof message.text === "string") {
        text = message.text;
        handlers.onText(text);
      }
      if (message.final) {
        settle(text || null);
        closeSocket();
      }
    };
    ws.onerror = () => {
      clearTimeout(openTimer);
      if (!opened) {
        resolve(null);
        return;
      }
      if (!expectedClose) reportError();
    };
    ws.onclose = () => {
      clearTimeout(openTimer);
      if (!opened) {
        resolve(null);
        return;
      }
      if (!expectedClose) reportError();
      settle(text || null);
    };
  });
}
