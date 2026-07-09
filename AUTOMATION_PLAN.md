# Self Language Tutor — 자동 언어환경 전환 기획서 v1

작성일: 2026-07-09 · 용도: Opus/Sonnet 구현용 스펙 (이 문서 자체가 작업 지시서)
범위: 앱 내 자동화 + 음성/오디오 + 외부 콘텐츠 연동 (OS 상주/트레이는 명시적 제외)

---

## 0. Plan-Gate

**Goal**: "버튼 눌러 문서 생성하는 앱" → "앱을 켜면 오늘의 학습 세션이 이미 준비되어 있고, 따라가기만 하면 기록·복습·난이도 조절이 전부 자동으로 굴러가는 환경"으로 전환.

**Known Unknowns** (구현 시 Live-State로 확인 필요):
- Gemini TTS 모델의 현재 가용 모델명/가격 (문서가 아닌 실제 API 응답으로 확인)
- OpenAI STT 최신 모델명(`gpt-4o-mini-transcribe` 계열) 및 분당 가격
- YouTube Data API 키를 사용자가 발급받을 의사가 있는지 (없으면 팟캐스트/RSS만으로 운영)
- Electron 43에서 `speechSynthesis` 한국어/대상언어 보이스 품질 (Windows SAPI 의존)

**Success Criteria**:
1. 앱 실행 후 클릭 1번("오늘 세션 시작")으로 그날의 전체 학습이 순서대로 진행된다.
2. DailyLog의 수동 입력 필드가 0개가 된다 (세션 종료 시 자신감 1탭 제외). 시간·단어수·퀴즈점수·발음점수 전부 자동 기록.
3. 세션 생성은 하루 1회 LLM 콜(번들)로 끝난다. 실패 시 로컬 데이터(SRS 큐)만으로도 세션이 열린다.
4. 2주 사용 시 약점(틀린 단어/문법/발음)이 다음 세션 내용에 반영된 것을 확인할 수 있다.

**Step Order**: Phase 0(기반) → 1(세션 엔진) → 2(오디오) → 3(외부 콘텐츠) → 4(적응 루프). 각 Phase는 독립 배포 가능. §5 참조.

---

## 1. 현재 상태 리뷰 (2026-07-09, 코드 직접 확인 기준)

스택: Electron 43 + React 19 + Vite + Bun, ~2,400 LOC. 커밋 2개.

### 잘 된 것 — 유지
- **LLM 추상화**: 3사 프로바이더 공통 인터페이스(`llm.ts`), main process 프록시(`llm:complete` IPC) + 브라우저 폴백. 확장에 좋은 구조.
- **보안**: `safeStorage`로 API 키 암호화 저장. 백업 export 시 providers 제외.
- **SRS**: Leitner 6-box(`srs.ts`), 유일하게 테스트 있는 모듈. 알고리즘 자체는 충분.
- **프롬프트 품질**: 역할 부여 + 프로필 주입 + JSON 강제. 방향 옳음.

### 핵심 한계 — 이 기획의 존재 이유
현재 구조는 **6개의 독립된 "생성 버튼"의 집합**이다. 커리큘럼·일일계획·문법·몰입·리포트가 서로를 모르고, 전부 사용자가 눌러야 생기며, 재생성하면 덮어써진다. 구체적으로:

1. **커리큘럼이 마크다운 블롭** — 기계가 읽을 수 없어 "3주차 화요일엔 뭘 해야 하는가"를 코드가 알 수 없다. 자동화가 불가능한 근본 원인.
2. **일일 계획이 날짜 개념 없음** — `dailyPlanDoc` 단일 슬롯. 어제 계획과 오늘 계획이 구분되지 않고, 커리큘럼 진도와도 무관한 일반론이 생성됨.
3. **기록이 전부 수동 자가보고** — 말하기 분, 발음 점수까지 숫자 입력. 실제로는 아무도 안 적게 되고, 그러면 리포트/적응이 전부 무의미해짐. **자동화의 최우선 대상.**
4. **피드백 루프 부재** — 틀린 단어(lapses), 퀴즈 오답이 다음 생성물에 전혀 반영 안 됨. `progressReport`만 로그를 읽지만 읽기 전용 분석에 그침.
5. **오디오 전무** — 언어 앱인데 소리가 없다. 쉐도잉·듣기를 텍스트로 지시만 함.
6. **몰입 문서가 조언문** — "이런 장르를 들어라" 수준. 실제 콘텐츠 연결 없음.

