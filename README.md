# Deadline Keeper · 마감 지킴이

**공모전·해커톤의 마감·자격·제출물을 한 화면에서 보고, 브라우저에서 도는 에이전트 3명에게 물어보는 "open agentic website"입니다.** 서버·계정·API 키 없이 정적 호스팅에 올라가고, AI 호출은 방문자가 자기 키로 합니다(BYOK). 모든 자격 판정에는 공고 원문 **인용**이 붙고, 인용이 없으면 판정하지 않고 `확인필요`로 답합니다.

> **English.** Deadline Keeper is a static, open agentic website for people who juggle many contests and hackathons. It ships a machine-readable agent network (`agent-manifest.json`, `deadline_keeper.network.json`, `.well-known/`), a browser runtime that executes that network with the visitor's own model key, and a human interface (deadline board, eligibility verdicts, checklist with a backwards schedule). Every eligibility verdict carries a verbatim quote from the contest's official page; missing evidence returns `확인필요` (needs checking) instead of a guess. One peer site (**Deadline Desk**) is reachable behind a visitor consent card, and its answers are labelled as that site's data, not ours.

- **라이브 사이트: https://parkdo99.github.io/deadline-guardian/**
- **저장소: https://github.com/parkdo99/deadline-guardian** — 이 저장소가 곧 **GitHub Pages 정적 배포본**입니다(`main` 브랜치 루트 배포). 여기서 파일을 고치면 그대로 라이브 사이트가 됩니다.
- 만든 목적: Open Agentic Web Challenge (Cognizant · Devpost) 출품 — 마감 2027-01-12 01:00 KST
- 이 사이트가 하는 일: ①마감·상금·D-day 목록 ②자격 판정(가능/불가/확인필요 + 원문 인용) ③제출물 체크리스트 + 마감 역산 일정 ④이 보드에 없는 공고는 방문자가 동의 카드에서 허락한 뒤 partner 보드 **Deadline Desk**의 에이전트에게 묻기
- 이 사이트가 하지 않는 일: 대회 신청·제출 대행, 결제, 알림 발송, 공고 페이지 실시간 확인
- **데모 영상 (1분 47초, English voice-over + English 자막)**: <https://youtu.be/c7zBcFTBH6Y>
- **Stage 1 규격 검증 (2026-12-18, 공식 `cognizant-ai-labs/agentic-web` `conformance/check_site.mjs` v1.0.0)**: **PASS** — 파일 S1~R1 + 페이지 P1~P6, WARN·FAIL·REVIEW 0건(P2 실제 모델 요청 1건은 키 미설정으로 INFO 스킵). 전문은 [`conformance-report.txt`](./conformance-report.txt) · [`conformance-report.json`](./conformance-report.json)

## 1. 실행하기 — 아무 정적 서버로 바로

이 저장소는 **빌드가 끝난 정적 배포본 + 테스트**입니다. Node가 없어도, 패키지 설치 없이도 정적 파일 서버 하나면 그대로 돕니다.

```shell
git clone https://github.com/parkdo99/deadline-guardian.git
cd deadline-guardian
python3 -m http.server 8080      # 또는: npx serve . / caddy file-server / nginx
# → http://localhost:8080/
```

- 공고 20건 목록·상세·체크리스트·타임라인은 **키 없이** 바로 동작합니다(체크 상태는 브라우저 `localStorage`에 저장).
- AI 어시스턴트는 페이지 아래 **`⚙ AI model settings`**에 방문자 키를 넣으면 켜집니다(2장).
- `file://`로 열면 ES 모듈이 막히므로 반드시 http로 엽니다.
- 위 `python3 -m http.server`는 CORS 헤더를 붙이지 않습니다. **로컬 사본을 다른 사이트의 에이전트가 부르게 하려면** 공식 `agentify-website` 스킬의 `serve_site.mjs`를 쓰세요. GitHub Pages(현 배포)는 공개 파일에 `Access-Control-Allow-Origin: *`를 직접 붙여 주므로 배포본은 그대로 교차 출처 호출이 됩니다.

## 2. AI 어시스턴트 (BYOK)

