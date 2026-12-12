import {
  sendSupabasePrivateRealtimeBroadcast,
  type SupabaseRealtimeBroadcastPayload,
  SupabaseRealtimeBroadcastTransport,
} from "./supabaseRealtimeBroadcastTransport.ts";

declare const Deno: {
  test(name: string, run: () => void | Promise<void>): void;
};

const CHANNEL = "game:00000000-0000-4000-8000-000000000001:public";

Deno.test("supabase realtime broadcast transport sends broadcast payload to the channel", async () => {
  const client = new CapturingBroadcastClient("ok");
  const transport = new SupabaseRealtimeBroadcastTransport(client);
  const payload = {
    gameSessionId: "00000000-0000-4000-8000-000000000001",
    eventType: "stock_tick",
  };

  const result = await transport.send({
    channel: CHANNEL,
    event: "stock_tick",
    payload,
  });

  assertEquals(result, { ok: true });
  assertEquals(client.channelTopics, [CHANNEL]);
  assertEquals(client.sentPayloads, [{
    type: "broadcast",
    event: "stock_tick",
    payload,
  }]);
  assertEquals(client.removedChannels, 1);
});

Deno.test("supabase realtime broadcast transport maps non-ok send results", async () => {
  const timedOut = await new SupabaseRealtimeBroadcastTransport(
    new CapturingBroadcastClient("timed out"),
  ).send({
    channel: CHANNEL,
    event: "stock_tick",
    payload: { ok: true },
  });
  const failed = await new SupabaseRealtimeBroadcastTransport(
    new CapturingBroadcastClient("error"),
  ).send({
    channel: CHANNEL,
    event: "stock_tick",
    payload: { ok: true },
  });

  assertEquals(timedOut, {
    ok: false,
    error: {
      code: "supabase_realtime_broadcast_timed_out",
      message: "Supabase realtime broadcast timed out.",
      retryable: true,
    },
  });
  assertEquals(failed, {
    ok: false,
    error: {
      code: "supabase_realtime_broadcast_failed",
      message: "Supabase realtime broadcast failed.",
      retryable: true,
    },
  });
});

Deno.test("supabase realtime broadcast transport returns failure when client throws", async () => {
  const result = await new SupabaseRealtimeBroadcastTransport(
    new ThrowingBroadcastClient(),
  ).send({
    channel: CHANNEL,
    event: "stock_tick",
    payload: { ok: true },
  });

  assertEquals(result, {
    ok: false,
    error: {
      code: "supabase_realtime_broadcast_failed",
      message: "Supabase realtime broadcast failed.",
      retryable: true,
    },
  });
});

Deno.test("private Realtime refuses to send credentials to non-loopback HTTP and malformed provider URLs", async () => {
  const payload = {
    private: true,
    channel: "game:stock:v2:fixture",
    event: "stock_tick_v2",
    payload: {},
  } as const;
  let calls = 0;
  const capture = async () => {
    calls++;
    return new Response(null, { status: 202 });
  };
  for (
    const supabaseUrl of [
      "http://example.supabase.co",
      "http://kong:8000",
      "http://127.0.0.1.example.test",
      "https://username@example.supabase.co",
      "https://example.supabase.co?credential=query",
    ]
  ) {
    const result = await sendSupabasePrivateRealtimeBroadcast(
      { supabaseUrl, supabaseServiceRoleKey: "synthetic-fixture-key" },
      payload,
      capture,
    );
    assertEquals(result.ok, false);
  }
  assertEquals(calls, 0);
  for (
    const supabaseUrl of [
      "https://example.supabase.co",
      "http://127.0.0.1:54321",
      "http://[::1]:54321",
    ]
  ) {
    const result = await sendSupabasePrivateRealtimeBroadcast(
      { supabaseUrl, supabaseServiceRoleKey: "synthetic-fixture-key" },
      payload,
      capture,
    );
    assertEquals(result.ok, true);
  }
  assertEquals(calls, 3);
});

Deno.test("private Realtime sends JWT-based keys as Bearer tokens and keeps opaque keys in apikey", async () => {
  const sent: Array<{ apikey: string | null; authorization: string | null }> = [];
  for (const key of ["fixture.header.signature", "sb_secret_fixture"]) {
    const result = await sendSupabasePrivateRealtimeBroadcast(
      { supabaseUrl: "http://127.0.0.1:54321", supabaseServiceRoleKey: key },
      { private: true, channel: "game:stock:v2:fixture", event: "stock_tick_v2", payload: {} },
      async (input, init) => {
        const request = new Request(input, init);
        assertEquals(new URL(request.url).search, "?private=true");
        assertEquals(request.redirect, "error");
        sent.push({
          apikey: request.headers.get("apikey"),
          authorization: request.headers.get("authorization"),
        });
        return new Response(null, { status: 202 });
      },
    );
    assertEquals(result, { ok: true });
  }
  assertEquals(sent, [
    { apikey: "fixture.header.signature", authorization: "Bearer fixture.header.signature" },
    { apikey: "sb_secret_fixture", authorization: null },
  ]);
});

class CapturingBroadcastClient {
  readonly channelTopics: string[] = [];
  readonly sentPayloads: SupabaseRealtimeBroadcastPayload[] = [];
  removedChannels = 0;

  constructor(private readonly sendResult: string) {}

  channel(topic: string) {
    this.channelTopics.push(topic);

    return {
      send: (payload: SupabaseRealtimeBroadcastPayload) => {
        this.sentPayloads.push(payload);
        return this.sendResult;
      },
    };
  }

  removeChannel() {
    this.removedChannels += 1;
    return "ok";
  }
}

class ThrowingBroadcastClient {
  channel(): never {
    throw new Error("connection unavailable");
  }
}

function assertEquals(actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Assertion failed.\nActual: ${JSON.stringify(actual)}\nExpected: ${
        JSON.stringify(expected)
      }`,
    );
  }
}