### 발견된 버그/이슈 (Scope-Fence: 자동화에 필수인 ①만 이번 계획에 포함, 나머지는 플래그)
| # | 위치 | 내용 | 처리 |
|---|------|------|------|
| ① | `useAppData.ts todayKey()`, `Dashboard` streak, `DailyTraining` | `toISOString().slice(0,10)` = **UTC 날짜**. KST 오전 9시 전에는 어제로 기록됨. 날짜 키 기반 자동화의 전제라 Phase 0에서 수정 | **포함** |
| ② | `srs.ts dueWords()` | rank순 정렬 — 오래 연체된 단어가 뒤로 밀림. `nextReview` 오름차순이 옳음 | 플래그 |
| ③ | `useAppData.ts` | JSON 파싱이 `indexOf("[")` 슬라이스 + 파싱 실패 시 즉시 throw. 재시도 없음 | Phase 0에서 공통 헬퍼로 흡수 |
| ④ | `vocabGenerationPrompt` | 기존 단어 목록을 안 넘겨서 배치 간 중복 단어 생성 가능 | Phase 1에서 흡수 |
| ⑤ | `sendSpeakingMessage` | 대화 전체 히스토리 무제한 전송 → 토큰 비용 선형 증가 | 플래그 (최근 N턴 윈도잉 권장) |
| ⑥ | `package.json` | `vite`, `@vitejs/plugin-react`가 dependencies에 있음 (devDependencies여야) | 플래그 |
| ⑦ | `callOpenAI` | `max_tokens` 파라미터 — 최신 OpenAI 모델(o계열, gpt-5계열)은 `max_completion_tokens` 요구. 모델 교체 시 깨짐 | 플래그 |

---

## 2. 목표 컨셉: 오케스트레이션

```
[앱 실행]
   │
   ▼
Automation Runner (launch-hook, 날짜 체크)
   ├─ 오늘 세션 없음? ──▶ Daily Session Engine이 세션 번들 생성 (LLM 1콜)
   ├─ 새 주 시작?     ──▶ 주간 리포트 자동 생성 + 약점 요약 갱신
   ├─ 새 단어 큐 부족? ──▶ 단어 배치 자동 보충
   └─ 콘텐츠 큐 오래됨?──▶ 몰입 콘텐츠 큐 갱신 (팟캐스트/RSS 검색)
   │
   ▼
[대시보드 = "오늘 세션 시작" 버튼 하나]
   │
   ▼
Session Player (단계 자동 진행, 전 과정 자동 로깅)
  1. 워밍업 쉐도잉 (TTS 재생 → 따라 말하기 → 녹음 → STT 발음 피드백)
  2. SRS 복습 (기한 도래 단어, 결과 자동 기록)
  3. 새 단어 학습 (일일 쿼터만큼)
  4. 문법 마이크로 퀴즈 (오늘 패턴 1개, 오답 자동 추적)
  5. 듣기 (콘텐츠 큐에서 1개 or TTS 받아쓰기)
  6. 말하기 미션 (회화 코치 챗, 오늘 배운 단어 사용 유도)
   │
   ▼
[세션 종료] 자신감 1탭 → DailyLog 자동 저장 → streak 갱신
```

설계 원칙: **LLM은 콘텐츠 생산자, 코드는 스케줄러.** 무엇을 언제 할지는 로컬 데이터(SRS 큐, 커리큘럼 진도, 약점 목록)가 결정하고, LLM은 그 슬롯을 채울 콘텐츠만 만든다. → 비용 예측 가능, 오프라인/키 없음 시에도 부분 동작.

---

## 3. 아키텍처 설계

### 3.1 구조화 커리큘럼 (자동화의 전제)
`curriculumPrompt`를 이원화: 지금처럼 읽기용 마크다운 + **기계용 JSON**을 함께 생성.