1. 무료 키를 만듭니다 — **Google AI Studio**: <https://aistudio.google.com/apikey> (무료 티어, 키는 `AIza…` 또는 `AQ.…`)
2. 라이브 사이트에서 어시스턴트 영역의 **`⚙ AI model settings`**를 엽니다.
3. `Google AI Studio` 버튼을 누르면 라우터(`https://generativelanguage.googleapis.com/v1beta/openai`)와 모델(`models/gemini-3.8-flash`)이 자동으로 채워집니다. 키를 붙여 넣고 **Save and start**.
4. 키는 방문자 브라우저에만 저장되고 이 저장소·서버로 가지 않습니다. 다른 제공자(Groq·OpenRouter·OpenAI·Anthropic·Otari)도 같은 패널에서 고를 수 있습니다.

샘플 질문:

- `이번 주 마감 뭐 있어?`
- `open-agentic-web 지원 가능해? 만 27세, 한국 거주, 혼자, Devpost 계정 있음`
- `hackon-winter-ai 체크리스트 만들어줘`
- `여기 없는 영어 공모전도 찾아줘. 12월 31일까지, 상금 1,000달러 이상` ← partner 호출(동의 카드)

## 3. 테스트

```shell
node --test "tests/*.test.mjs"     # Node 22 이상. 폴더 경로만 주면 Node 22는 실행하지 않습니다.
```

**실행 결과 (2026-12-15, Node 22.20.0): 14/14 통과.** 실제 런타임(`runtime/`)과 실제 페이지 코드(`app.js`·`site-actions.js`)를 쓰고 **모델만 스크립트로 대신**하므로 LLM 호출·키가 필요 없습니다. 포함 범위: 공고 데이터 무결성(출처·인용·제출물), 자격 3분류와 `확인필요` 원칙, 체크리스트 역산, 체크 토글, 매니페스트 검증, **peer 검사 3개**(허용 목록·동의 전 미호출·partner 링크 전달).

모델을 한 번 부를 때 쓰는 시스템 프롬프트 + 도구 정의는 **11,488자**(스펙 한도 16,000자)입니다.

## 4. 저장소 구조

```
index.html                    화면(요약·목록·상세·타임라인·어시스턴트)
app.js                        페이지 객체 App.page (상태·판정·체크리스트·렌더)
site-actions.js               사이트 액션 5개 등록 (에이전트 도구 website_*)
site.js                       런타임 부팅 + 인사말
style.css                     사이트 스타일 + 어시스턴트 CSS
data/contests.json            공고 20건 (출처 URL·원문 인용·checked_at)
agent-manifest.json           공개 매니페스트(네트워크·라우터·액션·peer 정책)
deadline_keeper.network.json  네트워크 정의(에이전트 3명·지시문) — 빌드 산출물
deadline_keeper.hocon         위 네트워크의 원본(HOCON)
agent-mcp.json                MCP 발견 파일(정적 호스팅이라 available:false)
.well-known/                  nsdeploy 발견 파일
bridge/action-bridge.html     다른 사이트가 이 네트워크를 부를 때 로드하는 브리지
runtime/                      브라우저 런타임(공식 nsdeploy 사본, Apache-2.0, 수정 금지)
tests/actions.test.mjs        로직·런타임 통합 테스트 14개(peer 검사 3개 포함)
.nojekyll                     Pages가 .well-known/ 등을 건너뛰지 않게 하는 빈 파일
LICENSE                       MIT License
```

`deadline_keeper.network.json`·`agent-mcp.json`·`.well-known/`·`bridge/`는 `deadline_keeper.hocon`에서 **공식 빌드 스크립트**로 생성된 산출물입니다. 다시 만들 때는 [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)의 `skills/agentify-website/scripts/build_network.mjs`를 씁니다(이 저장소에는 빌드 스크립트를 넣지 않았습니다 — 배포본만 있으면 사이트는 완전히 동작합니다).

## 5. 스펙 대응표 (Worldwide Agentic Web MVP spec)

