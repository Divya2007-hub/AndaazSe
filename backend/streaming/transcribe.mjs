// Backend-only worker. stdin = raw mono PCM16LE, stdout = sanitized transcript events.
import {
  TranscribeStreamingClient,
  StartStreamTranscriptionCommand,
} from "@aws-sdk/client-transcribe-streaming";
import { STSClient, GetCallerIdentityCommand } from "@aws-sdk/client-sts";

const config = {
  region: process.env.AWS_REGION || "us-east-1",
  maxAttempts: 1,
};
const lang = process.argv[2];
const client = new TranscribeStreamingClient(config);
const sts = new STSClient(config);
const send = (event) => process.stdout.write(JSON.stringify(event) + "\n");
async function* audio() {
  for await (const chunk of process.stdin) {
    for (let i = 0; i < chunk.length; i += 3200)
      yield { AudioEvent: { AudioChunk: chunk.subarray(i, i + 3200) } };
  }
}
try {
  const { Arn } = await sts.send(new GetCallerIdentityCommand({}));
  const role = process.env.ANDAAZ_AWS_ROLE_ARN?.match(
    /^arn:aws:iam::(\d{12}):role\/(?:[^/]+\/)*([\w+=,.@-]+)$/,
  );
  const allowed =
    process.env.ANDAAZ_ENV === "production"
      ? role &&
        Arn?.startsWith(`arn:aws:sts::${role[1]}:assumed-role/${role[2]}/`)
      : Arn === "arn:aws:iam::236779050703:user/andaazse-developer" ||
        (!process.env.AWS_PROFILE && Arn?.includes(":assumed-role/"));
  if (!allowed) throw Error("Identity");
  const response = await client.send(
    new StartStreamTranscriptionCommand({
      MediaEncoding: "pcm",
      MediaSampleRateHertz: 16000,
      AudioStream: audio(),
      ...(lang === "multi"
        ? { IdentifyMultipleLanguages: true, LanguageOptions: "en-IN,hi-IN" }
        : { LanguageCode: lang }),
    }),
  );
  send({ type: "connected" });
  for await (const event of response.TranscriptResultStream) {
    if (!event.TranscriptEvent) throw Error("Stream event");
    for (const r of event.TranscriptEvent.Transcript?.Results || []) {
      const text = r.Alternatives?.[0]?.Transcript?.trim();
      const scores = (r.Alternatives?.[0]?.Items || [])
        .map((i) => i.Confidence)
        .filter(Number.isFinite);
      if (text)
        send({
          type: r.IsPartial ? "partial" : "final",
          id: r.ResultId,
          text,
          start_seconds: r.StartTime,
          end_seconds: r.EndTime,
          confidence: scores.length
            ? scores.reduce((a, b) => a + b, 0) / scores.length
            : undefined,
        });
    }
  }
  send({ type: "ended" });
} catch (error) {
  const name = String(error?.name);
  send({
    type: "error",
    code: /^[a-zA-Z]{2,65}$/.test(name) ? name : "Unavailable",
  });
  process.exitCode = 1;
} finally {
  client.destroy();
  sts.destroy();
  process.stdin.destroy();
}
