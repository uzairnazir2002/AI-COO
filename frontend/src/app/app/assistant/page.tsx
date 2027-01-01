"use client";

import { type FormEvent, useEffect, useState } from "react";

import { EmptyState } from "@/components/common/empty-state";
import { SectionHeader } from "@/components/common/section-header";
import { useToast } from "@/components/common/use-toast";
import { ErrorState } from "@/components/common/error-state";
import { Button } from "@/components/ui/button";
import { AssistantWorkspaceContainer } from "@/features/ai-chat/containers/assistant-workspace-container";
import {
  useAiChatSession,
  useAiChatSessions,
  useAiChatStatus,
  useCreateAiChatSession,
  useDecideAiAction,
  useSendAiChatMessage,
} from "@/features/ai-chat/hooks";
import { buildSuggestedPrompts } from "@/features/ai-chat/services/suggested-prompts";
import { useAppStore } from "@/store/appStore";

export default function AssistantPage() {
  const selectedOrg = useAppStore((s) => s.orgs.find((org) => org.org_id === s.selectedOrgId));
  const selectedOrgId = useAppStore((s) => s.selectedOrgId);
  const range = useAppStore((s) => s.globalDateRange);
  const { toast } = useToast();

  const sessions = useAiChatSessions({ limit: 40 });
  const status = useAiChatStatus();
  const createSession = useCreateAiChatSession();
  const sendMessage = useSendAiChatMessage();
  const decide = useDecideAiAction();
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messageInput, setMessageInput] = useState("");
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const detail = useAiChatSession(activeSessionId);

  useEffect(() => setActiveSessionId(null), [selectedOrgId]);
  useEffect(() => {
    const first = sessions.data?.[0];
    if (!activeSessionId && first) setActiveSessionId(first.id);
  }, [activeSessionId, sessions.data]);

  // A question typed on the Today page is asked here, in a new chat.
  useEffect(() => {
    const { questionToAsk, setQuestionToAsk } = useAppStore.getState();
    if (!questionToAsk || !selectedOrgId) return;
    setQuestionToAsk(null);
    void ask(questionToAsk, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the page opens
  }, [selectedOrgId]);

  if (!selectedOrgId) {
    return <EmptyState eyebrow="No business" title="Choose a business first" description="The assistant answers from the data of one business." />;
  }

  const messages = detail.data?.messages ?? [];
  const canAct = selectedOrg?.role === "OWNER" || selectedOrg?.role === "EDITOR";
  const busy = pendingQuestion !== null || createSession.isPending;

  function showError(error: unknown, fallback: string) {
    toast({ title: error instanceof Error ? error.message : fallback, variant: "danger" });
  }

  async function onNewChat() {
    try {
      setActiveSessionId((await createSession.mutateAsync({})).id);
      setMessageInput("");
      toast({ title: "New chat started", variant: "success" });
    } catch (error) {
      showError(error, "The chat could not be started");
    }
  }

  async function ask(message: string, chatId: string | null) {
    setPendingQuestion(message);
    setMessageInput("");
    try {
      let sessionId = chatId;
      if (!sessionId) {
        sessionId = (await createSession.mutateAsync({})).id;
        setActiveSessionId(sessionId);
      }
      await sendMessage.mutateAsync({ sessionId, message, from: range.from, to: range.to });
    } catch (error) {
      setMessageInput(message);
      showError(error, "The question could not be answered");
    } finally {
      setPendingQuestion(null);
    }
  }

  function onSend(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const message = messageInput.trim();
    if (!message || busy || status.data?.questions_left === 0) return;
    void ask(message, activeSessionId);
  }

  async function onDecide(id: string, approve: boolean) {
    try {
      await decide.mutateAsync({ id, approve });
      toast({ title: approve ? "Approved and done" : "Rejected. Nothing was changed", variant: "success" });
    } catch (error) {
      showError(error, "This could not be done");
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Ask AI"
        description="Ask about your business. Answers use your real data and show where each figure comes from."
        actions={
          <Button onClick={() => void onNewChat()} disabled={busy} data-testid="ai-chat-new-session">
            New chat
          </Button>
        }
      />

      {sessions.error ? (
        <ErrorState title="Your chats could not be loaded" onRetry={() => void sessions.refetch()} />
      ) : null}
      {detail.error ? (
        <ErrorState title="This conversation could not be loaded" onRetry={() => void detail.refetch()} />
      ) : null}

      <AssistantWorkspaceContainer
        sessionsLoading={sessions.isLoading}
        sessionsData={sessions.data ?? []}
        activeSessionId={activeSessionId}
        onSessionSelect={setActiveSessionId}
        sessionTitle={detail.data?.session.title ?? "New chat"}
        detailLoading={detail.isLoading}
        messages={messages}
        pendingQuestion={pendingQuestion}
        messageInput={messageInput}
        onMessageInputChange={setMessageInput}
        onSend={onSend}
        busy={busy}
        rangeFrom={range.from}
        rangeTo={range.to}
        status={status.data}
        canAct={canAct}
        decidingId={decide.isPending ? decide.variables.id : null}
        onDecide={(id, approve) => void onDecide(id, approve)}
        suggestedPrompts={buildSuggestedPrompts({ hasMessages: messages.length > 0, canAct })}
        onUsePrompt={setMessageInput}
      />
    </div>
  );
}
