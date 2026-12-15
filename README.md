# Deadline Keeper · 마감 지킴이

공모전·해커톤 공고의 **마감·자격·제출물**을 한 화면에서 보고, 브라우저에서 도는 **에이전트 3개**에게 물어볼 수 있는 **open agentic website**입니다. 서버·계정·API 키 없이 정적 호스팅에 올라가고, AI 호출은 방문자가 자기 키로 합니다.

> English: A static, open agentic website for people who juggle many contests and hackathons. It publishes a machine-readable agent network (`deadline_keeper.network.json`) plus a browser runtime, and every eligibility verdict carries a verbatim quote from the contest's official page. Nothing is judged without a quote: missing evidence returns `확인필요` (needs checking), never a guess.

- 만든 목적: Open Agentic Web Challenge (Cognizant, Devpost) 출품 — 마감 2027-01-12 01:00 KST
- 이 사이트가 하는 일: ①마감·상금·D-day 목록 ②자격 판정(가능/불가/확인필요 + 원문 인용) ③제출물 체크리스트 + 마감 역산 일정 ④이 보드에 없는 공고는 방문자가 동의 카드에서 허락한 뒤 partner 보드 **Deadline Desk**의 에이전트에게 묻기
- 이 사이트가 하지 않는 일: 대회 신청·제출 대행, 결제, 알림 발송, 공고 페이지 실시간 확인

## 1. 바로 실행하기

Node 22 이상이 필요합니다(빌드 스크립트와 테스트). 이 저장소에는 Node가 없어도 되도록 `work/open-agentic-web/tools/node`에 Node 22를 함께 두었습니다.

```shell
# 저장소 루트(work/open-agentic-web)에서
export PATH=$PWD/tools/node/bin:$PATH

# 정적 서버 (공개 파일에 CORS 헤더를 붙입니다)
node upstream/skills/agentify-website/scripts/serve_site.mjs site --port 8080
# → http://127.0.0.1:8080/
```

`python3 -m http.server 8080 --directory site`로도 화면은 뜨지만, CORS 헤더가 없어 다른 에이전트 사이트가 이 네트워크를 부를 수 없습니다. 링크 공유·호스팅 점검에는 `serve_site.mjs`를 쓰세요.

## 2. 빌드와 테스트

```shell
# HOCON → 네트워크 JSON, 매니페스트 검사, 발견 파일 생성
node upstream/skills/agentify-website/scripts/build_network.mjs \
  site/deadline_keeper.hocon --manifest site/agent-manifest.json

# 생성 파일이 최신인지만 검사 (쓰지 않음)
node upstream/skills/agentify-website/scripts/build_network.mjs \
  site/deadline_keeper.hocon --manifest site/agent-manifest.json --check

# 테스트 (실제 런타임 + 실제 페이지 코드, 모델만 스크립트)
node --test "site/tests/*.test.mjs"

# 화면 렌더링 점검(스텁 DOM): 목록·상세·타임라인·체크 저장
node site/tests/render-check.mjs
```

**실행 결과 (2026-12-15)**

| 검사 | 결과 |
| --- | --- |
| `build_network.mjs` | OK. 네트워크 1개, 에이전트 3명, website 액션 5개, 오류·경고 0 |
| `build_network.mjs --check` | OK. 생성 파일 6개 모두 최신 |
| `node --test` | **14/14 통과**. 모델 한 번 호출에 시스템 프롬프트 7,007자 + 도구 정의 4,481자 = **11,488자** (한도 16,000자). partner 검사 3개 포함 |
| `build_network.mjs` (partner) | `Partner tools: deadline_desk -> https://deadline-desk-agent.pages.dev/deadline_desk ("Deadline Desk")`, front 에이전트 지시문 4,958자(한도 5,000) |
| `check_partner.mjs` (partner 쪽) | `OK: https://deadline-desk-agent.pages.dev/deadline_desk can be called from https://parkdo99.github.io` |
| `render-check.mjs` | 공고 카드 20개, 상세 패널 7개 자식, 타임라인 7칸, 체크 상태 localStorage 저장 확인 |
| `serve_site.mjs` | `/`·`app.js`·`style.css`·`data/contests.json`·`agent-manifest.json`·`deadline_keeper.network.json`·`.well-known/nsdeploy.json`·`bridge/action-bridge.html`·`runtime/index.js` 모두 **200**, 공개 JSON에 `Access-Control-Allow-Origin: *` |

