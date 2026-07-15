import { defineChannel, GET } from "eve/channels";

import slack from "./slack";

const PACIFIC_TIME_ZONE = "America/Los_Angeles";

const MONDAY_REPORT_PROMPT =
  "Produce and post the scheduled Monday Business Report for the latest four complete weeks available, compared with the preceding four weeks. " +
  "Begin the Slack response with the exact heading '📊 Monday Business Report' followed by the line 'Automated weekly update • Every Monday at 9:00 AM Pacific'. " +
  "Immediately state the latest data-through date and that this is synthetic demo data. " +
  "Include an executive summary, ending contracted MRR and its change, logo churn, support ticket volume, one quantified risk or opportunity, and three practical actions for the week. " +
  "Follow the full Data Agent workflow, validate every metric, call generate_report with audience team, and reproduce the useful report in the Slack response. " +
  "If the latest complete data is older than the current week, clearly explain that the report uses the latest four complete weeks in the demo dataset.";

function isMondayAtNinePacific(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: PACIFIC_TIME_ZONE,
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);

  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = parts.find((part) => part.type === "hour")?.value;

  return weekday === "Mon" && Number(hour) === 9;
}

export default defineChannel({
  routes: [
    GET("/eve/v1/scheduled-report/monday-business-report", async (request, args) => {
      const secret = process.env.CRON_SECRET;
      if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
        return new Response("Unauthorized", { status: 401 });
      }

      const force = new URL(request.url).searchParams.get("force") === "1";
      if (!force && !isMondayAtNinePacific(new Date())) {
        return Response.json({ started: false, reason: "outside-pacific-window" });
      }

      const channelId = process.env.COMPASS_SLACK_DIGEST_CHANNEL_ID;
      if (!channelId) {
        return Response.json({ started: false, reason: "channel-not-configured" });
      }

      args.waitUntil(
        args.receive(slack, {
          auth: {
            attributes: { schedule: "weekly-monday-business-report" },
            authenticator: "vercel-cron",
            principalId: "monday-business-report",
            principalType: "service",
          },
          target: { channelId },
          message: MONDAY_REPORT_PROMPT,
        }),
      );

      return Response.json({ started: true }, { status: 202 });
    }),
  ],
});
