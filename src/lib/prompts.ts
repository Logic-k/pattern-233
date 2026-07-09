import { type DailyLog, LEVEL_LABELS, type LearnerProfile, type VocabWord } from "../types"

const SYSTEM_PROMPT =
  "당신은 세계적인 언어학자이자 언어 코치입니다. 학습자의 상황에 맞춰 구체적이고 실행 가능한 " +
  "학습 시스템을 한국어로 작성합니다. 마크다운 제목과 목록을 활용해 읽기 쉽게 구성하세요."

export function systemPrompt(): string {
  return SYSTEM_PROMPT
}

export function curriculumPrompt(profile: LearnerProfile): string {
  const months = profile.durationMonths
  const totalWeeks = months * 4
  const milestones = Array.from({ length: months }, (_, i) => `${i + 1}개월`).join("/")
  return `세계적인 언어학자 역할을 맡아주세요.
제가 ${profile.targetLanguage}를 ${months}개월 안에 자연스럽게 회화할 수 있도록 완전한 학습 시스템을 설계해주세요.

[학습자 정보]
- 모국어: ${profile.nativeLanguage}
- 현재 실력: ${LEVEL_LABELS[profile.currentLevel]}
- 하루 학습 가능 시간: ${profile.dailyMinutes}분
- 목표 학습 기간: ${months}개월
- 목표: ${profile.goal}
- 학습 환경: ${profile.environment}
- 관심사/흥미: ${profile.interests}

먼저 현재 실력, 하루 학습 가능 시간, 목표, 학습 환경을 분석한 뒤, 말하기, 듣기, 어휘, 문법, 읽기, 쓰기,
발음, 문화 이해까지 모두 포함한 일일 학습 시스템을 만들어주세요.
반복 훈련, 루틴, 간격 반복 학습(Spaced Repetition), 피드백 시스템도 함께 설계해주세요.
${milestones} 마일스톤과 주차별 로드맵을 표로 정리해주세요.

반드시 아래 JSON 객체 형식으로만 응답하세요 (설명 문구, 코드블록 표시 없이 순수 JSON만):
{
  "markdown": "학습자가 읽을 전체 커리큘럼 마크다운 본문 (제목/목록/표 포함)",
  "weeks": [
    {
      "week": 1,
      "theme": "이번 주 주제 (짧게)",
      "grammarFocus": ["문법1", "문법2"],
      "vocabDomains": ["어휘 영역1"],
      "speakingGoal": "이번 주 말하기 목표 한 문장"
    }
  ]
}
weeks 배열은 총 ${totalWeeks}주(약 ${months}개월 × 4주)를 week 1..${totalWeeks} 순서로 모두 채우세요.`
}

export function dailyTrainingPrompt(profile: LearnerProfile): string {
  return `최고 수준의 언어 코치 역할을 맡아주세요.
${profile.targetLanguage} 회화 실력을 가장 빠르게 향상시킬 수 있도록 하루 ${profile.dailyMinutes}분
분량의 고강도 학습 계획을 만들어주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]} / 목표: ${profile.goal}

말하기 훈련, 쉐도잉, 듣기 연습, 어휘 학습, 문장 만들기, 실전 대화 연습을 모두 포함하고,
시간을 세부적으로 나누어(예: 0-10분, 10-25분 ...) 구성해주세요.
현실적으로 지속 가능하면서도 최대한 빠르게 말하기 실력이 향상되도록 설계해주세요.
오늘 바로 실천할 수 있는 구체적인 문장/스크립트 예시도 포함해주세요.`
}

export function vocabGenerationPrompt(
  profile: LearnerProfile,
  startRank: number,
  count: number,
  existingWords: string[] = [],
): string {
  const avoid =
    existingWords.length > 0
      ? `\n이미 학습 중인 단어 목록(절대 중복 생성 금지): ${existingWords.slice(0, 200).join(", ")}`
      : ""
  return `기억력 전문가이자 언어학자 역할을 맡아주세요.
${profile.targetLanguage}에서 가장 자주 사용되는 핵심 단어 중 중요도 순위 ${startRank}위부터
${startRank + count - 1}위까지 ${count}개를 학습할 수 있는 카드 데이터를 만들어주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}, 모국어: ${profile.nativeLanguage}
${avoid}

단어를 개별적으로 외우는 것이 아니라 실제 대화에서 사용할 수 있도록, 각 단어마다 실제 문맥에서
쓰이는 자연스러운 예문을 함께 제공해주세요.
반드시 아래 JSON 배열 형식으로만 응답하세요 (설명 문구, 코드블록 표시 없이 순수 JSON만):
[{"word": "단어", "meaning": "${profile.nativeLanguage}로 된 뜻", "example": "${profile.targetLanguage} 예문 (뜻: 한국어 해석)"}]`
}

