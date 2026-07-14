import { defineSchedule } from "eve/schedules";

import slack from "../channels/slack";

export default defineSchedule({
  // 09:00 Pacific during daylight saving time. Vercel evaluates cron in UTC.
  cron: "0 16 * * 1",
  async run({ receive, waitUntil, appAuth }) {
    const channelId = process.env.COMPASS_SLACK_DIGEST_CHANNEL_ID;
    if (!channelId) return;

    waitUntil(
      receive(slack, {
        auth: appAuth,
        target: { channelId },
        message:
          "Create this week's business health digest for the latest complete four weeks. " +
          "Include month-end MRR, logo churn in the period, support ticket volume, and one notable risk or opportunity. " +
          "Follow the full Data Agent workflow, validate the metrics, call generate_report with audience team, and post the finished report here. " +
          "If the latest complete data is older than the requested period, clearly say so and use the latest four complete weeks available.",
      }),
    );
  },
});
