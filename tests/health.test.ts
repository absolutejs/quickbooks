import { beforeEach, expect, test } from "bun:test";
import { createQuickBooksClient, QuickBooksError, type BillInput } from "../src";
import { clearQuickBooksHealthLog, createQuickBooksHealthChecks } from "../src/health";
import { quickBooksHealthEvents } from "../src/healthLog";

const client = (answer: (init: RequestInit) => Promise<Response>) =>
  createQuickBooksClient({
    environment: "sandbox",
    realmId: "123",
    accessToken: async () => "never-print-token",
    fetch: ((_url: unknown, init: RequestInit) => answer(init)) as typeof fetch,
  });
const status = (code: number) => async () =>
  new Response("PRIVATE vendor body", { status: code });
const company = () =>
  Response.json({
    CompanyInfo: { Id: "123", CompanyName: "Acme", Country: "US" },
  });
const events = () =>
  quickBooksHealthEvents("api").map(({ key, kind }) => [key, kind]);
const check = async () => {
  const [found] = createQuickBooksHealthChecks({ graceMs: 0 });
  if (!found) throw new Error("no check");
  return found.check();
};
const bill: BillInput = {
  vendorId: "56",
  documentNumber: "SYN-001",
  date: "2026-10-07",
  note: "",
  currency: "USD",
  lines: [{ amount: "26.23", description: "Material", accountId: "7" }],
};

beforeEach(clearQuickBooksHealthLog);

test("each operation is recorded, a failure in QuickBooks' terms", async () => {
  const cases: [() => Promise<Response>, string][] = [
    [status(401), "credentials"],
    [status(403), "permission"],
    [status(429), "busy"],
    [status(503), "down"],
    [async () => new Response("<html>"), "protocol"],
    [
      async () => {
        throw new TypeError("fetch failed");
      },
      "down",
    ],
    [
      async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      },
      "timeout",
    ],
  ];
  for (const [answer, kind] of cases) {
    clearQuickBooksHealthLog();
    await expect(client(answer).company()).rejects.toBeInstanceOf(
      QuickBooksError,
    );
    expect(events()).toEqual([["company", kind]]);
  }
  clearQuickBooksHealthLog();
  await client(async () => company()).company();
  expect(events()).toEqual([["company", "success"]]);
});

test("codes and outcomes stay as they were", async () => {
  await expect(
    client(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    }).createBill(bill, "op-1"),
  ).rejects.toMatchObject({ code: "TRANSPORT_FAILED", outcome: "unknown" });
});

test("a refused token fails at once, naming nothing private", async () => {
  await client(status(401))
    .getBill("151")
    .catch(() => {});
  const result = await check();
  expect(result.status).toBe("fail");
  expect(result.message).toBe("QuickBooks requests failed: it refuses the app's token");
  expect(result.observed?.failing).toEqual(["getBill"]);
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE|never-print-token|151/);
});

test("the caller's own mistakes and abort aren't recorded", async () => {
  const c = client(async (init) => {
    await new Promise((_, reject) =>
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason)),
    );
    return company();
  });
  await expect(c.getBill("not-a-number")).rejects.toMatchObject({
    code: "INVALID_IDENTIFIER",
  });
  await expect(c.createBill({ ...bill, date: "2026-02-30" }, "op-1")).rejects.toMatchObject({
    code: "INVALID_DATE",
  });
  const controller = new AbortController();
  const pending = c.company(controller.signal);
  await Bun.sleep(5);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ code: "TRANSPORT_FAILED" });
  expect(events()).toEqual([]);
});
