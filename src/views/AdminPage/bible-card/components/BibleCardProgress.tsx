// 파일 경로: src/views/AdminPage/bible-card/components/BibleCardProgress.tsx
// 말씀카드 진행 현황 (신청 관리 · 완료 관리 공통). 숫자는 모두 /api/bible-card/admin/stats 한 곳에서 온다.

import { useQuery, type QueryClient } from '@tanstack/react-query';
import styled from '@emotion/styled';
import {
  BIBLE_CARD_STAGES,
  BIBLE_CARD_STAGE_META,
  getGroupProgressLabel,
  type BibleCardStage,
  type BibleCardStageCounts,
  type BibleCardStatsResponse,
} from '@src/lib/bibleCardStage';

export const BIBLE_CARD_STATS_QUERY_KEY = ['bible-card-stats'] as const;

export function useBibleCardStats(refetchInterval: number | false = false) {
  return useQuery<BibleCardStatsResponse>({
    queryKey: BIBLE_CARD_STATS_QUERY_KEY,
    queryFn: async () => {
      const response = await fetch('/api/bible-card/admin/stats');
      if (!response.ok) throw new Error('통계 조회 실패');
      return response.json();
    },
    // 앱 기본값(staleTime 30분, refetchOnMount false)이면 탭을 옮겨도 옛 숫자가 남으므로 항상 새로 읽는다.
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval,
  });
}

/**
 * 말씀카드 데이터가 바뀐 뒤(배정·말씀 저장·일괄 작성완료·링크 등록) 세 화면의 캐시를 함께 갱신한다.
 * MDI 탭이 같은 캐시를 쓰므로 한 화면만 갱신하면 다른 화면 숫자·목록이 어긋난다.
 */