```ts
interface StructuredCurriculum {
  weeks: {
    week: number          // 1..12
    theme: string         // "생존 표현", "과거 시제" ...
    grammarFocus: string[]
    vocabDomains: string[]
    speakingGoal: string
  }[]
}
```
진도 계산은 코드가: `주차 = floor((today - profile.createdAt) / 7일) + 1`. 세션 생성 시 해당 주차의 theme/grammarFocus를 프롬프트에 주입 → 일일 계획이 커리큘럼과 실제로 연결됨.

### 3.2 Daily Session Engine
새 모듈 `src/lib/session.ts` + `src/state/useSession.ts`.

- **입력**: 프로필, 커리큘럼 주차, SRS due/new 큐(로컬), 약점 요약(§3.6), 최근 7일 로그
- **LLM 1콜**로 세션 번들 JSON 생성:
```ts
interface DailySession {
  date: string            // 로컬 날짜 키
  curriculumWeek: number
  steps: SessionStep[]    // 아래 유니언
  status: "ready" | "in-progress" | "done"
  startedAt?: string
  stepLogs: { stepId: string; seconds: number; score?: number }[]
}
type SessionStep =
  | { kind: "shadowing"; sentences: { text: string; translation: string }[] }
  | { kind: "srs-review" }                    // 콘텐츠는 로컬 SRS 큐 — LLM 불필요
  | { kind: "new-vocab"; count: number }      // 로컬 큐
  | { kind: "grammar-quiz"; pattern: GrammarPattern }
  | { kind: "listening"; source: "tts-dictation" | "content"; text?: string; contentId?: string }
  | { kind: "speaking-mission"; mission: string; targetWords: string[] }
```
- **생성 시점**: 앱 실행 시 Automation Runner가 오늘 세션 없으면 백그라운드 생성. 실패(키 없음/네트워크) 시 LLM 스텝 제외하고 srs-review + new-vocab만으로 degraded 세션 구성.
- **저장**: `sessions: Record<dateKey, DailySession>` — 덮어쓰기 대신 날짜별 이력 누적.

### 3.3 자동 로깅
Session Player가 스텝 진입/이탈 타임스탬프로 시간 측정, 퀴즈·SRS 결과를 수집. 세션 종료 시 DailyLog를 **계산해서** 저장:
- speakingMinutes ← shadowing + speaking-mission 스텝 시간
- listeningMinutes ← listening 스텝 시간
- vocabReviewed/vocabNew ← SRS 처리 카운트
- pronunciationScore ← STT 피드백 평균 (Phase 2 전까지는 자가 1탭)
- confidenceRating ← 종료 화면 1탭 (유일한 수동 입력)

`DailyTraining.tsx`의 수동 입력 폼은 Session Player로 대체. 기존 `logToday`는 세션 엔진 내부용으로 전환.

### 3.4 오디오 레이어
**TTS (v1, 무료)**: `speechSynthesis` (Electron/Chromium 내장, Windows SAPI 보이스). `src/lib/audio.ts`에 `speak(text, lang, rate)` 래퍼. 쉐도잉 플레이어: 문장별 재생/반복/속도 0.7~1.2x.
**TTS (v2, 옵션)**: 보이스 품질 불만 시 OpenAI `/v1/audio/speech` 등 프로바이더 TTS → mp3를 `userData/audio/`에 캐시(같은 문장 재생성 방지). IPC `tts:synthesize` 추가.
**STT 발음 피드백**: Electron은 Web Speech `SpeechRecognition` **미지원** (§6-①). 대신:
1. `MediaRecorder`로 녹음 (webm/opus)
2. IPC `stt:transcribe` → OpenAI 음성 전사 API 또는 Gemini 멀티모달(오디오+기대 문장 전송)
3. LLM이 기대 문장 vs 발화 비교 → 점수(1-5) + 교정 팁 반환 → pronunciationScore 자동화
STT는 프로바이더 키 존재 시에만 활성화, 없으면 자가 평가 폴백.

### 3.5 외부 콘텐츠 파이프라인
IPC `net:fetchJson` / `net:fetchText` 추가 (main process 경유 — 렌더러 CORS 회피, §6-③).

