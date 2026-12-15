// 마감 지킴이의 페이지 동작을 에이전트 런타임에 등록합니다.
// agent-manifest.json의 actions.module이 이 파일을 불러오고, actions.agentTools에 적힌
// 이름만 모델 도구 website_<name>이 됩니다.
//
// 모든 동작은 app.js가 내보내는 페이지 객체(App.page)를 그대로 부릅니다. 판정 규칙과
// 데이터 처리는 페이지 쪽에만 있고, 이 파일은 이름과 입력 스키마를 붙일 뿐입니다.
import { App } from "./app.js";

/** 페이지 동작을 액션으로 설명합니다. */
class SiteActions {
  /** 런타임이 부르는 등록 진입점. */
  static registerActions(actions) {
    actions.register(SiteActions.getContestsAction());
    actions.register(SiteActions.getContestDetailAction());
    actions.register(SiteActions.checkEligibilityAction());
    actions.register(SiteActions.buildChecklistAction());
    actions.register(SiteActions.toggleChecklistItemAction());
  }

  /** 마감이 가까운 공고 목록. */
  static getContestsAction() {
    return {
      name: "get_contests",
      description:
        "Read this site's contest list with each contest's deadline (KST), days left, prize, URL and checklist progress. Call it first for any question about what is due, what is closing, or what pays. Filter with days (default 7) and include_past (default false). Returns today's date too.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          days: {
            type: "integer",
            minimum: 0,
            maximum: 900,
            description: "How many days ahead to include from today. Default 7. Use 900 for all open contests.",
          },
          include_past: {
            type: "boolean",
            description: "Include contests whose deadline has already passed. Default false.",
          },
          query: {
            type: "string",
            maxLength: 60,
            description: "Optional text to match in the title, organizer, prize or URL.",
          },
        },
      },
      execute: SiteActions.getContests,
    };
  }

  static getContests(args) {
    return App.page.listContests(args);
  }

  /** 공고 한 건의 근거 문장·제출물·체크 상태. */
  static getContestDetailAction() {
    return {
      name: "get_contest_detail",
      description:
        "Read one contest in full: official rules, prize, eligibility fields, submission items with their checked state, the deadline-schedule plan, and evidence quotes with their source URL. Call it before judging eligibility or building a checklist for that contest.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["contest_id"],
        properties: {
          contest_id: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "Contest id from website_get_contests, such as open-agentic-web.",
          },
        },
      },
      execute: SiteActions.getContestDetail,
    };
  }

  static getContestDetail(args) {
    return App.page.getContestDetail(args);
  }

  /** 자격 판정: 가능 / 불가 / 확인필요 + 인용 근거. */
  static checkEligibilityAction() {
    return {
      name: "check_eligibility",
      description:
        "Judge whether the visitor can enter one contest from age, residence country code, solo or team, and the accounts they hold. Returns verdict 가능, 불가 or 확인필요, a reason per requirement, and the official quote behind each. Ask the visitor for any value you do not have; never guess one. A requirement with no verbatim quote returns 확인필요.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["contest_id", "age", "residence", "solo"],
        properties: {
          contest_id: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "Contest id from website_get_contests.",
          },
          age: {
            type: "integer",
            minimum: 0,
            maximum: 120,
            description: "The visitor's age in years, from the visitor.",
          },
          residence: {
            type: "string",
            minLength: 2,
            maxLength: 40,
            description: "Country or region of residence, as a code or name, such as KR or 대한민국.",
          },
          solo: {
            type: "boolean",
            description: "True when the visitor enters alone, false when with a team.",
          },
          accounts: {
            type: "array",
            maxItems: 12,
            description: "Accounts the visitor says they already have, each a short name such as devpost, github or twilio.",
            items: { type: "string", minLength: 1, maxLength: 30 },
          },
        },
      },
      execute: SiteActions.checkEligibility,
    };
  }

  static checkEligibility(args) {
    return App.page.checkEligibility(args);
  }

  /** 제출물 체크리스트 + 마감 역산 일정. */
  static buildChecklistAction() {
    return {
      name: "build_checklist",
      description:
        "Build the submission checklist for one contest with each item's deadline and a schedule counted back from the deadline (for example 'video 7 days before'). Returns the checked state of each item too. Call it when the visitor asks what to prepare or how to plan the remaining days.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["contest_id"],
        properties: {
          contest_id: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "Contest id from website_get_contests.",
          },
        },
      },
      execute: SiteActions.buildChecklist,
    };
  }

  static buildChecklist(args) {
    return App.page.buildChecklist(args);
  }

  /** 제출물 체크 한 줄 켜고 끄기. */
  static toggleChecklistItemAction() {
    return {
      name: "toggle_checklist_item",
      description:
        "Call it only when the visitor asks to tick or untick a submission item on this page. Pass contest_id and item_id from website_build_checklist, and done (true to tick, false to untick). Returns the item's new state and the contest's progress. This is a page change the visitor can undo on the page.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["contest_id", "item_id"],
        properties: {
          contest_id: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "Contest id from website_get_contests.",
          },
          item_id: {
            type: "string",
            minLength: 1,
            maxLength: 20,
            description: "Submission item id from website_build_checklist, such as s0.",
          },
          done: {
            type: "boolean",
            description: "True to tick the item, false to untick it. Leave it out to flip the current state.",
          },
        },
      },
      execute: SiteActions.toggleChecklistItem,
    };
  }

  static toggleChecklistItem(args) {
    return App.page.toggleChecklistItem(args);
  }
}

export const registerActions = SiteActions.registerActions;
export { SiteActions };
