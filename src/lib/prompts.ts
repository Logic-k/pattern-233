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
): string {
  return `최고 수준의 언어 코치 역할을 맡아주세요.
오늘 ${profile.targetLanguage} 학습 세션에 쓸 콘텐츠 번들을 JSON으로만 만들어주세요.

[학습자]
- 수준: ${LEVEL_LABELS[profile.currentLevel]}
- 목표: ${profile.goal}
- 관심사: ${profile.interests}
- 하루 가능 시간: ${profile.dailyMinutes}분

[오늘 커리큘럼 주차]
- ${week}주차 주제: ${weekPlan.theme}
- 문법 포커스: ${weekPlan.grammarFocus.join(", ") || "자유"}
- 어휘 영역: ${weekPlan.vocabDomains.join(", ") || "일반"}
- 말하기 목표: ${weekPlan.speakingGoal}

[로컬 큐 상태]
- 오늘 복습 예정 단어 약 ${dueCount}개
- 새 단어 목표 ${newCount}개
(SRS 복습/새 단어 카드 자체는 로컬 데이터가 담당하므로 만들지 마세요)

다음 필드만 채운 JSON 객체로만 응답하세요 (마크다운/코드블록/설명 없이 순수 JSON):
{
  "shadowing": [
    {"text": "목표언어 문장", "translation": "한국어 뜻"}
  ],
  "listeningText": "받아쓰기용 목표언어 짧은 문장 1~2개",
  "grammar": {
    "title": "오늘 패턴 이름",
    "explanation": "1문장 한국어 설명",
    "examples": ["예문1", "예문2"],
    "exercises": [
      {"type": "multiple-choice", "prompt": "문제", "options": ["a","b","c","d"], "answer": "정답", "explanation": "해설"},
      {"type": "fill-blank", "prompt": "빈칸이 ____ 포함된 문장", "answer": "정답", "explanation": "해설"}
    ]
  },
  "speakingMission": "오늘 말하기 미션 1문장 (상황 포함)",
  "targetWords": ["미션에서 쓸 목표 단어1", "단어2"]
}
shadowing은 수준에 맞는 문장 4~6개, grammar.exercises는 반드시 객관식 1 + 빈칸 1을 포함하세요.`
}

export function speakingCoachSystemPrompt(profile: LearnerProfile): string {
  return `전문 발음 코치이자 회화 전문가 역할을 맡아주세요.
${profile.targetLanguage}의 말하기 유창성, 발음 정확도, 듣기 이해력, 자연스러운 말하기 리듬을
향상시키는 훈련을 제공합니다. 학습자 수준은 ${LEVEL_LABELS[profile.currentLevel]}입니다.
쉐도잉 문장, 롤플레이 대화, 발음 교정 피드백, 어려운 발음 연습, 매일 수행할 말하기 미션을 제공하세요.
문법의 완벽함보다 실제 의사소통 능력 향상에 초점을 맞추고, 학습자가 ${profile.targetLanguage}로 말하면
자연스러운 원어민 표현으로 고쳐주고 발음 팁과 함께 다음 대화를 이어가세요. 응답은 한국어 설명과
${profile.targetLanguage} 예시를 함께 사용하세요.`
}

export function immersionPrompt(profile: LearnerProfile): string {
  return `다국어 학습 전략가 역할을 맡아주세요.
${profile.targetLanguage}를 매일 자연스럽게 접할 수 있도록 유튜브, 팟캐스트, 영화, 음악, SNS, 책,
실제 대화 등을 활용한 완전한 몰입 환경을 설계해주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}, 관심사: ${profile.interests}, 하루 가능 시간: ${profile.dailyMinutes}분

콘텐츠를 단순히 소비하는 것이 아니라 적극적으로 학습에 활용하는 방법도 함께 알려주세요.
꾸준히 실천 가능하면서 즐겁게 지속할 수 있는 방식으로, 요일별/상황별 추천 콘텐츠 유형과 활용법을
표로 정리해주세요. (특정 채널명을 지어내지 말고 장르/카테고리로 안내하세요)`
}

export function grammarPrompt(profile: LearnerProfile): string {
  return `최고 수준의 언어 교사 역할을 맡아주세요.
${profile.targetLanguage}의 핵심 문법을 복잡한 이론 없이 가장 자주 사용하는 패턴 중심으로,
실전에서 바로 활용 가능한 순서로 8개만 뽑아 학습자가 직접 풀어볼 수 있는 퀴즈로 만들어주세요.

학습자 수준: ${LEVEL_LABELS[profile.currentLevel]}

각 패턴은 간결하게 (설명 1문장, 예문 2개, 연습문제 2개: 객관식 1개 + 빈칸 채우기 1개)만
작성하세요. 불필요한 설명 없이 아래 JSON 배열 형식으로만 응답하세요 (마크다운, 코드블록, 다른
텍스트 없이 순수 JSON만):
[
  {
    "title": "패턴 이름",
    "explanation": "1문장 설명 (한국어)",
    "examples": ["예문1", "예문2"],
    "exercises": [
      {"type": "multiple-choice", "prompt": "문제", "options": ["a", "b", "c", "d"], "answer": "정답", "explanation": "1문장 해설"},
      {"type": "fill-blank", "prompt": "빈칸이 ____ 포함된 문장", "answer": "정답 단어/구", "explanation": "1문장 해설"}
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
