import { useCallback, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Empty, Icon, Loading, Modal } from "@green-on-grey/ui-kit";
import { AgentButton, Chat } from "@green-on-grey/ui-kit/chat";
import { ApiError } from "../api/client";
import { useAgent } from "../api/queries";
import type { Conversation } from "../api/types";
import { routeConversation, unseenImages, useAgentPatch, useConversation, useConversationById, useConversations } from "./adapter";
import { AgentMenu } from "./AgentMenu";
import { ChatFrame } from "./ChatFrame";
import { TONE_ICONS } from "./tones";
import { PluginChatContext } from "../plugins/ChatSlots";

/** The chat with the personal agent (R30, design §3.2): the main
 * conversation and topics on the left; the conversation on the right with
 * channel marks, folded tool steps, model errors with Retry, attachments and
 * voice input checked before sending. The list and the conversation are the
 * components of the kit (FTR.NAB.CMN-0005 R11); the data comes from ./adapter. */
export function ChatPage() {
  const { t } = useTranslation();
  const { id: routeId } = useParams();
  const { all, main, loading } = useConversations();
  const known = routeConversation(routeId, all, main, undefined);
  const missing = Boolean(routeId && !known && !loading);
  const lookup = useConversationById(missing ? routeId : undefined);
  const current = known ?? lookup.data;
  const waiting = loading || (missing && lookup.isPending);

  return (
    <ChatFrame currentId={current?.id}>
      {(onMenu) => current ? (
        <ConversationView key={current.id} conv={current} onMenu={onMenu} />
      ) : (
        <div className="nb-chat">{waiting ? <Loading /> : <Empty icon="box" title={t("errors.not_found")} />}</div>
      )}
    </ChatFrame>
  );
}

function ConversationView({ conv, onMenu }: { conv: Conversation; onMenu: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: agent } = useAgent();
  const patchAgent = useAgentPatch();
  const [agentMenu, setAgentMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const closeAgentMenu = useCallback(() => setAgentMenu(false), []);
  const { unarchive, remove, pendingImages, ...chat } = useConversation(conv, agent?.model?.caps.contextWindow);
  // FTR.NAB.CHAT-0001 R11: the model does not see images — say so and offer one that does
  const imagesUnseen = unseenImages(agent, pendingImages);
  const seeingModel = imagesUnseen?.seeing;
  async function deleteTopic() {
    setRemoving(true);
    const ok = await remove();
    setRemoving(false);
    if (ok) {
      setDeleting(false);
      navigate("/");
    }
  }
  return (
    <>
    <Chat {...chat} agentName={agent?.name ?? "Nabu"} emptyHint={t("chat.emptyHint")}
      aboveComposer={imagesUnseen ? (
        <div className="img-warn" role="status">
          <Icon name="image" size={14} />
          <span>{t("chat.imageNotSeen", { model: agent?.model?.name })}</span>
          {seeingModel && (
            <button className="btn ghost sm push" disabled={patchAgent.isPending}
              onClick={() => patchAgent.mutate({ model: { connectionId: seeingModel.connectionId, model: seeingModel.model } })}>
              {t("chat.switchTo", { model: seeingModel.name })}
            </button>
          )}
        </div>
      ) : undefined}
      readOnly={conv.archivedAt !== null && (
        <>
          <span className="small muted">{t("chat.archivedHint")}</span>
          <span style={{ display: "inline-flex", gap: 6 }}>
            <button className="btn sm" onClick={unarchive}>{t("chat.unarchive")}</button>
            <button className="btn sm danger" onClick={() => setDeleting(true)}>{t("chat.delete")}</button>
          </span>
        </>
      )}
      header={(
        <>
          <div className="hd">
            <button className="iconbtn show-m" onClick={onMenu} aria-label={t("chat.conversations")}><Icon name="msg2" /></button>
            {agent && (
              <AgentButton icon={TONE_ICONS[agent.tone] ?? "tBusiness"} label={t("agent.menu")} title={t(`tones.${agent.tone}`)}
                expanded={agentMenu} onClick={() => setAgentMenu((v) => !v)} />
            )}
            <div style={{ minWidth: 0 }}>
              <b>{agent?.name ?? "…"}</b>
              <div className="small muted" style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <Icon name="cpu" size={12} />
                {agent?.model ? <span className="mono" title={agent.model.connection}>{agent.model.name}</span> : <span>{t("chat.noModel")}</span>}
              </div>
            </div>
            <span className="spacer" />
            <PluginChatContext conversationId={conv.id} projectId={conv.projectId} />
            <span className="small muted hide-m">{conv.kind === "main" ? t("chat.mainHint") : <>{conv.source === "email" && <Icon name="mail" size={13} />} {conv.title}</>}</span>
          </div>
          {agentMenu && agent && <AgentMenu agent={agent} onClose={closeAgentMenu} />}
        </>
      )} />
    {deleting && (
      <Modal title={t("chat.deleteTitle")} onClose={() => setDeleting(false)} footer={<>
        <button className="btn ghost" onClick={() => setDeleting(false)}>{t("common.cancel")}</button>
        <button className="btn danger" disabled={removing} onClick={() => void deleteTopic()}>{t("chat.delete")}</button>
      </>}>
        <p style={{ marginTop: 0 }}>{t("chat.deleteText")}</p>
      </Modal>
    )}
    </>
  );
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
