import { connectSlackCredentials } from "@vercel/connect/eve";
import { slackChannel } from "eve/channels/slack";

export default slackChannel({
  botName: "Data Agent",
  credentials: connectSlackCredentials(
    process.env.COMPASS_SLACK_CONNECT_ID ?? "slack/compass",
  ),
  threadContext: { since: "last-agent-reply" },
});
