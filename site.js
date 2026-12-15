// 페이지 안에 어시스턴트를 붙입니다. index.html이 <script type="module" src="site.js">로
// 불러옵니다. 런타임은 agent-manifest.json·네트워크 파일·site-actions.js를 이 폴더에서 읽습니다.
// 되돌릴 수 없는 액션이 없어 확인 대화상자(DIALOGS)는 비어 있습니다.

/** 페이지의 어시스턴트 섹션에서 브라우저 런타임을 부팅합니다. */
export class AssistantMount {
  /** 방문자가 키를 넣은 뒤의 첫 메시지. */
  static GREETING =
    "안녕하세요, 마감 지킴이입니다. 이번 주 마감 공고, 지원 자격 판정(근거 문장 포함), 제출물 체크리스트와 마감 역산 일정을 만들어 드릴 수 있어요. 이 보드에 없는 공고는 동의 카드를 누르면 partner 보드 Deadline Desk에 물어볼 수 있습니다. 예: “이번 주 마감 뭐 있어?” · “open-agentic-web 지원 가능해? 만 27세, 한국 거주, 혼자, Devpost 계정 있음” · “여기 없는 영어 공모전도 찾아줘. 12월 31일까지, 상금 1,000달러 이상”";

  /** 되돌릴 수 없는 액션이 없습니다. */
  static DIALOGS = {};

  /** 런타임을 부팅하고 결과를 상태 줄에 적습니다. */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      // 런타임을 여기서 불러와, 없거나 깨진 경우도 상태 줄에 남깁니다.
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "어시스턴트를 쓰려면 아래 AI 모델 설정에 제공자 키를 넣어 주세요."
        : "어시스턴트가 이 페이지에 연결됐습니다.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      // 어시스턴트가 없어도 페이지는 그대로 동작해야 합니다.
      status.textContent = "어시스턴트를 불러오지 못했습니다. 페이지는 그대로 쓸 수 있습니다.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /** 채팅이 방문자의 키를 기다리는지 확인합니다. */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /** 런타임의 기본 첫 메시지를 이 사이트의 인사로 바꿉니다. */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /** 액션 확인. 이 페이지에는 되돌릴 수 없는 액션이 없어 런타임 기본 동작을 씁니다. */
  static async review(items) {
    const confirmed = await AssistantMount.defaultReview(items);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /** 다른 사이트에 묻기 전 동의 카드. */
  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /** 동의 카드의 제목에 이름을 붙이고 초점을 옮깁니다. */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }

  /** 확인 대화상자의 내용. 이 페이지에는 쓰지 않지만 테스트가 모양을 확인합니다. */
  static dialogContent(item) {
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: AssistantMount.reviewDetails(item.action, item.arguments) || {},
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /** 되돌릴 수 없는 액션이 없으므로 세부 정보도 없습니다. */
  static reviewDetails() {
    return {};
  }

  /** 확인 대화상자를 엽니다(이 사이트에서는 쓰이지 않음). */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    const heading = document.createElement("h2");
    heading.textContent = content.title || "";
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence || "";
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm || "확인";
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline || "취소";
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(heading, sentence, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /** 닫힌 대화상자를 지우고 방문자의 선택을 돌려줍니다. */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /** 대화상자나 동의 카드 뒤에 초점을 채팅 입력으로 돌려놓습니다. */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// 브라우저에서만 부팅합니다. Node 테스트는 이 파일을 불러 대화상자 문구만 확인합니다.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