| 스펙 요구 | 이 사이트의 파일 |
| --- | --- |
| 공개 `.json`(에이전트 네트워크·capability 기술) | `agent-manifest.json`, `deadline_keeper.network.json`, `.well-known/nsdeploy.json`, `.well-known/nsdeploy-agent.json`, `agent-mcp.json` |
| 브라우저에서 네트워크를 실행하는 `runtime` | `runtime/` (공식 스킬 런타임을 수정 없이 복사) |
| 사용자·에이전트가 상호작용하는 인터페이스 | `index.html`, `app.js`, `style.css` + `site.js`(어시스턴트 마운트) |
| LLM·키 설정 인터페이스(선택) | 런타임의 `⚙ AI model settings` — 제공자·모델·키, 키는 방문자 브라우저에만 |
| 사이트·다른 에이전트 사이트와 상호작용 | 사이트 액션 5개(`site-actions.js`) + `bridge/action-bridge.html` + **partner 호출**: `allowed_peers`, `link_labels`, front 에이전트 `tools`의 `https://deadline-desk-agent.pages.dev/deadline_desk` |

네트워크 URL 규칙: `https://<호스트>/<네트워크 이름>` → 이 사이트는 **`https://parkdo99.github.io/deadline-guardian/deadline_keeper`**.

## 6. 에이전트 네트워크 · 사이트 액션

| 에이전트 | 역할 | 부를 수 있는 사이트 액션 |
| --- | --- | --- |
| `deadline_scout` (front) | 마감·상금·남은 제출물 안내, 판정·체크리스트는 전문 에이전트로 위임, 체크 토글은 직접 | `get_contests`, `get_contest_detail`, `build_checklist`, `toggle_checklist_item` + `eligibility_checker`, `checklist_builder` |
| `eligibility_checker` | 나이·거주지·팀 여부·보유 계정으로 자격 판정, 요건마다 원문 인용 | `get_contest_detail`, `check_eligibility` |
| `checklist_builder` | 제출물 체크리스트 + 마감 역산 일정 | `get_contest_detail`, `build_checklist` |

| 사이트 액션 | 효과 | 하는 일 |
| --- | --- | --- |
| `get_contests` | read | 기간·검색으로 거른 공고 목록(마감 KST·D-day·상금·진행률) |
| `get_contest_detail` | read | 공고 1건의 근거 문장·제출물·체크 상태·출처 URL |
| `check_eligibility` | read | 가능/불가/확인필요 + 요건별 이유 + 인용 |
| `build_checklist` | read | 제출물 항목 + 마감에서 거꾸로 센 일정 |
| `toggle_checklist_item` | write | 제출물 체크 켜고 끄기(페이지에서 되돌릴 수 있음) |

되돌릴 수 없는(`irreversible`) 액션은 없습니다. 이 사이트는 신청·제출·결제를 하지 않습니다.

## 7. 데이터 원칙

`data/contests.json`에는 **2026-12-15에 공식 페이지에서 직접 확인한 20건**이 들어 있습니다(v0.3.0).

- 처음 6건: ⑤ HACK:ON, ⑥ AI Co-Scientist 트랙2, ⑦ Open Agentic Web, ⑧ Cloud9×JetBrains, ⑨ Twilio Voice AI, ⑩ Speed Demon II
- 확장 14건: QNX Global Hackathon, 2026 LangChain Personal Agent Hackathon, Codegeist 2026, Dark Factory Hackathon, 월간 해커톤 HUMAN IN THE LOOP(DAKER), 「우리 지역 알짜 챔피언」(중기부·TIPA), 제1회 제주어 AI 음악 경진대회, 2026 SCENE 숏드라마, BL·로맨스판타지 숏드라마, 뉴테이크 AI 영상 공모전, 착한전국꽃배달 AI CM송, 캠코 명칭 공모전, 2027 국가유산 재난안전 공모전, 「어구는 돌아오는거야」 영상 부문(수산자원공단)
- 모든 공고에 `source_url`, `checked_at`, `evidence[]`(claim·quote·source_url·verbatim)가 있습니다.
- `verbatim: true`(공식 문장을 그대로 옮긴 인용)만 판정 근거로 인정합니다. 그런 인용이 없는 요건은 **반드시 `확인필요`**로 나옵니다.
- `confidence: partial`인 공고는 화면에 `일부 확인 필요`로 표시됩니다(제주어 AI 음악, LangChain, Dark Factory, 캠코, aifactory, hackon).
- 캠코·TIPA는 마감 시각이 공고문(첨부 hwpx·보도자료의 "3주간")에서 계산된 값이라 `deadline_note`에 그 근거를 적었습니다.
- 원화·달러 금액과 날짜는 사이트가 계산하되, 마감은 KST로 표기합니다.
- 공고의 저작권은 각 주최에 있고, 이 저장소는 판정 근거로 **짧은 인용과 공식 링크**만 담습니다.