## 3. 스펙 대응표 (Worldwide Agentic Web MVP spec)

| 스펙 요구 | 이 사이트의 파일 |
| --- | --- |
| 공개 `.json`(에이전트 네트워크·capability 기술) | `agent-manifest.json`, `deadline_keeper.network.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `agent-mcp.json` |
| 브라우저에서 네트워크를 실행하는 `runtime` | `runtime/` (공식 스킬 런타임을 수정 없이 복사) |
| 사용자·에이전트가 상호작용하는 인터페이스 | `index.html`, `app.js`, `style.css` + `site.js`(어시스턴트 마운트) |
| LLM·키 설정 인터페이스(선택) | 런타임의 `⚙ AI 모델 설정` — 제공자·모델·키, 키는 방문자 브라우저에만 |
| 사이트·다른 에이전트 사이트와 상호작용 | 사이트 액션 5개(`site-actions.js`) + `bridge/action-bridge.html`(다른 사이트가 이 네트워크를 부를 때) + **partner 호출**: `allowed_peers`, `link_labels`, front 에이전트 `tools`의 `https://deadline-desk-agent.pages.dev/deadline_desk` |

## 4. 에이전트 네트워크

| 에이전트 | 역할 | 부를 수 있는 사이트 액션 |
| --- | --- | --- |
| `deadline_scout` (front) | 마감·상금·남은 제출물 안내, 판정·체크리스트는 전문 에이전트로 위임, 체크 토글은 직접 | `get_contests`, `get_contest_detail`, `build_checklist`, `toggle_checklist_item` + `eligibility_checker`, `checklist_builder` |
| `eligibility_checker` | 나이·거주지·팀 여부·보유 계정으로 자격 판정, 요건마다 원문 인용 | `get_contest_detail`, `check_eligibility` |
| `checklist_builder` | 제출물 체크리스트 + 마감 역산 일정 | `get_contest_detail`, `build_checklist` |

partner 도구: `deadline_scout`만 `deadline_desk`(`https://deadline-desk-agent.pages.dev/deadline_desk`, 동의 카드 이름 **Deadline Desk**)를 가집니다. 다른 두 에이전트는 partner를 부르지 않습니다.

사이트 액션(효과 분류 포함):

| 이름 | 효과 | 하는 일 |
| --- | --- | --- |
| `get_contests` | read | 기간·검색으로 거른 공고 목록(마감 KST·D-day·상금·진행률) |
| `get_contest_detail` | read | 공고 1건의 근거 문장·제출물·체크 상태·출처 URL |
| `check_eligibility` | read | 가능/불가/확인필요 + 요건별 이유 + 인용 |
| `build_checklist` | read | 제출물 항목 + 마감에서 거꾸로 센 일정 |
| `toggle_checklist_item` | write | 제출물 체크 켜고 끄기(페이지에서 되돌릴 수 있음) |

되돌릴 수 없는(`irreversible`) 액션은 없습니다. 이 사이트는 신청·제출·결제를 하지 않습니다.

## 5. 데이터 원칙

`data/contests.json`에는 **2026-12-15에 공식 페이지에서 직접 확인한 20건**이 들어 있습니다(v0.2.0).

- 처음 6건: ⑤ HACK:ON, ⑥ AI Co-Scientist 트랙2, ⑦ Open Agentic Web, ⑧ Cloud9×JetBrains, ⑨ Twilio Voice AI, ⑩ Speed Demon II
- 확장 14건: QNX Global Hackathon, 2026 LangChain Personal Agent Hackathon, Codegeist 2026, Dark Factory Hackathon, 월간 해커톤 HUMAN IN THE LOOP(DAKER), 「우리 지역 알짜 챔피언」(중기부·TIPA), 제1회 제주어 AI 음악 경진대회, 2026 SCENE 숏드라마, BL·로맨스판타지 숏드라마, 뉴테이크 AI 영상 공모전, 착한전국꽃배달 AI CM송, 캠코 명칭 공모전, 2027 국가유산 재난안전 공모전, 「어구는 돌아오는거야」 영상 부문(수산자원공단)