| 소스 | API | 키 | 용도 |
|------|-----|----|------|
| 팟캐스트 | iTunes Search API | **불필요** | 기본 소스. 대상 언어 팟캐스트 검색 |
| 뉴스/블로그 | RSS 피드 | 불필요 | 기사 텍스트 → 리딩 자료 |
| 유튜브 | YouTube Data API v3 | 필요(사용자 발급) | 옵션. 설정에 키 입력란 |

**파이프라인** (주 2회 자동 갱신):
1. LLM: 프로필(관심사/레벨) → 검색 쿼리 3~5개 생성
2. 코드: API 검색 → 후보 목록
3. LLM: 후보를 레벨 적합성으로 필터/랭킹 → `ContentItem[]` 큐 저장 (제목, URL, 소스, 미션 예: "5분 듣고 표현 3개 채집")
4. RSS 기사는 본문 추출 → LLM이 **학습자 레벨로 리라이트 + 글로서리 + 이해 퀴즈** 생성 → listening/reading 스텝 재료. 글로서리 단어는 1탭으로 SRS 편입.

Immersion 화면은 "조언 문서" → "오늘의 콘텐츠 큐 + 미션 체크" UI로 전환.

### 3.6 적응 루프
`src/lib/weakness.ts` — 로컬 계산으로 약점 요약 생성:
- 어휘: `lapses >= 2` 또는 box 후퇴 단어 상위 N개
- 문법: grammar-quiz 오답 패턴 누적 (`grammarStats: Record<patternTitle, {right, wrong}>`)
- 발음: STT 점수 하위 문장 유형

이 요약을 **세션 생성 프롬프트에 매일 주입** → 쉐도잉 문장에 약점 단어 재등장, 오답 문법 재출제. 추가 자동화:
- **주간 리포트**: 새 주 첫 실행 시 자동 생성(기존 progressReportPrompt 재활용), 이력 배열로 보관
- **단어 자동 보충**: new 큐 < 일일 쿼터×3이면 배치 생성. 프롬프트에 기존 단어 목록 전달로 중복 방지(이슈 ④ 해소)
- **레벨 재평가 제안**: 4주 연속 SRS 정답률 > 90% && 퀴즈 평균 > 80% → "레벨 올릴까요?" 1탭 제안 (자동 변경은 안 함)

### 3.7 공통 인프라
- **스토어 버전닝**: `store.json`에 `schemaVersion` 추가 + `migrations[]`. 기존 사용자 데이터 보존하며 새 필드 추가.
- **JSON 헬퍼** `src/lib/json.ts`: 코드펜스 제거 → 파싱 → 실패 시 "이전 응답이 유효한 JSON이 아님, JSON만 재출력" repair 재시도 1회 → 그래도 실패 시 명시적 에러 (이슈 ③ 해소).
- **Automation Runner** `src/lib/automation.ts`: launch-hook 잡 목록 `{id, shouldRun(data): boolean, run(): Promise}`. 실행 결과/시각을 `automationLog`에 기록, 동일 잡 하루 1회 가드. OS 상주가 없으므로 **모든 자동화는 앱 실행 시점 트리거** — 이 제약을 전제로 설계함.

---

## 4. 데이터 모델 변경 (types.ts)

추가: `StructuredCurriculum`, `DailySession`, `SessionStep`, `ContentItem`, `WeaknessSummary`, `grammarStats`, `sessions: Record<string, DailySession>`, `contentQueue: ContentItem[]`, `reportHistory: GeneratedDoc[]`, `automationLog`, `schemaVersion`, `youtubeApiKey?`, `sttEnabled`, `ttsProvider: "system" | "openai" | ...`
변경: `curriculum`에 `structured?: StructuredCurriculum` 필드 추가. `dailyPlanDoc`/`progressReport` 단일 슬롯 → 이력 구조로 마이그레이션.
유지: `VocabWord`, SRS 로직, providers 구조.

---

## 5. 구현 워크플로우 (Opus/Sonnet 작업 지시)

각 Phase는 독립적으로 완결·배포 가능. Phase 내 순서 준수. **모든 Phase 공통**: `bun run typecheck && bun run lint && bun run test` 통과, 새 순수 로직(session/weakness/json/automation)은 vitest 테스트 필수.