## 8. 이 사이트가 부르는 partner — Deadline Desk

front 에이전트는 **다른 사람의 에이전트 사이트**도 부를 수 있습니다. 공식 저장소 `docs/agentic_websites.md` 목록에서 지금 실제로 살아 있고 같은 일을 하는 **Deadline Desk**(공모전·해커톤 보드, Class-now)를 골랐습니다.

| 항목 | 값 |
| --- | --- |
| partner 네트워크 URL | `https://deadline-desk-agent.pages.dev/deadline_desk` |
| origin (`allowed_peers`) | `https://deadline-desk-agent.pages.dev` |
| 동의 카드 이름 (`link_labels`) | `Deadline Desk` |
| 부르는 에이전트 | `deadline_scout`(front)만 |
| 그 사이트가 공유하는 읽기 | `get_board_state`, `find_calls`, `plan_calls` (`callerOrigins: ["*"]`) — 공개 페이지에 이미 보이는 공고·마감·상금·공식 링크만 돌려줍니다 |
| 이 사이트가 공유하는 것 | 없음 — `bridge/bridge-actions.js`가 없어 Deadline Desk의 에이전트는 이 보드의 데이터를 읽지 못합니다 |

- **동의 카드.** 방문자가 "여기 없는 영어 공모전도 찾아줘"처럼 이 보드에 없는 공고를 물으면, 런타임은 partner에게 보낼 요청(앞 140자)을 `🔗 Contact Deadline Desk on your behalf?` 카드로 먼저 보여 줍니다. **Allow / Always allow / Decline** 중에 고르고, Decline이면 아무것도 전송되지 않습니다.
- **요청에 들어가는 것.** 마감 날짜와 원하는 조건(분야·언어·상금)뿐입니다. 지시문은 이름·이메일·전화번호·응모 코드를 넣지 말라고 하지만 런타임이 걸러 주지는 않으므로, 방문자가 카드에서 한 번 더 확인합니다.
- **무엇이 오는가.** Deadline Desk의 에이전트가 자기 보드 데이터로 답한 공고 목록(마감·상금·공식 링크)입니다. **이 사이트가 확인한 값이 아니라 그 사이트의 값**이므로, 지시문은 출처를 밝히고 그 사이트 링크를 함께 주라고 합니다. 실패·거절·빈 답은 "답하지 못했다"고 말합니다.
- **배포 검증(2026-12-15 16:12 KST, 커밋 `11258f8`).** 공개 `agent-manifest.json`에 `allowed_peers: ["https://deadline-desk-agent.pages.dev"]`·`peer_policy.mode: closed`, `deadline_keeper.network.json`에 `link_labels`와 front 에이전트 `tools`의 partner URL이 실려 있음. `check_partner.mjs https://parkdo99.github.io/deadline-guardian/deadline_keeper` → **OK(다른 사이트가 부를 수 있음)**, `check_partner.mjs https://deadline-desk-agent.pages.dev/deadline_desk --origin https://parkdo99.github.io` → **OK(partner 호출 가능, 양방향)**. 라이브 화면에서 어시스턴트 패널에 `Deadline Desk`가 동의 카드 이름으로 표시되는 것까지 확인했습니다.
- **비용·실행 위치.** partner 네트워크는 이 브라우저에서 방문자 키와 방문자가 고른 모델로, 이 사이트의 step 한도 안에서 돕니다. 카드의 토큰 추정은 요청만 세므로 실제 호출은 그보다 비쌉니다(공식 문서 기준 1회 약 2,500토큰). 방문자 메시지 한 번에 partner 호출 4회, partner 네트워크별 1회, 90초 한도가 있습니다.

