// Deadline Keeper 마감 지킴이 — 페이지 스크립트.
// 사이트의 모든 상태와 동작은 이 파일의 페이지 객체(App.page)에 있습니다. 페이지의 버튼과
// 에이전트 액션(site-actions.js)이 같은 메서드를 호출하므로 규칙이 한 곳에만 있습니다.
// index.html이 이 파일을 <script type="module" src="app.js">로 불러옵니다.

const STORAGE_KEY = "deadlinekeeper.v1";
const DAY_MS = 86400000;
const KST = "Asia/Seoul";

// 이 보드에 없는 공고를 물어보는 partner 에이전트 사이트. index.html의 링크와 같은 곳이며,
// 에이전트가 방문자에게 건네는 링크도 여기서 나옵니다(agent-manifest.json의 allowed_peers).
const PARTNER_BOARDS = [
  {
    name: "Deadline Desk",
    url: "https://deadline-desk-agent.pages.dev/",
    what: "영어권 공모전·해커톤 보드. 방문자가 동의하면 이 페이지의 에이전트가 그 사이트의 에이전트에게 열려 있는 공고를 물어봅니다.",
  },
];

export class App {
  static page = null;
}

/** 마감 지킴이 페이지의 상태와 동작. */
class DeadlineKeeper {
  constructor() {
    this.data = { version: "", updatedAt: "", note: "" };
    this.contests = [];
    this.dataError = null;
    this.store = { checklists: {} };
    this.filter = { range: "all", sort: "deadline", query: "" };
    this.selectedId = null;
    this.loadStore();
  }

  // ---------------------------------------------------------------- 저장소

