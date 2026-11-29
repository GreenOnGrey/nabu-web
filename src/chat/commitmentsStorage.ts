// The choice of the panel «Commitments» that outlives a reload (FTR.NAB.MEM-0002 design §3.3): the fold of the
// panel lives in the browser only — it changes the room of the chat, never the list.
export const PANEL_STORAGE_KEY = "nabu-chat-commitments";
