// 마감 지킴이 사이트의 동작·네트워크 검사.
// 실행: node --test "tests/*.test.mjs"  (Node 22는 폴더 경로만으로는 안 됩니다. 저장소 루트에서 실행)
//
// 실제 런타임(runtime/)과 실제 페이지 코드(app.js)를 쓰고, 모델만 스크립트로 대신합니다.
// LLM 제공자는 호출하지 않습니다. 이 파일은 DOM 없이 도는 검사만 담았습니다. 화면 렌더링과
// 확인 대화상자는 korean 브라우저 확인(README의 '확인한 것')으로 대신했습니다.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { manifestAllowsPeer } from "../runtime/engine.js";
import { AgentNetwork } from "../runtime/kernel.js";
import { buildToolTable, runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";

const NETWORK_NAME = "deadline_keeper";
const BASE = "http://localhost:8080";
const CALL_BUDGET = 16000;

const dataRaw = JSON.parse(await readFile(new URL("../data/contests.json", import.meta.url), "utf8"));
const manifest = JSON.parse(await readFile(new URL("../agent-manifest.json", import.meta.url), "utf8"));
const networkConfig = JSON.parse(await readFile(new URL(`../${NETWORK_NAME}.network.json`, import.meta.url), "utf8"));

// DOM이 없는 상태에서 app.js를 불러옵니다. 페이지 부팅·렌더링은 건너뛰고 로직만 씁니다.
const { App } = await import("../app.js");
const { registerActions } = await import("../site-actions.js");

App.page.loadFromObject(dataRaw);

/** 스크립트대로 움직이는 가짜 모델. */
class ScriptedModel {
  constructor(steps) {
    this.steps = steps;
    this.calls = [];
  }

  async chat(request) {
    this.calls.push({ tools: Array.from(request.tools || []), messages: Array.from(request.messages || []) });
    const step = this.steps[this.calls.length - 1];
    if (step === undefined) {
      throw new Error(`ScriptedModel ran out of steps after ${this.steps.length} replies.`);
    }
    if (step.tool) {
      return {
        content: "",
        toolCalls: [
          {
            id: `call-${this.calls.length}`,
            type: "function",
            function: { name: step.tool, arguments: JSON.stringify(step.arguments || {}) },
          },
        ],
      };
    }
    return { content: step.text, toolCalls: [] };
  }

  toolResults(index) {
    return this.calls[index].messages
      .filter((message) => message.role === "tool")
      .map((message) => JSON.parse(message.content));
  }
}

/** 런타임 객체를 브라우저처럼 만듭니다. */
class Harness {
  static scope() {
    return { base: BASE, network: NETWORK_NAME };
  }

  static async registry() {
    const registry = new ActionRegistry();
    await registerActions({ register: registry.register.bind(registry, Harness.scope()) });
    return registry;
  }

  static context(registry, model) {
    const network = new AgentNetwork(networkConfig, NETWORK_NAME);
    return {
      network,
      manifest,
      actions: registry,
      baseOrigin: BASE,
      displayOrigin: new URL(BASE).host,
      trace: new TraceBus(),
      isTop: true,
      frontMan: network.findFrontMan(),
      history: [],
      llm: model,
      confirmWebsiteActions: async () => true,
    };
  }

  static ref(registry, name) {
    for (const entry of registry.catalog(Harness.scope())) {
      if (entry.name === name) return entry.ref;
    }
    throw new Error(`Action ${name} is not registered.`);
  }

  static async run(registry, name, args) {
    const plan = registry.prepare({ kind: "action", action: Harness.ref(registry, name), arguments: args });
    const receipts = await registry.execute(plan, async () => true, `test-${name}`);
    return receipts[0].result;
  }
}

test("모든 agentTools가 local-only 액션으로 등록되어 있다", async () => {
  const registry = await Harness.registry();
  const catalog = registry.catalog(Harness.scope());
  const names = catalog.map((entry) => entry.name).sort();
  assert.deepEqual(names, [...manifest.actions.agentTools].sort());
  for (const entry of catalog) {
    assert.equal(entry.availability, "local-only", `${entry.name} must be local-only`);
  }
});

test("front 에이전트가 website_get_contests 도구를 실제로 호출해 결과를 받는다", async () => {
  const registry = await Harness.registry();
  const total = dataRaw.contests.length;
  const model = new ScriptedModel([
    { tool: "website_get_contests", arguments: { days: 900 } },
    { text: `공고 ${total}건을 찾았습니다.` },
  ]);
  const ctx = Harness.context(registry, model);
  const result = await runAgent(ctx, ctx.frontMan, "마감이 가장 가까운 공고 보여줘", null, []);
  const receipts = model.toolResults(1);
  assert.equal(receipts[0].status, "succeeded");
  assert.equal(receipts[0].result.count, total);
  assert.match(result.text, new RegExp(`${total}건`));

  const sent = model.calls[0];
  const prompt = sent.messages[0].content.length;
  const tools = JSON.stringify(sent.tools).length;
  console.log(`한 번의 모델 호출이 보내는 문자 수: 시스템 프롬프트 ${prompt} + 도구 정의 ${tools} = ${prompt + tools}`);
  assert.ok(prompt + tools <= CALL_BUDGET, `모델 한 번 호출에 ${prompt + tools}자를 보냅니다. ${CALL_BUDGET}자 이하여야 합니다.`);
});

test("자격 판정: 요건을 다 채우면 '가능', 근거 인용이 함께 온다", () => {
  const result = App.page.checkEligibility({
    contest_id: "open-agentic-web",
    age: 27,
    residence: "KR",
    solo: true,
    accounts: ["devpost"],
  });
  assert.equal(result.ok, true);
  assert.equal(result.verdict, "가능");
  assert.ok(result.quoted_evidence.length >= 3, "인용 근거가 3개 이상이어야 합니다");
  for (const item of result.quoted_evidence) {
    assert.ok(item.quote.length > 10, `${item.claim} 인용문이 비었습니다`);
    assert.match(item.source_url, /^https:\/\//);
  }
});

test("자격 판정: 나이가 모자라면 '불가'와 이유·인용을 준다", () => {
  const result = App.page.checkEligibility({
    contest_id: "open-agentic-web",
    age: 17,
    residence: "KR",
    solo: true,
    accounts: ["devpost"],
  });
  assert.equal(result.verdict, "불가");
  const age = result.reasons.find((item) => item.claim === "min_age");
  assert.equal(age.verdict, "불가");
  assert.match(age.message, /만 19세/);
  assert.match(age.quote, /age of majority/);
});

test("자격 판정: 원문 인용이 없는 요건은 반드시 '확인필요'", () => {
  // aifactory는 팀 구성 문장을 그대로 옮긴 인용이 데이터에 없습니다(verbatim: false).
  const result = App.page.checkEligibility({
    contest_id: "aifactory-co-scientist-t2",
    age: 27,
    residence: "KR",
    solo: false,
    accounts: ["aifactory"],
  });
  assert.equal(result.verdict, "확인필요");
  const team = result.reasons.find((item) => item.claim === "team");
  assert.equal(team.verdict, "확인필요");
  assert.match(team.note, /근거로 쓰지 않습니다/);
});

test("자격 판정: 잘못된 입력과 없는 공고는 ok:false로 거절한다", () => {
  const badId = App.page.checkEligibility({ contest_id: "nope", age: 27, residence: "KR", solo: true });
  assert.equal(badId.ok, false);
  assert.equal(badId.field, "contest_id");
  const badAge = App.page.checkEligibility({ contest_id: "open-agentic-web", age: 999, residence: "KR", solo: true });
  assert.equal(badAge.ok, false);
  assert.equal(badAge.field, "age");
});

test("체크리스트: 제출물 항목과 마감 역산 일정을 만든다", () => {
  const result = App.page.buildChecklist({ contest_id: "open-agentic-web" });
  assert.equal(result.ok, true);
  const contest = dataRaw.contests.find((item) => item.id === "open-agentic-web");
  assert.equal(result.items.length, contest.submission.length);
  assert.equal(result.schedule.length, contest.lead_days.length);
  // 마감 2027-01-12 01:00 KST에서 21일 전은 2026-12-22입니다.
  const first = result.schedule[0];
  assert.equal(first.days_before_deadline, 21);
  assert.equal(first.date, "2026-12-22");
  assert.equal(first.task, "핵심 기능 동작 확인");
  // 일정은 마감에서 먼 것부터 정렬됩니다.
  const days = result.schedule.map((step) => step.days_before_deadline);
  assert.deepEqual(days, [...days].sort((a, b) => b - a));
  assert.ok(result.deadline_kst.startsWith("2027.01.12"));
});

test("체크리스트 항목 토글: 저장되고, 없는 항목·공고는 거절한다", () => {
  const ticked = App.page.toggleChecklistItem({ contest_id: "open-agentic-web", item_id: "s0", done: true });
  assert.equal(ticked.ok, true);
  assert.equal(ticked.done, true);
  assert.equal(ticked.progress.done, 1);
  const state = App.page.getState();
  const summary = state.contests.find((item) => item.id === "open-agentic-web");
  assert.equal(summary.checklist_done, 1);

  const unticked = App.page.toggleChecklistItem({ contest_id: "open-agentic-web", item_id: "s0", done: false });
  assert.equal(unticked.done, false);
  assert.equal(unticked.progress.done, 0);

  const badItem = App.page.toggleChecklistItem({ contest_id: "open-agentic-web", item_id: "s99", done: true });
  assert.equal(badItem.ok, false);
  assert.equal(badItem.field, "item_id");

  const badContest = App.page.toggleChecklistItem({ contest_id: "nope", item_id: "s0", done: true });
  assert.equal(badContest.ok, false);
  assert.equal(badContest.field, "contest_id");
});

test("목록 필터: 기간 창·과거 포함 옵션이 데이터에서 계산한 기대값과 같다", () => {
  // app.js를 거치지 않고 데이터에서 직접 계산한 기대값과 비교합니다(같은 규칙을 두 번 구현).
  const now = Date.now();
  const DAY = 86400000;
  const expected = (days) =>
    dataRaw.contests
      .filter((contest) => {
        const ms = new Date(contest.deadline).getTime() - now;
        // 남은 일수(내림)가 days 이하 → ms < (days + 1)일
        return ms >= 0 && ms < (days + 1) * DAY;
      })
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .map((contest) => contest.id);

  const week = App.page.listContests({ days: 7 });
  assert.deepEqual(week.contests.map((item) => item.id), expected(7));
  const month = App.page.listContests({ days: 30 });
  assert.equal(month.count, expected(30).length);
  assert.deepEqual(month.contests.map((item) => item.id), expected(30));

  // 하루 지난 공고를 하나 붙여 과거 제외/include_past를 확인하고 원래 데이터로 되돌립니다.
  const past = { ...dataRaw.contests[0], id: "past-check", deadline: new Date(now - DAY).toISOString() };
  App.page.loadFromObject({ ...dataRaw, contests: [...dataRaw.contests, past] });
  const withoutPast = App.page.listContests({ days: 900 });
  assert.equal(withoutPast.contests.some((item) => item.id === "past-check"), false);
  const withPast = App.page.listContests({ days: 900, include_past: true });
  assert.equal(withPast.contests.some((item) => item.id === "past-check"), true);
  App.page.loadFromObject(dataRaw);

  const query = App.page.listContests({ days: 900, query: "twilio" });
  assert.equal(query.count, 1);
  assert.equal(query.contests[0].id, "twilio-voice-ai");
});

test("공고 상세: 근거·제출물·출처를 함께 주고, 없는 id는 거절한다", () => {
  const detail = App.page.getContestDetail({ contest_id: "speeddemon-ii" });
  assert.equal(detail.ok, true);
  assert.equal(detail.source_url, "https://speeddemon.dev/2027/");
  assert.ok(detail.evidence.length >= 3);
  assert.ok(detail.submission.length >= 3);
  const refused = App.page.getContestDetail({ contest_id: "nope" });
  assert.equal(refused.ok, false);
  assert.equal(refused.field, "contest_id");
});

const PARTNER_NETWORK_URL = "https://deadline-desk-agent.pages.dev/deadline_desk";

test("peer: front 에이전트가 partner 보드를 동의 카드 이름으로 부를 수 있다", async () => {
  const registry = await Harness.registry();
  const ctx = Harness.context(registry, new ScriptedModel([]));
  const spec = ctx.network.getAgentSpec(ctx.frontMan);
  assert.ok(spec.tools.includes(PARTNER_NETWORK_URL), "front 에이전트 tools에 partner 네트워크 URL이 없습니다");

  // 도구 표를 만들 때 partner와 접촉하지 않습니다(동의 후에만 가져옵니다).
  const table = await buildToolTable(ctx, spec, [], undefined);
  const partner = table.toolByName.get("deadline_desk");
  assert.equal(partner?.kind, "remote");
  assert.equal(partner.url, PARTNER_NETWORK_URL);
  assert.equal(partner.label, "Deadline Desk", "동의 카드 이름은 link_labels에서 옵니다");
  const schema = table.toolSchemas.find((item) => item.function?.name === "deadline_desk");
  assert.match(schema.function.description, /Hand off to the Deadline Desk network/);
});

test("peer: allowed_peers에 적힌 origin만 부르고, 그 밖의 사이트는 거부한다", () => {
  assert.equal(manifestAllowsPeer(PARTNER_NETWORK_URL, manifest), true);
  assert.equal(manifestAllowsPeer("https://deadline-desk-agent.pages.dev/other_network", manifest), true);
  assert.equal(manifestAllowsPeer("https://evil.example/deadline_desk", manifest), false);
  assert.equal(manifest.peer_policy.mode, "closed", "peer_policy는 closed여야 합니다");

  // 에이전트 tools에 적힌 partner URL마다 동의 카드 이름과 허용 origin이 있어야 합니다.
  for (const agent of networkConfig.tools) {
    for (const ref of agent.tools || []) {
      if (!/^https?:\/\//.test(ref)) continue;
      assert.ok(networkConfig.link_labels?.[ref], `${ref}에 link_labels 이름이 없습니다`);
      assert.ok(
        manifest.allowed_peers.includes(new URL(ref).origin),
        `${new URL(ref).origin}이 allowed_peers에 없습니다`,
      );
      assert.match(agent.instructions, new RegExp(`\\b${new URL(ref).pathname.split("/").pop()}\\b`), `${agent.name} 지시문이 partner 도구 이름을 말하지 않습니다`);
    }
  }
});

test("peer: 공고 목록이 partner 보드 링크를 함께 준다(동의 카드 뒤에 건네는 링크)", () => {
  const list = App.page.listContests({ days: 7 });
  const partner = list.partner_boards.find((item) => item.name === "Deadline Desk");
  assert.ok(partner, "partner_boards에 Deadline Desk가 없습니다");
  assert.equal(partner.url, "https://deadline-desk-agent.pages.dev/");
  assert.ok(partner.what.length > 10, "partner 설명이 비었습니다");
});

test("데이터 무결성: 모든 공고에 마감일·출처·인용·제출물이 있다", () => {
  assert.ok(dataRaw.contests.length >= 15, `공고가 ${dataRaw.contests.length}건뿐입니다`);
  const ids = dataRaw.contests.map((contest) => contest.id);
  assert.equal(new Set(ids).size, ids.length, "공고 id가 중복됩니다");
  for (const contest of dataRaw.contests) {
    assert.ok(!Number.isNaN(new Date(contest.deadline).getTime()), `${contest.id} 마감일`);
    assert.match(contest.source_url, /^https:\/\//, `${contest.id} 출처`);
    assert.ok(contest.evidence.length > 0, `${contest.id} 근거`);
    assert.ok(contest.submission.length > 0, `${contest.id} 제출물`);
    for (const item of contest.evidence) {
      assert.ok(item.quote.length > 5, `${contest.id}/${item.claim} 인용문`);
      assert.match(item.source_url, /^https:\/\//, `${contest.id}/${item.claim} 출처`);
    }
  }
});