export function dailySessionPrompt(
  profile: LearnerProfile,
  week: number,
  weekPlan: {
    theme: string
    grammarFocus: string[]
    vocabDomains: string[]
    speakingGoal: string
  },
  dueCount: number,
  newCount: number,
  budget?: {
    minutes: number
    label: string
    shadowingSentences: number
    includeGrammar: boolean
    includeListening: boolean
    includeSpeaking: boolean
    grammarExerciseLimit: number
  },
): string {
  const minutes = budget?.minutes ?? profile.dailyMinutes
  const shadowN = budget?.shadowingSentences ?? (minutes <= 10 ? 2 : 5)
  const includeGrammar = budget?.includeGrammar ?? minutes > 10
  const includeListening = budget?.includeListening ?? minutes > 20
  const includeSpeaking = budget?.includeSpeaking ?? minutes > 20
  const grammarN = budget?.grammarExerciseLimit ?? 2

  const contentRules = [
    `shadowing: 수준에 맞는 문장 정확히 ${shadowN}개 (짧고 말하기 쉽게)`,
    includeGrammar
      ? `grammar.exercises: ${grammarN}개만 (객관식 우선${grammarN >= 2 ? ", 가능하면 빈칸 1" : ""})`
      : "grammar: 생략 가능 (짧은 세션이라 앱이 제외함). 빈 객체여도 됨",
    includeListening
      ? "listeningText: 받아쓰기용 짧은 문장 1개"
      : "listeningText: 빈 문자열 (짧은 세션)",
    includeSpeaking
      ? "speakingMission + targetWords: 짧게"
      : 'speakingMission: "" , targetWords: [] (짧은 세션)',
  ].join("\n- ")

  return `최고 수준의 언어 코치 역할을 맡아주세요.
오늘 ${profile.targetLanguage} 학습 세션에 쓸 콘텐츠 번들을 JSON으로만 만들어주세요.
중요: 이 학습자는 하루 ${minutes}분(${budget?.label ?? "표준"})만 가능합니다. 길게 만들지 마세요.

[학습자]
- 수준: ${LEVEL_LABELS[profile.currentLevel]}
- 목표: ${profile.goal}
- 관심사: ${profile.interests}
- 하루 가능 시간: ${minutes}분 (이 시간을 절대 넘기지 말 것)

[오늘 커리큘럼 주차]
- ${week}주차 주제: ${weekPlan.theme}
- 문법 포커스: ${weekPlan.grammarFocus.join(", ") || "자유"}
- 어휘 영역: ${weekPlan.vocabDomains.join(", ") || "일반"}
- 말하기 목표: ${weekPlan.speakingGoal}

[로컬 큐 상태]
- 오늘 복습 예정 단어 약 ${dueCount}개
- 새 단어 목표 ${newCount}개
(SRS 복습/새 단어 카드 자체는 로컬 데이터가 담당하므로 만들지 마세요)

콘텐츠 규칙:
- ${contentRules}

다음 필드만 채운 JSON 객체로만 응답하세요 (마크다운/코드블록/설명 없이 순수 JSON):
{
  "shadowing": [
    {"text": "목표언어 문장", "translation": "한국어 뜻"}
  ],
  "listeningText": "받아쓰기용 목표언어 짧은 문장 또는 빈 문자열",
  "grammar": {
    "title": "오늘 패턴 이름",
    "explanation": "1문장 한국어 설명",
    "examples": ["예문1"],
    "exercises": [
      {"type": "multiple-choice", "prompt": "문제", "options": ["a","b","c","d"], "answer": "정답", "explanation": "해설"}
    ]
  },
  "speakingMission": "말하기 미션 또는 빈 문자열",
  "targetWords": []
}`
}

export function speakingCoachSystemPrompt(profile: LearnerProfile): string {
  return `전문 발음 코치이자 회화 전문가입니다.
${profile.targetLanguage} 회화를 돕습니다. 학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}.

응답 규칙 (중요):
1. 한 번의 답변은 반드시 완결된 문장으로 끝냅니다. 중간에 끊기지 마세요.
2. 분량은 한국어 기준 120~220자 분량으로 짧고 알차게. 장문 금지.
3. 구조: (1) 학습자 발화 교정 1~2줄 (2) 자연스러운 ${profile.targetLanguage} 예시 1~2개 (3) 다음에 말해볼 한 줄 유도.
4. 롤플레이 중이면 캐릭터 대사를 유지하되 위 구조를 지킵니다.
5. 마크다운은 최소한만 사용합니다.`
}