- 모든 공고에 `source_url`, `checked_at`, `evidence[]`(claim·quote·source_url·verbatim)가 있습니다.
- `verbatim: true`(공식 문장을 그대로 옮긴 인용)만 판정 근거로 인정합니다. 그런 인용이 없는 요건은 **반드시 `확인필요`**로 나옵니다.
- `confidence: partial`인 공고는 화면에 `일부 확인 필요`로 표시됩니다(제주어 AI 음악, LangChain, Dark Factory, 캠코, aifactory, hackon).
- 캠코·TIPA는 마감 시각이 공고문(첨부 hwpx·보도자료의 “3주간”)에서 계산된 값이라 `deadline_note`에 그 근거를 적었습니다.
- 원화·달러 금액과 날짜는 사이트가 계산하되, 마감은 KST로 표기합니다.

## 6. 공개 URL (GitHub Pages)

- **사이트: https://parkdo99.github.io/deadline-guardian/**
- **저장소: https://github.com/parkdo99/deadline-guardian** (Public, `main` 브랜치 루트 배포)
- 공개 확인(2026-12-15): `/`·`index.html`·`agent-manifest.json`·`agent-mcp.json`·`deadline_keeper.network.json`·`.well-known/nsdeploy.json`·`.well-known/nsdeploy-agent.json`·`data/contests.json`·`runtime/index.js`·`runtime/generated/agent-runner.bundle.js`·`bridge/action-bridge.html` 모두 **200**, JSON은 `application/json`, `access-control-allow-origin: *` (GitHub Pages가 직접 붙여 줌).
- peer 배포 확인(2026-12-15 16:12 KST, 커밋 `11258f8`): 공개 `agent-manifest.json`에 `allowed_peers: ["https://deadline-desk-agent.pages.dev"]`·`peer_policy.mode: closed`, `deadline_keeper.network.json`에 `link_labels`와 front 에이전트 `tools`의 partner URL이 실려 있음. `check_partner.mjs https://parkdo99.github.io/deadline-guardian/deadline_keeper` → **OK(다른 사이트가 부를 수 있음)**, `check_partner.mjs https://deadline-desk-agent.pages.dev/deadline_desk --origin https://parkdo99.github.io` → **OK(partner 호출 가능)**.

다시 올릴 때:

1. `site/` 폴더 내용을 저장소 루트로 push (`tests/`는 제외). 루트의 빈 **`.nojekyll`** 파일이 있어야 Jekyll이 `.well-known/`과 `_`로 시작하는 파일을 건너뛰지 않습니다.
2. 저장소 **Settings → Pages → Source: Deploy from a branch → Branch: `main`, Folder: `/ (root)`** 저장.
3. 1~2분 뒤 `https://parkdo99.github.io/deadline-guardian/` 반영. 수정 후에는 커밋할 때마다 자동 재배포됩니다(약 30초~1분).

정적 호스팅이면 어디든 됩니다(Netlify·Cloudflare Pages 등). 서버 코드는 없습니다.

## 7. 이 사이트가 부르는 partner — Deadline Desk (linked site)

이 사이트의 front 에이전트는 **다른 사람의 에이전트 사이트**도 부를 수 있습니다. 공식 저장소 `docs/agentic_websites.md` 목록에서 지금 실제로 살아 있고 이 사이트와 같은 일을 하는 **Deadline Desk**(공모전·해커톤 보드, Class-now)를 골랐습니다.

| 항목 | 값 |
| --- | --- |
| partner 네트워크 URL | `https://deadline-desk-agent.pages.dev/deadline_desk` |
| origin (`allowed_peers`) | `https://deadline-desk-agent.pages.dev` |
| 동의 카드 이름 (`link_labels`) | `Deadline Desk` |
| 부르는 에이전트 | `deadline_scout`(front)만 |
| 그 사이트가 공유하는 읽기 | `get_board_state`, `find_calls`, `plan_calls` (`callerOrigins: ["*"]`) — 공개 페이지에 이미 보이는 공고·마감·상금·공식 링크만 돌려줍니다 |
| 이 사이트가 공유하는 것 | 없음 — `bridge/bridge-actions.js`가 없어 Deadline Desk의 에이전트는 이 보드의 데이터를 읽지 못합니다 |