  /** localStorage에서 체크 상태를 읽습니다. 실패하면 메모리 상태로 계속 동작합니다. */
  loadStore() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.checklists && typeof parsed.checklists === "object") {
        this.store = { checklists: parsed.checklists };
      }
    } catch (error) {
      console.warn("저장된 체크 상태를 읽지 못했습니다", error);
      this.store = { checklists: {} };
    }
  }

  /** 체크 상태를 localStorage에 저장합니다. */
  saveStore() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(this.store));
    } catch (error) {
      console.warn("체크 상태를 저장하지 못했습니다", error);
    }
  }

  // ---------------------------------------------------------------- 데이터

  /** 공고 JSON을 읽어 페이지 상태에 넣습니다. 부팅과 테스트가 함께 씁니다. */
  loadFromObject(payload) {
    this.data = {
      version: String(payload?.version || ""),
      updatedAt: String(payload?.updated_at || ""),
      note: String(payload?.note || ""),
    };
    this.contests = Array.isArray(payload?.contests) ? payload.contests.map((contest) => this.normalize(contest)) : [];
    this.dataError = null;
    if (!this.selectedId && this.contests.length) {
      this.selectedId = null;
    }
    return this;
  }

  /** 공고 한 건을 사이트가 쓰는 모양으로 맞춥니다. */
  normalize(contest) {
    const submission = Array.isArray(contest.submission) ? contest.submission.map(String) : [];
    return {
      ...contest,
      id: String(contest.id),
      title: String(contest.title || ""),
      organizer: String(contest.organizer || ""),
      deadline: String(contest.deadline || ""),
      deadline_note: String(contest.deadline_note || ""),
      prize: String(contest.prize || ""),
      prize_note: String(contest.prize_note || ""),
      url: String(contest.url || ""),
      source_url: String(contest.source_url || ""),
      confidence: contest.confidence === "verified" ? "verified" : "partial",
      team: String(contest.team || "unknown"),
      eligibility: {
        min_age: Number.isFinite(contest?.eligibility?.min_age) ? contest.eligibility.min_age : null,
        residence_allow: Array.isArray(contest?.eligibility?.residence_allow) ? contest.eligibility.residence_allow : [],
        residence_deny: Array.isArray(contest?.eligibility?.residence_deny) ? contest.eligibility.residence_deny : [],
        accounts: Array.isArray(contest?.eligibility?.accounts) ? contest.eligibility.accounts : [],
        notes: Array.isArray(contest?.eligibility?.notes) ? contest.eligibility.notes.map(String) : [],
      },
      evidence: Array.isArray(contest.evidence) ? contest.evidence : [],
      submission,
      lead_days: Array.isArray(contest.lead_days) ? contest.lead_days : [],
      checked_at: String(contest.checked_at || ""),
    };
  }

  /** 페이지를 부팅합니다. 데이터를 못 읽어도 페이지는 살아 있습니다. */
  async boot() {
    try {
      const response = await fetch("data/contests.json", { cache: "no-cache" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.loadFromObject(await response.json());
    } catch (error) {
      this.dataError = `공고 데이터를 불러오지 못했습니다 (${error.message}). 로컬 서버로 열어 주세요.`;
    }
    this.render();
  }

  /** 공고 id로 한 건을 찾습니다. */
  contest(id) {
    return this.contests.find((item) => item.id === id) || null;
  }

  /** 모델이 쓸 수 있는 공고 id 목록. */
  contestIds() {
    return this.contests.map((item) => item.id);
  }

  // ---------------------------------------------------------------- 날짜

  /** 지금 시각. */
  now() {
    return new Date();
  }

  /** 지금의 한국 시각 날짜(YYYY-MM-DD). */
  todayIso(now = this.now()) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now);
  }

  /** 날짜를 2027.01.12(화) 01:00 모양으로 적습니다. */
  formatKst(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "날짜 확인 필요";
    const ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(date);
    const weekday = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, weekday: "short" }).format(date);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: KST, hour: "2-digit", minute: "2-digit", hour12: false,
    }).format(date);
    const [year, month, day] = ymd.split("-");
    return `${year}.${month}.${day}(${weekday}) ${time}`;
  }

  /** 날짜를 2027.01.12(화) 모양으로 적습니다(시각 없이). */
  dateText(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "날짜 확인 필요";
    const ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit",
    }).format(date);
    const weekday = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, weekday: "short" }).format(date);
    const [year, month, day] = ymd.split("-");
    return `${year}.${month}.${day}(${weekday})`;
  }

  /** 마감까지 남은 시간과 표시 문구. */
  remaining(iso, now = this.now()) {
    const deadline = new Date(iso);
    if (Number.isNaN(deadline.getTime())) {
      return { ms: null, days: null, state: "unknown", text: "확인 필요" };
    }
    const ms = deadline.getTime() - now.getTime();
    if (ms < 0) {
      const daysPast = Math.floor(-ms / DAY_MS);
      return { ms, days: -daysPast, state: "past", text: daysPast === 0 ? "오늘 지남" : `지남 (${daysPast}일 전)` };
    }
    const days = Math.floor(ms / DAY_MS);
    const hours = Math.floor((ms % DAY_MS) / 3600000);
    if (days === 0) {
      return { ms, days: 0, state: "today", text: hours <= 0 ? "1시간 안" : `오늘 마감 · ${hours}시간` };
    }
    return { ms, days, state: days <= 3 ? "soon" : "open", text: `D-${days}` };
  }

  // ---------------------------------------------------------------- 체크리스트

  /** 공고 한 건의 제출물 항목과 id. */
  checklistItems(contest) {
    return contest.submission.map((label, index) => {
      const id = `s${index}`;
      const done = Boolean(this.store.checklists[contest.id]?.[id]);
      return { id, label, done };
    });
  }

  /** 공고 한 건의 진행 상황. */
  checklistProgress(contest) {
    const items = this.checklistItems(contest);
    const done = items.filter((item) => item.done).length;
    return { done, total: items.length, items };
  }

  /** 사용자가 이 사이트에서 직접 정리한 항목이 있는지. */
  hasProgress(contest) {
    const record = this.store.checklists[contest.id];
    return Boolean(record && Object.values(record).some(Boolean));
  }

  // ---------------------------------------------------------------- 읽기

  /** 공고 한 건의 요약. 목록과 모델 결과가 함께 씁니다. */
  summary(contest, now = this.now()) {
    const remaining = this.remaining(contest.deadline, now);
    const progress = this.checklistProgress(contest);
    return {
      id: contest.id,
      title: contest.title,
      organizer: contest.organizer,
      mode: contest.mode,
      deadline: contest.deadline,
      deadline_kst: this.formatKst(contest.deadline),
      deadline_note: contest.deadline_note,
      deadline_state: remaining.state,
      days_left: remaining.days,
      remaining_text: remaining.text,
      prize: contest.prize,
      url: contest.url,
      confidence: contest.confidence,
      checked_at: contest.checked_at,
      checklist_done: progress.done,
      checklist_total: progress.total,
    };
  }

  /** 페이지 전체 상태. 모델은 이걸 먼저 읽습니다. */
  getState() {
    const now = this.now();
    const summaries = this.contests.map((contest) => this.summary(contest, now));
    const counts = {
      total: summaries.length,
      due_this_week: summaries.filter((item) => item.deadline_state !== "past" && item.days_left !== null && item.days_left <= 7).length,
      due_today: summaries.filter((item) => item.deadline_state === "today").length,
      past: summaries.filter((item) => item.deadline_state === "past").length,
      verified: summaries.filter((item) => item.confidence === "verified").length,
    };
    return {
      today: { iso: this.todayIso(now), text: this.dateText(now), now_kst: this.formatKst(now) },
      dataset: { version: this.data.version, updated_at: this.data.updatedAt, note: this.data.note },
      counts,
      contests: summaries,
      filters: { ...this.filter },
      selected: this.selectedId,
      checklist_key: STORAGE_KEY,
    };
  }

  /** 마감이 가까운 순서로 거른 목록. */
  listContests(args = {}) {
    const now = this.now();
    const days = Number.isFinite(args.days) ? args.days : 7;
    const includePast = args.include_past === true;
    const query = String(args.query || "").trim().toLowerCase();
    const rows = this.contests
      .map((contest) => this.summary(contest, now))
      .filter((item) => {
        if (!includePast && item.deadline_state === "past") return false;
        if (days < 900 && item.days_left !== null && item.days_left > days) return false;
        if (query) {
          const haystack = `${item.title} ${item.organizer} ${item.prize} ${item.url}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
    return {
      today: this.todayIso(now),
      days,
      include_past: includePast,
      count: rows.length,
      contests: rows,
      partner_boards: PARTNER_BOARDS.map((partner) => ({ ...partner })),
    };
  }

  /** 공고 한 건의 전체 내용. 근거 문장과 제출물, 체크 상태를 함께 돌려줍니다. */
  getContestDetail(args = {}) {
    const contest = this.contest(String(args.contest_id || ""));
    if (!contest) {
      return { ok: false, reason: "그 id의 공고가 없습니다. website_get_contests로 id를 확인하세요.", field: "contest_id" };
    }
    const now = this.now();
    return {
      ok: true,
      ...this.summary(contest, now),
      source_url: contest.source_url,
      team: contest.team,
      eligibility: contest.eligibility,
      evidence: contest.evidence,
      submission: this.checklistItems(contest),
      lead_days: contest.lead_days,
      checked_at: contest.checked_at,
      today: this.todayIso(now),
    };
  }

  // ---------------------------------------------------------------- 자격 판정

  /** 한 요건의 근거 문장. 그대로 옮긴 인용문만 근거로 인정합니다. */
  evidenceFor(contest, claim) {
    const found = contest.evidence.find((item) => item.claim === claim && item.verbatim === true);
    if (!found) {
      const partial = contest.evidence.find((item) => item.claim === claim);
      return {
        ok: false,
        quote: partial ? partial.quote : "",
        source_url: partial ? partial.source_url : contest.source_url,
        note: partial ? "공식 문장을 그대로 옮긴 인용이 아니라 근거로 쓰지 않습니다." : "이 요건의 근거 문장이 데이터에 없습니다.",
      };
    }
    return { ok: true, quote: found.quote, source_url: found.source_url, note: "" };
  }

  /**
   * 나이·거주지·팀 여부·계정을 받아 지원 가능/불가/확인 필요를 가릅니다.
   * 모든 판정에 근거 문장 인용을 붙이고, 근거가 없으면 반드시 '확인필요'입니다.
   */
  checkEligibility(args = {}) {
    const contest = this.contest(String(args.contest_id || ""));
    if (!contest) {
      return { ok: false, reason: "그 id의 공고가 없습니다. website_get_contests로 id를 확인하세요.", field: "contest_id" };
    }
    const age = Number(args.age);
    if (!Number.isFinite(age) || age < 0 || age > 120) {
      return { ok: false, reason: "나이는 0~120 사이 숫자로 주세요.", field: "age" };
    }
    const residence = String(args.residence || "").trim();
    if (!residence) {
      return { ok: false, reason: "거주 국가/지역을 주세요. 예: KR", field: "residence" };
    }
    const solo = args.solo === true;
    const accounts = Array.isArray(args.accounts) ? args.accounts.map((item) => String(item).toLowerCase()) : [];

    const checks = [];
    const rules = contest.eligibility;

    // 나이
    const ageEvidence = this.evidenceFor(contest, "min_age");
    if (rules.min_age === null) {
      checks.push({ claim: "min_age", verdict: "확인필요", message: "이 공고에는 최소 연령 요건 문장이 데이터에 없습니다.", ...ageEvidence });
    } else if (!ageEvidence.ok) {
      checks.push({ claim: "min_age", verdict: "확인필요", message: `최소 ${rules.min_age}세로 적혀 있지만 공식 인용문을 확인하지 못했습니다.`, ...ageEvidence });
    } else if (age < rules.min_age) {
      checks.push({ claim: "min_age", verdict: "불가", message: `만 ${rules.min_age}세 이상이어야 합니다 (입력: ${age}세).`, ...ageEvidence });
    } else {
      checks.push({ claim: "min_age", verdict: "가능", message: `만 ${rules.min_age}세 이상 요건을 채웁니다.`, ...ageEvidence });
    }

    // 거주지
    const residenceEvidence = this.evidenceFor(contest, "residence");
    const denied = rules.residence_deny.some((region) => region.toLowerCase() === residence.toLowerCase());
    const allowed = rules.residence_allow.includes("*") || rules.residence_allow.some((region) => region.toLowerCase() === residence.toLowerCase());
    if (!residenceEvidence.ok) {
      checks.push({ claim: "residence", verdict: "확인필요", message: "거주지 요건의 공식 인용문을 확인하지 못했습니다.", ...residenceEvidence });
    } else if (denied) {
      checks.push({ claim: "residence", verdict: "불가", message: `${residence} 거주자는 참가할 수 없습니다.`, ...residenceEvidence });
    } else if (!allowed) {
      checks.push({ claim: "residence", verdict: "확인필요", message: `${residence}가 참가 가능 지역 목록에 없습니다. 주최 측 확인이 필요합니다.`, ...residenceEvidence });
    } else {
      checks.push({ claim: "residence", verdict: "가능", message: `${residence}에서 참가할 수 있습니다.`, ...residenceEvidence });
    }

    // 팀 여부
    const teamEvidence = this.evidenceFor(contest, "team");
    const teamMode = contest.team;
    if (!teamEvidence.ok) {
      checks.push({ claim: "team", verdict: "확인필요", message: "팀 구성 요건의 공식 인용문을 확인하지 못했습니다.", ...teamEvidence });
    } else if (teamMode === "solo_only" && !solo) {
      checks.push({ claim: "team", verdict: "불가", message: "개인전입니다. 팀으로는 참가할 수 없습니다.", ...teamEvidence });
    } else if (teamMode === "team" && solo) {
      checks.push({ claim: "team", verdict: "확인필요", message: "팀 구성이 원칙입니다. 개인 참여 가능 여부를 주최 측에 확인하세요.", ...teamEvidence });
    } else if (teamMode === "team_1to4" && !solo) {
      checks.push({ claim: "team", verdict: "확인필요", message: "1~4인 팀으로 참가합니다. 팀 인원을 확인하세요.", ...teamEvidence });
    } else {
      checks.push({ claim: "team", verdict: "가능", message: solo ? "개인으로 참가할 수 있습니다." : "팀으로 참가할 수 있습니다.", ...teamEvidence });
    }

    // 계정
    const missingAccounts = rules.accounts.filter((account) => !accounts.includes(account.toLowerCase()));
    if (rules.accounts.length === 0) {
      checks.push({ claim: "account", verdict: "가능", message: "필요한 계정이 데이터에 없습니다.", ok: true, quote: "", source_url: contest.source_url, note: "" });
    } else if (missingAccounts.length) {
      checks.push({ claim: "account", verdict: "확인필요", message: `준비가 필요한 계정: ${missingAccounts.join(", ")}`, ok: true, quote: "", source_url: contest.source_url, note: "계정 보유 여부는 입력값으로만 판단합니다." });
    } else {
      checks.push({ claim: "account", verdict: "가능", message: "필요한 계정을 모두 가지고 있습니다.", ok: true, quote: "", source_url: contest.source_url, note: "" });
    }

    const verdict = checks.some((item) => item.verdict === "불가")
      ? "불가"
      : checks.some((item) => item.verdict === "확인필요") ? "확인필요" : "가능";

    return {
      ok: true,
      contest_id: contest.id,
      title: contest.title,
      verdict,
      reasons: checks.map((item) => ({
        claim: item.claim,
        verdict: item.verdict,
        message: item.message,
        quote: item.quote || "",
        source_url: item.source_url || contest.source_url,
        note: item.note || "",
      })),
      quoted_evidence: checks.filter((item) => item.quote).map((item) => ({ claim: item.claim, quote: item.quote, source_url: item.source_url })),
      notes: rules.notes,
      confidence: contest.confidence,
      today: this.todayIso(),
    };
  }

  // ---------------------------------------------------------------- 체크리스트 생성

  /** 공고 한 건의 제출물 체크리스트와 마감 역산 일정을 만듭니다. */
  buildChecklist(args = {}) {
    const contest = this.contest(String(args.contest_id || ""));
    if (!contest) {
      return { ok: false, reason: "그 id의 공고가 없습니다. website_get_contests로 id를 확인하세요.", field: "contest_id" };
    }
    const now = this.now();
    const deadline = new Date(contest.deadline);
    if (Number.isNaN(deadline.getTime())) {
      return { ok: false, reason: "이 공고의 마감일이 데이터에 없습니다.", field: "contest_id" };
    }
    const progress = this.checklistProgress(contest);
    const schedule = contest.lead_days
      .map((lead) => {
        const date = new Date(deadline.getTime() - Number(lead.days) * DAY_MS);
        return {
          date: new Intl.DateTimeFormat("en-CA", { timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit" }).format(date),
          date_text: this.dateText(date),
          days_before_deadline: Number(lead.days),
          task: String(lead.task),
          state: date.getTime() < now.getTime() ? "지남" : "예정",
        };
      })
      .sort((a, b) => b.days_before_deadline - a.days_before_deadline);
    return {
      ok: true,
      contest_id: contest.id,
      title: contest.title,
      deadline: deadline.toISOString(),
      deadline_kst: this.formatKst(deadline),
      remaining_text: this.remaining(contest.deadline, now).text,
      today: this.todayIso(now),
      items: progress.items.map((item) => ({
        id: item.id,
        label: item.label,
        done: item.done,
        due_kst: this.formatKst(deadline),
        note: "마감 전까지 제출",
      })),
      schedule,
      progress: { done: progress.done, total: progress.total },
    };
  }

  // ---------------------------------------------------------------- 쓰기

  /** 제출물 체크 한 줄을 켜고 끕니다. 페이지에서 되돌릴 수 있는 변경입니다. */
  toggleChecklistItem(args = {}) {
    const contest = this.contest(String(args.contest_id || ""));
    if (!contest) {
      return { ok: false, reason: "그 id의 공고가 없습니다.", field: "contest_id" };
    }
    const itemId = String(args.item_id || "");
    const items = this.checklistItems(contest);
    const target = items.find((item) => item.id === itemId);
    if (!target) {
      return { ok: false, reason: `이 공고의 제출물 항목이 아닙니다: ${itemId}`, field: "item_id" };
    }
    const wanted = args.done === undefined ? !target.done : args.done === true;
    const record = { ...(this.store.checklists[contest.id] || {}) };
    if (wanted) record[itemId] = true;
    else delete record[itemId];
    this.store.checklists[contest.id] = record;
    this.saveStore();
    this.render();
    const progress = this.checklistProgress(contest);
    return {
      ok: true,
      contest_id: contest.id,
      item_id: itemId,
      label: target.label,
      done: wanted,
      progress: { done: progress.done, total: progress.total },
      items: progress.items,
    };
  }

  /** 체크 상태를 모두 지웁니다. 페이지 전용 동작입니다. */
  resetChecklists() {
    this.store = { checklists: {} };
    this.saveStore();
    this.render();
    return { ok: true, cleared: true };
  }

  // ---------------------------------------------------------------- 화면

  /** 페이지 전체를 다시 그립니다. */
  render() {
    if (typeof document === "undefined") return;
    this.renderSummary();
    this.renderList();
    this.renderDetail();
    this.renderTimeline();
    this.renderDataNote();
  }

  /** 상단 요약 카드. */
  renderSummary() {
    const state = this.getState();
    const urgent = this.contests
      .map((contest) => this.remaining(contest.deadline))
      .filter((item) => item.state !== "past" && item.days !== null && item.days <= 7).length;
    const openItems = this.contests.reduce((total, contest) => {
      const progress = this.checklistProgress(contest);
      const soon = this.remaining(contest.deadline);
      return soon.state === "past" ? total : total + (progress.total - progress.done);
    }, 0);
    const doneContests = this.contests.filter((contest) => {
      const progress = this.checklistProgress(contest);
      return progress.total > 0 && progress.done === progress.total;
    }).length;
    const set = (id, value) => {
      const node = document.querySelector(id);
      if (node) node.textContent = value;
    };
    set("#stat-urgent", `${urgent}건`);
    set("#stat-todo", `${openItems}개`);
    set("#stat-done", `${doneContests}건`);
    set("#today-label", state.today.now_kst);
  }

  /** 거른 목록을 그립니다. */
  renderList() {
    const list = document.querySelector("#contest-list");
    if (!list) return;
    const now = this.now();
    const range = this.filter.range;
    const query = this.filter.query.trim().toLowerCase();
    let rows = this.contests.map((contest) => ({ contest, summary: this.summary(contest, now) }));
    rows = rows.filter(({ contest, summary }) => {
      if (range === "week" && !(summary.deadline_state !== "past" && summary.days_left !== null && summary.days_left <= 7)) return false;
      if (range === "today" && summary.deadline_state !== "today") return false;
      if (range === "done" && !(summary.checklist_total > 0 && summary.checklist_done === summary.checklist_total)) return false;
      if (range === "open" && summary.deadline_state === "past") return false;
      if (query && !`${contest.title} ${contest.organizer} ${contest.prize}`.toLowerCase().includes(query)) return false;
      return true;
    });
    if (this.filter.sort === "name") {
      rows.sort((a, b) => a.contest.title.localeCompare(b.contest.title, "ko"));
    } else {
      rows.sort((a, b) => new Date(a.contest.deadline) - new Date(b.contest.deadline));
    }
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "조건에 맞는 공고가 없습니다.";
      list.append(empty);
      return;
    }
    for (const { contest, summary } of rows) {
      const card = document.createElement("article");
      card.className = "card";
      card.dataset.contestId = contest.id;
      if (this.selectedId === contest.id) card.classList?.add("is-selected");
      if (summary.deadline_state === "past") card.classList?.add("is-past");

      const head = document.createElement("div");
      head.className = "card-head";
      const title = document.createElement("h3");
      title.textContent = contest.title;
      const badge = document.createElement("span");
      badge.className = `badge badge-${summary.deadline_state}`;
      badge.textContent = summary.remaining_text;
      head.append(title, badge);

      const meta = document.createElement("p");
      meta.className = "card-meta";
      meta.textContent = `${summary.deadline_kst} 마감 · ${contest.organizer}`;

      const prize = document.createElement("p");
      prize.className = "card-prize";
      prize.textContent = contest.prize;

      const foot = document.createElement("div");
      foot.className = "card-foot";
      const progress = document.createElement("span");
      progress.className = "progress";
      progress.textContent = `제출물 ${summary.checklist_done}/${summary.checklist_total}`;
      const confidence = document.createElement("span");
      confidence.className = `confidence ${contest.confidence}`;
      confidence.textContent = contest.confidence === "verified" ? "공식 인용 확인" : "일부 확인 필요";
      foot.append(progress, confidence);

      const actions = document.createElement("div");
      actions.className = "card-actions";
      const detailButton = document.createElement("button");
      detailButton.type = "button";
      detailButton.className = "ghost";
      detailButton.textContent = "체크리스트";
      detailButton.setAttribute("aria-label", `${contest.title} 체크리스트 열기`);
      detailButton.addEventListener("click", () => {
        this.selectedId = contest.id;
        this.render();
        document.querySelector("#detail-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      const openLink = document.createElement("a");
      openLink.className = "link";
      openLink.href = contest.url;
      openLink.target = "_blank";
      openLink.rel = "noreferrer noopener";
      openLink.textContent = "공고 원문";
      openLink.setAttribute("aria-label", `${contest.title} 공고 원문 열기`);
      actions.append(detailButton, openLink);

      card.append(head, meta, prize, foot, actions);
      list.append(card);
    }
  }

  /** 선택한 공고의 상세와 체크리스트를 그립니다. */
  renderDetail() {
    const panel = document.querySelector("#detail-panel");
    if (!panel) return;
    panel.replaceChildren();
    const contest = this.contests.find((item) => item.id === this.selectedId);
    if (!contest) {
      const hint = document.createElement("p");
      hint.className = "empty";
      hint.textContent = "카드에서 '체크리스트'를 누르면 제출물과 마감 역산 일정이 여기에 열립니다.";
      panel.append(hint);
      return;
    }
    const summary = this.summary(contest);
    const heading = document.createElement("h3");
    heading.textContent = contest.title;
    const deadline = document.createElement("p");
    deadline.className = "detail-deadline";
    deadline.textContent = `${summary.deadline_kst} 마감 (${summary.remaining_text})${contest.deadline_note ? ` · ${contest.deadline_note}` : ""}`;
    panel.append(heading, deadline);

    if (contest.eligibility.notes.length) {
      const noteList = document.createElement("ul");
      noteList.className = "notes";
      for (const note of contest.eligibility.notes) {
        const li = document.createElement("li");
        li.textContent = note;
        noteList.append(li);
      }
      panel.append(noteList);
    }

    const checklist = this.buildChecklist({ contest_id: contest.id });
    if (checklist.ok) {
      const list = document.createElement("ul");
      list.className = "checklist";
      for (const item of checklist.items) {
        const li = document.createElement("li");
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = item.done;
        box.dataset.itemId = item.id;
        box.setAttribute("aria-label", `${contest.title} 제출물: ${item.label}`);
        box.addEventListener("change", () => {
          this.toggleChecklistItem({ contest_id: contest.id, item_id: item.id, done: box.checked });
        });
        const text = document.createElement("span");
        text.textContent = item.label;
        label.append(box, text);
        li.append(label);
        list.append(li);
      }
      panel.append(list);

      const scheduleTitle = document.createElement("h4");
      scheduleTitle.textContent = "마감 역산 일정";
      const schedule = document.createElement("ol");
      schedule.className = "schedule";
      for (const step of checklist.schedule) {
        const li = document.createElement("li");
        li.textContent = `${step.date_text} · ${step.task}${step.state === "지남" ? " (지남)" : ""}`;
        schedule.append(li);
      }
      panel.append(scheduleTitle, schedule);
    }

    const sourceTitle = document.createElement("h4");
    sourceTitle.textContent = "근거 문장";
    const sources = document.createElement("ul");
    sources.className = "sources";
    for (const item of contest.evidence) {
      const li = document.createElement("li");
      const quote = document.createElement("q");
      quote.textContent = item.quote;
      const link = document.createElement("a");
      link.href = item.source_url;
      link.target = "_blank";
      link.rel = "noreferrer noopener";
      link.className = "link";
      link.textContent = "출처";
      const flag = document.createElement("span");
      flag.className = `confidence ${item.verbatim ? "verified" : "partial"}`;
      flag.textContent = item.verbatim ? "원문 인용" : "요약";
      li.append(quote, " ", link, " ", flag);
      sources.append(li);
    }
    panel.append(sourceTitle, sources);
  }

  /** 이번 주 마감을 요일 막대로 그립니다. */
  renderTimeline() {
    const bar = document.querySelector("#timeline");
    if (!bar) return;
    bar.replaceChildren();
    const now = this.now();
    const start = new Date(now.getTime());
    start.setHours(0, 0, 0, 0);
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      days.push(new Date(start.getTime() + i * DAY_MS));
    }
    for (const day of days) {
      const column = document.createElement("div");
      column.className = "day";
      const label = document.createElement("span");
      label.className = "day-label";
      label.textContent = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, weekday: "short" }).format(day);
      const date = document.createElement("span");
      date.className = "day-date";
      date.textContent = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, month: "numeric", day: "numeric" }).format(day);
      column.append(label, date);
      const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit" }).format(day);
      const due = this.contests.filter((contest) => {
        const key = new Intl.DateTimeFormat("en-CA", { timeZone: KST, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(contest.deadline));
        return key === dayKey;
      });
      const marks = document.createElement("ul");
      marks.className = "day-marks";
      for (const contest of due) {
        const mark = document.createElement("li");
        mark.textContent = contest.title;
        marks.append(mark);
      }
      column.append(marks);
      bar.append(column);
    }
  }

  /** 데이터 기준일 안내. */
  renderDataNote() {
    const node = document.querySelector("#data-note");
    if (!node) return;
    if (this.dataError) {
      node.textContent = this.dataError;
      node.classList?.add("error");
      return;
    }
    node.classList?.remove("error");
    node.textContent = `공고 ${this.contests.length}건 · 데이터 v${this.data.version || "-"} · ${this.data.updatedAt || "-"} 확인 · 공식 페이지 문장을 그대로 인용한 항목만 '공식 인용 확인'으로 표시합니다.`;
  }

  /** 필터와 검색을 페이지에 연결합니다. */
  bindControls() {
    if (typeof document === "undefined") return;
    for (const button of document.querySelectorAll("[data-range]")) {
      button.addEventListener("click", () => {
        this.filter.range = button.dataset.range;
        for (const other of document.querySelectorAll("[data-range]")) {
          other.classList?.toggle("is-active", other === button);
          other.setAttribute("aria-pressed", other === button ? "true" : "false");
        }
        this.renderList();
      });
    }
    const sort = document.querySelector("#sort-select");
    sort?.addEventListener("change", () => {
      this.filter.sort = sort.value;
      this.renderList();
    });
    const search = document.querySelector("#search-input");
    search?.addEventListener("input", () => {
      this.filter.query = search.value;
      this.renderList();
    });
    const reset = document.querySelector("#reset-button");
    reset?.addEventListener("click", () => {
      if (globalThis.confirm("체크한 제출물을 모두 지울까요? 되돌릴 수 없습니다.")) {
        this.resetChecklists();
      }
    });
  }
}

App.page = new DeadlineKeeper();

if (typeof document !== "undefined") {
  App.page.bindControls();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.boot());
  } else {
    App.page.boot();
  }
}

export { DeadlineKeeper };