export function immersionPrompt(profile: LearnerProfile): string {
  return `다국어 학습 전략가 역할을 맡아주세요.
${profile.targetLanguage} 몰입 루틴을 JSON으로만 설계해주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}
관심사: ${profile.interests}
하루 가능 시간: ${profile.dailyMinutes}분
목표: ${profile.goal}

특정 채널/크리에이터 이름을 지어내지 말고 장르·카테고리로만 안내하세요.
하루 ${profile.dailyMinutes}분에 맞게 슬롯 합 시간이 과하지 않게 하세요.

반드시 아래 JSON 객체만 출력 (마크다운/코드블록/설명 없이 순수 JSON):
{
  "summary": "이 루틴 한 줄 소개",
  "dailyHabits": ["매일 할 습관 1", "습관 2", "습관 3"],
  "tips": ["실천 팁 1", "팁 2"],
  "slots": [
    {
      "day": "월" ,
      "timeSlot": "아침 10분",
      "mediaType": "팟캐스트",
      "category": "뉴스 요약 / 초급 스토리텔링 등 장르",
      "minutes": 10,
      "mission": "듣고 표현 2개 메모하기",
      "howTo": "재생→따라 말하기→메모 순서로 1~2문장 안내"
    }
  ]
}
slots는 요일(월~일) 또는 "매일" 기준 5~7개. minutes 합이 대략 하루 ${profile.dailyMinutes}분×주 분량에 맞게.
문자열 안에 큰따옴표(")를 넣을 때는 반드시 \\" 로 이스케이프하세요. 후행 쉼표 금지.`
}

export function grammarPrompt(profile: LearnerProfile): string {
  return `최고 수준의 언어 교사 역할을 맡아주세요.
${profile.targetLanguage} 핵심 문법 패턴 5개만 JSON 배열로 만들어주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}

규칙:
- 정확히 5개 패턴
- 각 패턴: explanation 1문장(한국어), examples 2개, exercises 2개(multiple-choice 1 + fill-blank 1)
- options는 정확히 4개
- 순수 JSON 배열만 출력 (마크다운/코드블록/주석 금지)
- 문자열 안 큰따옴표는 \\" 로 이스케이프, 후행 쉼표 금지
- 응답이 중간에 끊기지 않도록 각 필드를 짧게

형식:
[
  {
    "title": "패턴 이름",
    "explanation": "1문장 설명",
    "examples": ["예문1", "예문2"],
    "exercises": [
      {"type": "multiple-choice", "prompt": "문제", "options": ["a","b","c","d"], "answer": "a", "explanation": "해설"},
      {"type": "fill-blank", "prompt": "____ 문장", "answer": "정답", "explanation": "해설"}
    ]
  }
]`
}

export function progressReportPrompt(
  profile: LearnerProfile,
  logs: DailyLog[],
  vocab: VocabWord[],
  period: "weekly" | "monthly",
): string {
  const totalSpeaking = logs.reduce((sum, l) => sum + l.speakingMinutes, 0)
  const totalListening = logs.reduce((sum, l) => sum + l.listeningMinutes, 0)
  const masteredVocab = vocab.filter((w) => w.box >= 3).length
  const avgConfidence =
    logs.length > 0
      ? (logs.reduce((sum, l) => sum + l.confidenceRating, 0) / logs.length).toFixed(1)
      : "N/A"

  return `언어 학습 데이터 분석가 역할을 맡아주세요.
${profile.targetLanguage} 학습 과정을 체계적으로 분석해주세요. (${period === "weekly" ? "주간" : "월간"} 리포트)

[수집된 데이터]
- 기록된 학습일 수: ${logs.length}일
- 누적 말하기 연습 시간: ${totalSpeaking}분
- 누적 듣기 연습 시간: ${totalListening}분
- 총 학습 단어 수: ${vocab.length}개 / 숙달(box3 이상): ${masteredVocab}개
- 평균 자신감 점수(5점 만점): ${avgConfidence}
- 일별 기록: ${JSON.stringify(logs.slice(-30))}

말하기 시간, 습득한 어휘 수, 듣기 이해도, 발음 정확도, 회화 자신감 등을 기록/분석하고,
개선이 필요한 부분과 다음 단계 학습 전략을 데이터 기반으로 제안해주세요.
마지막에 간단한 ${period === "weekly" ? "주간" : "월간"} 미니 테스트 문제 5개를 포함해주세요.`
}