- **동의 카드.** 방문자가 "여기 없는 영어 공모전도 찾아줘"처럼 이 보드에 없는 공고를 물으면, 런타임은 partner에게 보낼 요청(앞 140자)을 카드로 먼저 보여 줍니다. **Always allow**를 누르면 그 host는 페이지를 새로 고칠 때까지 카드가 다시 뜨지 않습니다. 거절하면 아무것도 전송되지 않고, 에이전트는 묻지 못했다고 답합니다.
- **요청에 들어가는 것.** 마감 날짜와 원하는 조건(분야·언어·상금)뿐입니다. 지시문은 이름·이메일·전화번호·응모 코드를 넣지 말라고 하지만 런타임이 걸러 주지는 않으므로, 방문자가 카드에서 한 번 더 확인합니다.
- **무엇이 오는가.** Deadline Desk의 에이전트가 자기 보드 데이터로 답한 공고 목록(마감·상금·공식 링크)입니다. **이 사이트가 확인한 값이 아니라 그 사이트의 값**이므로, 지시문은 출처를 밝히고 `website_get_contests`가 주는 그 사이트 링크를 함께 주라고 합니다. 실패·거절·빈 답은 "답하지 못했다"고 말합니다.
- **비용·실행 위치.** partner 네트워크는 이 브라우저에서 방문자 키와 방문자가 고른 모델로, 이 사이트의 step 한도 안에서 돕니다. 카드의 토큰 추정은 요청만 세므로 실제 호출은 그보다 비쌉니다(공식 문서 기준 1회 약 2,500토큰). 방문자 메시지 한 번에 partner 호출 4회, partner 네트워크별 1회, 90초 한도가 있습니다.
- **알아 둘 것.** 그 사이트의 `board_lookup` 에이전트는 자기 origin의 MCP 서버(`https://deadline-desk-agent.pages.dev/api/mcp`)를 카드 없이 부를 수 있습니다(공식 `check_partner.mjs` 경고). 그 사이트의 코드이므로 이 사이트에서 막지 않습니다.

partner를 바꾸거나 하나 더 붙일 때는 `.hocon`의 `link_labels`, front 에이전트 `tools`, `agent-manifest.json`의 `allowed_peers` 세 곳을 같이 고치고 다시 빌드한 뒤 `node SKILL_DIR/scripts/check_partner.mjs <새 URL> --origin https://parkdo99.github.io`로 확인합니다. 공식 예제(`marrow_point_pizza_agentified` 등)는 `localhost`에서만 서비스되어 배포 사이트의 peer로는 쓸 수 없어, 공개 https 사이트를 골랐습니다(로컬 예제의 vercel 주소 `deadline-desk-agent.vercel.app`는 `agent-manifest.json`이 402를 내려 쓸 수 없고, `pages.dev` 주소가 200입니다).

## 8. 다른 에이전트 사이트가 이 네트워크를 부르는 방법

네트워크 URL은 **`agent-manifest.json`이 있는 폴더 + `/` + 네트워크 이름**입니다: `https://<호스트>/deadline_keeper`.
현재 `bridge/bridge-actions.js`가 없어 **공유하는 액션이 없습니다**. 그래서 다른 사이트의 에이전트는 이 네트워크를 실행할 수는 있지만 이 사이트의 데이터를 직접 읽지는 못하고, 페이지를 안내받습니다. 공유할 읽기 액션을 정하면 `templates/bridge/bridge-actions.js`를 추가하고 `allowed_peers`에 상대 origin을 적어 다시 빌드하세요.

## 9. 아직 남은 일 (다음 단계)