partner를 바꾸거나 하나 더 붙일 때는 `deadline_keeper.hocon`의 `link_labels`, front 에이전트 `tools`, `agent-manifest.json`의 `allowed_peers` 세 곳을 같이 고치고 공식 빌드 스크립트로 다시 만든 뒤 `check_partner.mjs <새 URL> --origin https://parkdo99.github.io`로 확인합니다.

## 9. 배포 (GitHub Pages)

- 저장소 **Settings → Pages → Source: Deploy from a branch → Branch: `main`, Folder: `/ (root)`**. 커밋할 때마다 자동 재배포됩니다(약 30초~1분).
- 루트의 빈 **`.nojekyll`** 파일이 있어야 Jekyll이 `.well-known/` 같은 폴더를 건너뛰지 않습니다.
- 반영 확인: `/`·`index.html`·`agent-manifest.json`·`agent-mcp.json`·`deadline_keeper.network.json`·`.well-known/nsdeploy.json`·`.well-known/nsdeploy-agent.json`·`data/contests.json`·`runtime/index.js`·`bridge/action-bridge.html` 모두 **200**, JSON은 `application/json` + `access-control-allow-origin: *` (2026-12-15 확인).
- 정적 호스팅이면 어디든 됩니다(Netlify·Cloudflare Pages 등). 서버 코드는 없습니다.

## 10. 알려진 제약

- **정적 호스팅 전용**입니다. MCP 퍼사드는 없습니다(`agent_mcp.available: false`).
- **partner는 남의 사이트입니다.** Deadline Desk가 바뀌거나 내려가면 peer 호출은 실패하고 에이전트는 "답하지 못했다"고 답합니다(이 사이트의 목록·판정·체크리스트는 그대로 동작).
- **peer 호출은 방문자 키로 돕니다.** 이 사이트의 `llm_router`(Otari) 기준이고, partner의 publisher-funded 라우터를 쓰지 않습니다. Otari 무료 크레딧은 선착순 100명이 소진되어 계정 잔액이 $0이므로, 방문자가 자기 키를 넣어야 합니다.
- 스펙 3.1은 `write` 액션도 방문자에게 먼저 보여 주라고 하지만, 이 런타임(스킬 제공본)은 `read`/`write`를 확인 없이 실행하고 `irreversible`만 확인합니다. 이 사이트의 유일한 쓰기 액션은 체크 토글이라 되돌릴 수 있습니다.
- 액션 스키마의 `contest_id`에 `enum`을 쓰지 않았습니다(데이터가 비동기로 로드되어 등록 시점에 목록이 비어 있음). 잘못된 id는 액션이 `ok:false`로 거절하고 유효한 예시를 안내합니다.
- LLM 제공자는 브라우저 CORS를 허용해야 합니다(Google AI Studio·Groq·OpenRouter·호스티드 Otari 허용).
- 네트워크 파일(지시문 포함)은 공개됩니다. 키·개인정보는 어떤 공개 파일에도 넣지 않았습니다.
- 자격 판정은 **입력값과 사이트 데이터만** 봅니다. 공고 페이지의 실시간 변경은 반영하지 않습니다.

## 11. 라이선스 · 크레디트

- 이 저장소의 사이트 코드(`index.html`·`app.js`·`site-actions.js`·`site.js`·`style.css`·`data/contests.json` 등)는 **MIT License** — `LICENSE` (2026 Dohyun Park / [@parkdo99](https://github.com/parkdo99)).
- `runtime/`는 [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) `skills/agentify-website/runtime`의 사본으로 **Apache License 2.0**이며 원본 라이선스는 `runtime/LICENSE.txt`에 있습니다. 공식 스킬·프로토콜(`nsdeploy`)을 만든 Cognizant AI Lab에 감사합니다.
- 공고 데이터의 저작권은 각 주최에 있습니다. 인용 문장은 출처 URL과 함께 판정 근거로만 씁니다.