**진행 상태 (2026-07-09)**: Phase 0 ✅ · Phase 1 ✅ (v0.3.0) · Phase 2 ✅ (v0.4.0) · Phase 3–4 대기

### Phase 0 — 기반 정비 (반나절) ✅
| 작업 | 파일 | 완료 기준 |
|------|------|-----------|
| 로컬 날짜 유틸 `localDateKey()` 도입, UTC 사용처 전면 교체 (이슈 ①) | `lib/date.ts`(신규), `useAppData.ts`, `Dashboard.tsx`, `DailyTraining.tsx` | KST 오전 9시 전 시나리오 테스트 통과 |
| JSON 헬퍼 + repair 재시도 | `lib/json.ts`(신규), `useAppData.ts`의 2개 파싱처 교체 | 코드펜스 응답/불량 JSON 테스트 통과 |
| 스토어 schemaVersion + 마이그레이션 골격 | `lib/store.ts`, `electron/main.cjs` | 구버전 store.json 로드 시 무손실 마이그레이션 |

### Phase 1 — Daily Session Engine (핵심, 2~3일) ✅
| 작업 | 파일 | 완료 기준 |
|------|------|-----------|
| 커리큘럼 이원 생성(md+JSON), 주차 계산 | `prompts.ts`, `types.ts`, `useAppData.ts` | 재생성 시 structured 파싱 성공 |
| 세션 번들 프롬프트 + 엔진 | `lib/session.ts`, `prompts.ts` | LLM 1콜로 유효한 DailySession 생성, 실패 시 degraded 세션 |
| Automation Runner (dailySession, vocabTopUp 잡) | `lib/automation.ts`, `App.tsx` | 앱 실행 시 오늘 세션 자동 준비, 하루 1회 가드 |
| Session Player UI (스텝 진행, 타이머, SRS/퀴즈 통합) | `components/SessionPlayer.tsx`(신규), 기존 QuizPlayer/Vocabulary 로직 재사용 | 전 스텝 진행 → DailyLog 자동 저장 |
| 수동 로그 폼 제거, Dashboard를 세션 허브로 개편 | `DailyTraining.tsx`, `Dashboard.tsx` | 수동 숫자 입력 0개 |
| 단어 생성 시 기존 단어 목록 전달 (이슈 ④) | `prompts.ts` | 중복률 육안 확인 |

### Phase 2 — 오디오 (1~2일) ✅
| 작업 | 파일 | 완료 기준 |
|------|------|-----------|
| TTS 래퍼 + 쉐도잉 플레이어(반복/속도) | `lib/audio.ts`(신규), SessionPlayer 내 shadowing 스텝 | 문장별 재생·반복 동작 |
| TTS 받아쓰기 듣기 스텝 | SessionPlayer | 재생→입력→채점 자동 |
| 녹음(MediaRecorder) + STT IPC + 발음 피드백 | `audio.ts`, `electron/main.cjs`, `preload.cjs` | 녹음→전사→점수/팁 표시, pronunciationScore 자동 기록. 키 없으면 자가평가 폴백 |
| 프로바이더 TTS + 오디오 캐시 (옵션) | `main.cjs`, Settings | 동일 문장 2회째는 캐시 재생 |

### Phase 3 — 외부 콘텐츠 (1~2일)
| 작업 | 파일 | 완료 기준 |
|------|------|-----------|
| `net:fetchJson/Text` IPC (도메인 화이트리스트) | `main.cjs`, `preload.cjs` | 렌더러에서 iTunes/RSS 응답 수신 |
| 콘텐츠 파이프라인 (쿼리 생성→검색→필터→큐) + contentRefresh 잡 | `lib/content.ts`(신규), `automation.ts` | 실행 시 레벨 적합 콘텐츠 3개+미션 큐 생성 |
| RSS 기사→레벨 리라이트+글로서리+퀴즈, 글로서리→SRS 편입 | `content.ts`, `prompts.ts` | 기사 1개로 리딩 스텝 생성, 단어 1탭 추가 |
| Immersion 화면 → 콘텐츠 큐 UI | `Immersion.tsx` | 큐 표시·미션 체크·완료 시 listening 분 자동 기록 |
| YouTube 키 입력란 (옵션) | `Settings.tsx` | 키 있으면 유튜브 소스 활성화 |