export function invalidateBibleCardQueries(queryClient: QueryClient) {
  ['bible-card-stats', 'bible-card-applications', 'bible-card-completed', 'bible-card-pastors', 'pastor-assigned'].forEach(
    // 지금 안 열린 탭의 쿼리도 바로 다시 읽는다 (앱 기본값 refetchOnMount: false 대응)
    (key) => queryClient.invalidateQueries({ queryKey: [key], refetchType: 'all' })
  );
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

export function formatBatchTime(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 전체 신청 + 단계 5개 카드, 단계 비율 막대 */
export function StageOverview({ overall }: { overall?: BibleCardStageCounts }) {
  const total = overall?.total ?? 0;
  return (
    <>
      <CardGrid>
        <Card>
          <CardTop>
            <CardIcon>📝</CardIcon>
            <CardLabel>전체 신청</CardLabel>
          </CardTop>
          <CardValue>{total}</CardValue>
          <CardHint>
            말씀 작성됨(누적) {overall?.verseWritten ?? 0}명 ({pct(overall?.verseWritten ?? 0, total)}%)
          </CardHint>
        </Card>
        {BIBLE_CARD_STAGES.map((stage) => {
          const meta = BIBLE_CARD_STAGE_META[stage];
          const value = overall?.[stage] ?? 0;
          return (
            <Card key={stage} tint={meta.bg}>
              <CardTop>
                <CardIcon>{meta.icon}</CardIcon>
                <CardLabel style={{ color: meta.color }}>{meta.label}</CardLabel>
              </CardTop>
              <CardValue>
                {value}
                <CardPct>{pct(value, total)}%</CardPct>
              </CardValue>
              <CardHint>{meta.hint}</CardHint>
            </Card>
          );
        })}
      </CardGrid>

      {total > 0 && (
        <StackBar aria-label="단계별 비율">
          {BIBLE_CARD_STAGES.map((stage) => {
            const value = overall?.[stage] ?? 0;
            if (value === 0) return null;
            return (
              <StackSegment
                key={stage}
                segColor={BIBLE_CARD_STAGE_META[stage].bar}
                style={{ width: `${(value / total) * 100}%` }}
                title={`${BIBLE_CARD_STAGE_META[stage].label} ${value}명`}
              />
            );
          })}
        </StackBar>
      )}
      <FlowNote>
        미배정 → 말씀 미입력 → 말씀 입력 → <b>작성완료</b>(완료 관리 &apos;일괄 작성완료&apos;) → <b>전달완료</b>(완료 관리에서 링크 등록).
        다섯 칸은 겹치지 않으며 합하면 전체 신청 수입니다.
      </FlowNote>
    </>
  );
}

export type BibleCardGroupRow = BibleCardStatsResponse['byGroup'][number];

/** 그룹별 단계 표 + 그룹 단위 진행 요약. onCompleteGroup을 넘기면 그룹별 작성완료 버튼 열이 생긴다. */
export function GroupProgressTable({
  groups,
  title = '그룹별 진행 현황',
  onCompleteGroup,
  completingKey,
  disabled,
}: {
  groups?: BibleCardStatsResponse['byGroup'];
  title?: string;
  onCompleteGroup?: (group: BibleCardGroupRow) => void;
  /** 처리 중인 그룹 key (버튼에 '처리 중...' 표시) */
  completingKey?: string | null;
  /** 다른 작성완료 처리가 진행 중일 때 버튼 비활성화 */
  disabled?: boolean;
}) {
  if (!groups || groups.length === 0) return null;

  const groupCount = groups.length;
  const verseDoneGroups = groups.filter((g) => g.pending === 0 && g.no_verse === 0).length;
  const completedGroups = groups.filter((g) => g.completed + g.delivered === g.total).length;
  const deliveredGroups = groups.filter((g) => g.delivered === g.total).length;

  const sum = (key: BibleCardStage | 'total' | 'verseWritten') => groups.reduce((s, g) => s + g[key], 0);

  return (
    <Section>
      <SectionTitle>{title}</SectionTitle>
      <MilestoneRow>
        <Milestone>
          <MilestoneLabel>말씀 입력 끝난 그룹</MilestoneLabel>
          <MilestoneValue>
            {verseDoneGroups}
            <span> / {groupCount}</span>
          </MilestoneValue>
        </Milestone>
        <Milestone>
          <MilestoneLabel>작성완료된 그룹</MilestoneLabel>
          <MilestoneValue>
            {completedGroups}
            <span> / {groupCount}</span>
          </MilestoneValue>
        </Milestone>
        <Milestone>
          <MilestoneLabel>전달완료된 그룹</MilestoneLabel>
          <MilestoneValue>
            {deliveredGroups}
            <span> / {groupCount}</span>
          </MilestoneValue>
        </Milestone>
      </MilestoneRow>
      <SectionNote>
        그룹 안의 신청이 모두 해당 단계에 도달해야 &apos;끝난 그룹&apos;으로 셉니다. 일괄 작성완료는 말씀이 입력된 신청만 넘기므로,
        말씀 미입력이 남은 그룹은 일부만 작성완료됩니다.
      </SectionNote>

      <TableWrap>
        <Table>
          <thead>
            <tr>
              <Th>그룹</Th>
              <Th>신청</Th>
              {BIBLE_CARD_STAGES.map((stage) => (
                <Th key={stage}>
                  <Dot dotColor={BIBLE_CARD_STAGE_META[stage].bar} />
                  {BIBLE_CARD_STAGE_META[stage].label}
                </Th>
              ))}
              <Th>말씀 작성률(누적)</Th>
              <Th>진행</Th>
              {onCompleteGroup && <Th>그룹별 작성완료</Th>}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => {
              const progress = getGroupProgressLabel(g);
              const meta = BIBLE_CARD_STAGE_META[progress.stage];
              return (
                <tr key={g.key}>
                  <Td>
                    <strong>{g.name}</strong>
                  </Td>
                  <Td>{g.total}</Td>
                  {BIBLE_CARD_STAGES.map((stage) => (
                    <Td key={stage}>
                      <Num isZero={g[stage] === 0}>{g[stage]}</Num>
                    </Td>
                  ))}
                  <Td>
                    <RateCell>
                      <RateBar>
                        <RateFill style={{ width: `${pct(g.verseWritten, g.total)}%` }} />
                      </RateBar>
                      {pct(g.verseWritten, g.total)}%
                    </RateCell>
                  </Td>
                  <Td>
                    <Badge bg={meta.bg} textColor={meta.color}>
                      {progress.label}
                    </Badge>
                  </Td>
                  {onCompleteGroup && (
                    <Td>
                      <GroupCompleteButton
                        type="button"
                        onClick={() => onCompleteGroup(g)}
                        disabled={g.verse_entered === 0 || disabled}
                        title={
                          g.verse_entered === 0
                            ? "'말씀 입력' 단계인 신청이 없습니다"
                            : `${g.name}의 말씀 입력 ${g.verse_entered}건을 작성완료로 확정`
                        }
                      >
                        {completingKey === g.key
                          ? '처리 중...'
                          : g.verse_entered === 0
                            ? '대상 없음'
                            : `${g.verse_entered}건 작성완료`}
                      </GroupCompleteButton>
                    </Td>
                  )}
                </tr>
              );
            })}
            <TotalRow>
              <Td>
                <strong>합계</strong>
              </Td>
              <Td>
                <strong>{sum('total')}</strong>
              </Td>
              {BIBLE_CARD_STAGES.map((stage) => (
                <Td key={stage}>
                  <strong>{sum(stage)}</strong>
                </Td>
              ))}
              <Td>
                <strong>{pct(sum('verseWritten'), sum('total'))}%</strong>
              </Td>
              <Td />
              {onCompleteGroup && <Td />}
            </TotalRow>
          </tbody>
        </Table>
      </TableWrap>
    </Section>
  );
}

