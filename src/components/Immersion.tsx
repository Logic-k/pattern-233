import { useAsyncAction } from "../lib/useAsyncAction"
import type { AppData } from "../types"
import { GeneratedPanel } from "./GeneratedPanel"

export function Immersion({
  data,
  generateImmersion,
}: {
  data: AppData
  generateImmersion: () => Promise<void>
}) {
  const { run, loading, error } = useAsyncAction(generateImmersion)

  return (
    <div className="screen">
      <h1>몰입형 언어 환경</h1>
      <p className="subtitle">
        유튜브, 팟캐스트, 영화, 음악, SNS, 책을 활용한 매일 몰입 루틴입니다.
      </p>
      <GeneratedPanel
        doc={data.immersionDoc}
        loading={loading}
        error={error}
        onGenerate={run}
        generateLabel="몰입 환경 플랜 생성"
        emptyHint="버튼을 눌러 나만의 몰입 환경 설계를 생성하세요."
      />
    </div>
  )
}