### Phase 4 — 적응 루프 (1~2일)
| 작업 | 파일 | 완료 기준 |
|------|------|-----------|
| 약점 요약 계산 + 세션 프롬프트 주입 | `lib/weakness.ts`(신규), `session.ts` | lapse 단어가 다음 세션 쉐도잉에 등장 |
| grammarStats 오답 추적 | SessionPlayer, `types.ts` | 오답 패턴 재출제 확인 |
| 주간 리포트 자동 생성 + 이력 보관 | `automation.ts`, `Progress.tsx` | 새 주 첫 실행 시 자동 생성 |
| 레벨 재평가 제안 | `weakness.ts`, Dashboard | 조건 충족 시 1탭 제안 배너 |

---

## 6. 자체 검증 (Adversarial-Verify)

계획을 스스로 논박한 결과와 반영 사항:

① **"Web Speech로 STT 하면 되지 않나?" — 아니다.** Chromium의 `SpeechRecognition`은 Google 서버 키가 필요해 Electron에서 기본 미동작. 그래서 STT는 프로바이더 API 경유로 설계했고, 키 없을 때 자가평가 폴백을 명시했다. 반면 `speechSynthesis`(TTS)는 OS 보이스라 Electron에서 동작함 — 단 Windows에 대상 언어 보이스가 설치돼 있어야 하므로, 미설치 시 안내 문구가 필요하다(Phase 2 작업에 포함할 것).

② **"LLM이 세션 JSON을 안정적으로 뱉을까?"** 현재 코드의 grammar JSON도 가끔 깨질 구조다. → repair 재시도(§3.7) + 세션 스키마 필드별 기본값 폴백 + 최악엔 degraded 세션(LLM 스텝 제거)으로 3중 방어. **세션 생성 실패가 앱을 막으면 안 된다**는 것이 최우선 불변식.

③ **렌더러에서 iTunes/RSS 직접 fetch는 CORS로 대부분 실패한다.** → main process 프록시 IPC를 Phase 3 첫 작업으로 배치. 임의 URL 프록시는 SSRF성 위험이 있으므로 도메인 화이트리스트(itunes.apple.com, 등록된 RSS 호스트, googleapis.com)를 완료 기준에 포함했다.

④ **비용**: 일 1 세션 번들(출력 ~4k tok) + 주 1 리포트 + 주 2 콘텐츠 큐레이션 ≈ 월 40콜 내외. Sonnet 기준 월 $1 미만, STT 사용 시 +몇 센트/일 수준. 기존 "버튼마다 개별 생성"보다 오히려 예측 가능해짐. 단 speakingChat 무제한 히스토리(이슈 ⑤)는 방치 시 비용 누수 — 별도 수정 권장.

⑤ **"콘텐츠 레벨 필터를 LLM이 제목만 보고 할 수 있나?" — 정확도 한계 있음.** 팟캐스트 설명 텍스트까지 넘기고, 사용자가 "너무 어려움" 1탭 피드백을 주면 큐에서 제외+다음 큐레이션에 반영하는 최소 루프를 Phase 3에 포함시켰다.

⑥ **타임존**: 날짜 키를 로컬 기준으로 통일(Phase 0)하지 않으면 세션·streak·자동화 가드가 전부 오전 9시(KST) 경계에서 어긋난다. 그래서 이것만은 버그 수정이지만 선행 작업으로 범위에 포함했다.

⑦ **기존 사용자 데이터**: 스키마 변경이 많으므로 마이그레이션 없이는 store.json이 깨진다. Phase 0에 버전닝을 배치한 이유. 백업 export가 이미 있으니 마이그레이션 전 자동 백업 1회를 완료 기준에 추가할 것.

## 7. 범위 외 (명시적 제외)
- OS 상주/트레이/자동 시작/시간 알림 (사용자 선택으로 제외 — 모든 자동화는 앱 실행 트리거)
- 스트리밍 응답 UI, 모바일, 다중 언어 동시 학습, 이슈 ②⑤⑥⑦(§1 표)의 수정 — 플래그만 함
