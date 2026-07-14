import { twilioChannel } from "eve/channels/twilio";

function allowedSenders(): string | readonly string[] {
  const configured = process.env.COMPASS_TWILIO_ALLOW_FROM
    ?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  return configured?.length ? configured : ["whatsapp:+15555550100"];
}

const messagingFrom = process.env.COMPASS_TWILIO_FROM;

export default twilioChannel({
  route: "/eve/v1/whatsapp",
  allowFrom: allowedSenders,
  messaging: messagingFrom ? { from: messagingFrom } : undefined,
  events: {
    async "input.requested"({ requests }, channel) {
      const prompts = requests.map((request) => {
        const options = request.options?.map((option) => option.label).join(" / ");
        return options ? `${request.prompt}\nReply: ${options}` : request.prompt;
      });
      await channel.twilio.sendMessage(prompts.join("\n\n"));
    },
  },
});
