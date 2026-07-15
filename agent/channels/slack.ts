import { connectSlackCredentials } from "@vercel/connect/eve";
import {
  defaultSlackAuth,
  slackChannel,
  type SlackChannelConfig,
} from "eve/channels/slack";

import {
  saveSlackAssistantMessage,
  saveSlackUserMessage,
} from "../../lib/conversation-store";

const handleInbound: NonNullable<SlackChannelConfig["onAppMention"]> = async (
  context,
  message,
) => {
  await context.thread.startTyping("Thinking...");

  try {
    await saveSlackUserMessage({
      teamId: message.teamId,
      channelId: message.channelId,
      threadTs: message.threadTs,
      messageTs: message.ts,
      authorId: message.author?.userId,
      text: message.text,
      markdown: message.markdown,
      attachments: message.attachments,
    });
  } catch (error) {
    console.error("Failed to persist inbound Slack message", error);
  }

  return { auth: defaultSlackAuth(message, context) };
};

export default slackChannel({
  botName: "Data Agent",
  credentials: connectSlackCredentials(
    process.env.COMPASS_SLACK_CONNECT_ID ?? "slack/data-agent-demo",
  ),
  threadContext: { since: "last-agent-reply" },
  onAppMention: handleInbound,
  onDirectMessage: handleInbound,
  events: {
    async "message.completed"(event, channel, context) {
      if (event.finishReason === "tool-calls") {
        channel.state.pendingToolCallMessage = firstNonEmptyLine(event.message) ?? null;
        return;
      }

      channel.state.pendingToolCallMessage = null;
      if (!event.message) {
        await channel.thread.startTyping();
        return;
      }

      const posted = await channel.thread.post(event.message);
      if (!posted.id) return;

      try {
        await saveSlackAssistantMessage({
          teamId: channel.slack.teamId,
          channelId: channel.slack.channelId,
          threadTs: channel.slack.threadTs || posted.id,
          messageTs: posted.id,
          sessionId: context.session.id,
          text: event.message,
          finishReason: event.finishReason,
        });
      } catch (error) {
        console.error("Failed to persist outbound Slack message", error);
      }
    },
  },
});

function firstNonEmptyLine(value: string | null | undefined): string | undefined {
  return value
    ?.split(/\r?\n/u)
    .map((line) => line.trim())
    .find(Boolean);
}