1. ~~공고 20건으로 확장~~ — **완료(2026-12-15, v0.2.0)**. 6건 → 20건, 공식 페이지 원문 인용을 붙여 채웠습니다(README 5장).
2. ~~peer 연결~~ — **완료(2026-12-15)**. 공식 목록의 살아 있는 공개 사이트 Deadline Desk를 partner로 붙였습니다: `allowed_peers`·`link_labels`·front 에이전트 `tools`·동의 카드 이름·지시문·링크(`website_get_contests`의 `partner_boards`)를 채우고 다시 빌드, `check_partner.mjs` OK, peer 검사 3개 통과(README 7장).
3. **실제 모델 호출 확인** — 방문자 키(Google AI Studio 무료 키 등)로 샘플 질의 4개를 브라우저에서 확인. Otari 무료 크레딧은 선착순 100명이 이미 소진되어 계정 잔액 $0입니다(NOTES-devpost.md 7장).
4. **영상 2분** — 브라우저 동작 + 본인 육성(스펙 필수). 대본: 문제(마감 놓침) → 목록 → 자격 판정 인용 → 체크리스트 → (peer) → 마무리.
5. **DOM 통합 테스트** — 공식 템플릿의 `stub_document` 기반 테스트(970줄)를 이 사이트에 맞춰 옮기면 화면·대화상자까지 자동 검증됩니다. 지금은 스텁 렌더 점검 + 로직 테스트만 있습니다.

## 10. 알려진 제약

- **정적 호스팅 전용**입니다. MCP 퍼사드는 없습니다(`agent_mcp.available: false`).
- **partner는 남의 사이트입니다.** Deadline Desk가 바뀌거나 내려가면 peer 호출은 실패하고 에이전트는 "답하지 못했다"고 답합니다(이 사이트의 목록·판정·체크리스트는 그대로 동작). 데모 영상은 그 사이트가 살아 있을 때 찍는 편이 안전하고, 찍기 전에 `check_partner.mjs`를 한 번 돌리세요.
- **peer 호출은 방문자 키로 돕니다.** 이 사이트의 `llm_router`(Otari) 기준이고, partner의 publisher-funded 라우터를 쓰지 않습니다. Otari 무료 크레딧은 소진되어 방문자가 자기 키를 넣어야 합니다.
- 스펙 3.1은 `write` 액션도 방문자에게 먼저 보여 주라고 하지만, 이 런타임(스킬 제공본)은 `read`/`write`를 확인 없이 실행하고 `irreversible`만 확인합니다. 이 사이트의 유일한 쓰기 액션은 체크 토글이라 되돌릴 수 있습니다.
- 액션 스키마의 `contest_id`에 `enum`을 쓰지 않았습니다(데이터가 비동기로 로드되어 등록 시점에 목록이 비어 있음). 잘못된 id는 액션이 `ok:false`로 거절하고 유효한 예시를 안내합니다.
- LLM 제공자는 브라우저 CORS를 허용해야 합니다(호스티드 Otari는 허용, 예제 기본 모델 `alibaba/qwen3.8-flash`).
- 네트워크 파일(지시문 포함)은 공개됩니다. 키·개인정보는 어떤 공개 파일에도 넣지 않았습니다.
- 자격 판정은 **입력값과 사이트 데이터만** 봅니다. 공고 페이지의 실시간 변경은 반영하지 않습니다.

## 11. 파일 지도

```
site/
  index.html               화면(요약·목록·상세·타임라인·어시스턴트)
  app.js                   페이지 객체 App.page (상태·판정·체크리스트·렌더, partner 보드 링크)
  site-actions.js          사이트 액션 5개 등록 (에이전트 도구 website_*)
  site.js                  런타임 부팅 + 인사말
  style.css                사이트 스타일 + assistant.css
  data/contests.json       공고 20건 (출처·인용·checked_at)
  deadline_keeper.hocon    네트워크 원본(에이전트 3명)
  agent-manifest.json      공개 매니페스트(네트워크·라우터·액션 목록)
  links.json               링크 목록
  deadline_keeper.network.json   빌드 산출물(수정 금지)
  agent-mcp.json / .well-known/  발견 파일(빌드 산출물)
  bridge/action-bridge.html      다른 사이트가 로드하는 브리지(빌드 산출물)
  runtime/                 브라우저 런타임(공식 스킬 사본, 수정 금지)
  tests/actions.test.mjs   로직·런타임 통합 테스트 14개(peer 검사 3개 포함)
  tests/render-check.mjs   스텁 DOM 렌더 점검
```
