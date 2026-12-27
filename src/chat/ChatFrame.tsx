import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ChatLayout, ConversationList } from "@green-on-grey/ui-kit/chat";
import type { Conversation } from "../api/types";
import { PluginChatNav } from "../plugins/ChatSlots";
import { useConversations } from "./adapter";
import { CommitmentsPanel } from "./CommitmentsPanel";

/** The frame of the Chat section: the list of conversations and topics on the
 * left, the content in the middle and the commitments on the right. Both the
 * conversation and a plugin page embedded into Chat share it (FTR.NAB.PRJ-0001 R3). */
export function ChatFrame({ currentId, embedded = false, children }: {
  currentId?: string;
  embedded?: boolean;
  children: ReactNode | ((onMenu: () => void) => ReactNode);
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [sideOpen, setSideOpen] = useState(false);
  const { all, rows, create } = useConversations();
  const open = (c: Conversation) => navigate(c.kind === "main" ? "/" : `/chat/${c.id}`);
  const currentProjectId = currentId ? all.find((c) => c.id === currentId)?.projectId ?? null : null;

  // The sidebar closes when another page or conversation opens.
  const [prevPath, setPrevPath] = useState(location.pathname);
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname);
    setSideOpen(false);
  }

  const content = typeof children === "function" ? children(() => setSideOpen((v) => !v)) : children;
  return (
    <ChatLayout>
      <ConversationList conversations={rows} currentId={currentId} open={sideOpen} onClose={() => setSideOpen(false)}
        onPick={(id) => { setSideOpen(false); const c = all.find((x) => x.id === id); if (c) open(c); }}
        onCreate={async (title) => navigate(`/chat/${(await create(title)).id}`)}
        beforeTopics={<PluginChatNav conversationId={currentId} projectId={currentProjectId} />} />
      {embedded ? (
        <div className="plugin-chat-scroll">
          <div className="plugin-chat-content">{content}</div>
          <CommitmentsPanel />
        </div>
      ) : (
        <>
          {content}
          <CommitmentsPanel />
        </>
      )}
    </ChatLayout>
  );
}