/** 작성완료 처리 이력 (전체·그룹별 처리 각각 한 줄) */
export function CompleteBatchList({ batches }: { batches?: BibleCardStatsResponse['completeBatches'] }) {
  return (
    <BatchBox>
      <BatchTitle>작성완료 처리 이력</BatchTitle>
      {!batches || batches.length === 0 ? (
        <BatchEmpty>아직 작성완료 처리를 하지 않았습니다.</BatchEmpty>
      ) : (
        <BatchList>
          {batches.map((b) => (
            <BatchItem key={b.at} title={b.groups.map((g) => `${g.name} ${g.count}건`).join(', ')}>
              <span>{formatBatchTime(b.at)}</span>
              <BatchScope>
                {b.groups.length === 1 ? b.groups[0].name : `${b.groups.length}개 그룹`}
              </BatchScope>
              <strong>{b.count}건</strong>
            </BatchItem>
          ))}
        </BatchList>
      )}
    </BatchBox>
  );
}

// Styled Components
const CardGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 10px;

  @media (max-width: 1100px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: 600px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
`;

const Card = styled.div<{ tint?: string }>`
  background: ${(p) => p.tint || 'white'};
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 14px;
  min-width: 0;
`;

const CardTop = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
`;

const CardIcon = styled.span`
  font-size: 16px;
`;

const CardLabel = styled.span`
  font-size: 12px;
  font-weight: 700;
  color: #334155;
`;

const CardValue = styled.div`
  font-size: 22px;
  font-weight: 700;
  color: #1e293b;
  margin-top: 4px;
`;

const CardPct = styled.span`
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  margin-left: 6px;
`;

const CardHint = styled.div`
  font-size: 11px;
  color: #64748b;
  margin-top: 2px;
  line-height: 1.4;
`;

const StackBar = styled.div`
  display: flex;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
  background: #f1f5f9;
`;

const StackSegment = styled.div<{ segColor: string }>`
  background: ${(p) => p.segColor};
  height: 100%;
`;

const FlowNote = styled.p`
  margin: 8px 0 20px 0;
  font-size: 12px;
  color: #64748b;
  line-height: 1.6;
`;

const Section = styled.div`
  background: #f8fafc;
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 20px;
`;

const SectionTitle = styled.h3`
  font-size: 14px;
  font-weight: 600;
  color: #334155;
  margin: 0 0 12px 0;
`;

const SectionNote = styled.p`
  margin: 0 0 12px 0;
  font-size: 12px;
  color: #64748b;
  line-height: 1.6;
`;

const MilestoneRow = styled.div`
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 8px;
`;

const Milestone = styled.div`
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 10px 14px;
  min-width: 150px;
`;

const MilestoneLabel = styled.div`
  font-size: 12px;
  color: #64748b;
`;

const MilestoneValue = styled.div`
  font-size: 20px;
  font-weight: 700;
  color: #1e293b;

  span {
    font-size: 13px;
    font-weight: 500;
    color: #94a3b8;
  }
`;

const TableWrap = styled.div`
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow-x: auto;
`;

const Table = styled.table`
  width: 100%;
  border-collapse: collapse;
  min-width: 860px;
`;

const Th = styled.th`
  padding: 10px 12px;
  text-align: left;
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
  background: #f8fafc;
  border-bottom: 1px solid #e2e8f0;
  white-space: nowrap;
`;

const Td = styled.td`
  padding: 10px 12px;
  font-size: 13px;
  color: #334155;
  border-bottom: 1px solid #e2e8f0;
  white-space: nowrap;
`;

const TotalRow = styled.tr`
  background: #f8fafc;
`;

const Dot = styled.span<{ dotColor: string }>`
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${(p) => p.dotColor};
  margin-right: 6px;
  vertical-align: middle;
`;

const Num = styled.span<{ isZero?: boolean }>`
  color: ${(p) => (p.isZero ? '#cbd5e1' : '#1e293b')};
  font-weight: ${(p) => (p.isZero ? 400 : 600)};
`;

const RateCell = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: #475569;
`;

const RateBar = styled.div`
  width: 60px;
  height: 6px;
  border-radius: 999px;
  background: #e2e8f0;
  overflow: hidden;
`;

const RateFill = styled.div`
  height: 100%;
  background: #60a5fa;
`;

const Badge = styled.span<{ bg: string; textColor: string }>`
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 12px;
  font-weight: 600;
  background: ${(p) => p.bg};
  color: ${(p) => p.textColor};
`;

const BatchBox = styled.div`
  background: white;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 12px 16px;
  min-width: 220px;
`;

const BatchTitle = styled.div`
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 6px;
`;

const BatchEmpty = styled.div`
  font-size: 12px;
  color: #94a3b8;
`;

const BatchList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 120px;
  overflow-y: auto;
`;

const BatchItem = styled.li`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 12px;
  color: #475569;
  padding: 3px 0;

  strong {
    color: #065f46;
    white-space: nowrap;
  }
`;

const BatchScope = styled.span`
  flex: 1;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const GroupCompleteButton = styled.button`
  padding: 5px 10px;
  border: none;
  border-radius: 6px;
  background: #10b981;
  color: white;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: #059669;
  }

  &:disabled {
    background: #e2e8f0;
    color: #94a3b8;
    cursor: not-allowed;
  }
`;
