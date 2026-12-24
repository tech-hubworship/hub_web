// 말씀카드 신청의 진행 단계 (신청 관리 · 말씀 작성 · 완료 관리 공통)
//
// DB status는 pending / assigned / completed / delivered 네 가지뿐이고,
// 목회자가 말씀을 입력해도 status는 assigned 그대로다.
// 그래서 화면에서는 status + bible_verse로 아래 다섯 단계를 쓴다.
// 다섯 단계는 서로 겹치지 않으며, 합하면 전체 신청 수가 된다.
//
//   미배정(pending) → 말씀 미입력 → 말씀 입력 → 작성완료(completed) → 전달완료(delivered)
//                    └──── status = assigned ────┘
//
// - 말씀 입력 → 작성완료: 완료 관리의 '일괄 작성완료' (이후 목회자 수정 불가)
// - 작성완료 → 전달완료: 완료 관리에서 이미지 링크 등록

export type BibleCardStage = 'pending' | 'no_verse' | 'verse_entered' | 'completed' | 'delivered';

export const BIBLE_CARD_STAGES: readonly BibleCardStage[] = [
  'pending',
  'no_verse',
  'verse_entered',
  'completed',
  'delivered',
];

export const BIBLE_CARD_STAGE_META: Record<
  BibleCardStage,
  { label: string; hint: string; icon: string; bg: string; color: string; bar: string }
> = {
  pending: { label: '미배정', hint: '목회자 배정 전', icon: '🕐', bg: '#f1f5f9', color: '#475569', bar: '#cbd5e1' },
  no_verse: { label: '말씀 미입력', hint: '목회자 입력 대기', icon: '⏳', bg: '#fef3c7', color: '#92400e', bar: '#fbbf24' },
  verse_entered: { label: '말씀 입력', hint: '일괄 작성완료 대기 · 수정 가능', icon: '📖', bg: '#dbeafe', color: '#1e40af', bar: '#60a5fa' },
  completed: { label: '작성완료', hint: '확정 · 디자인 작업 대상', icon: '✅', bg: '#d1fae5', color: '#065f46', bar: '#34d399' },
  delivered: { label: '전달완료', hint: '이미지 링크 등록 · 다운로드 가능', icon: '📬', bg: '#e0e7ff', color: '#4338ca', bar: '#818cf8' },
};

/** 신청 관리 상태 필터 값. 단계 5개 + 배정됨 전체(말씀 미입력 + 말씀 입력) */
export type BibleCardStageFilter = BibleCardStage | 'assigned';

export function isBibleCardStageFilter(value: string | null | undefined): value is BibleCardStageFilter {
  return value === 'assigned' || BIBLE_CARD_STAGES.includes(value as BibleCardStage);
}

export function hasBibleVerse(verse: string | null | undefined): boolean {
  return verse != null && String(verse).trim() !== '';
}

export function getBibleCardStage(
  status: string | null | undefined,
  verse: string | null | undefined
): BibleCardStage {
  if (status === 'delivered') return 'delivered';
  if (status === 'completed') return 'completed';
  if (status === 'assigned') return hasBibleVerse(verse) ? 'verse_entered' : 'no_verse';
  return 'pending';
}

export type BibleCardStageCounts = Record<BibleCardStage, number> & {
  total: number;
  /** 말씀이 들어 있는 건수 (말씀 입력 + 작성완료 + 전달완료) */
  verseWritten: number;
};

export function emptyStageCounts(): BibleCardStageCounts {
  return { total: 0, pending: 0, no_verse: 0, verse_entered: 0, completed: 0, delivered: 0, verseWritten: 0 };
}

export function addToStageCounts(
  counts: BibleCardStageCounts,
  status: string | null | undefined,
  verse: string | null | undefined
) {
  counts.total++;
  counts[getBibleCardStage(status, verse)]++;
  if (hasBibleVerse(verse)) counts.verseWritten++;
}

/**
 * Supabase 쿼리에 단계 필터를 건다.
 * 말씀은 저장 시 앞뒤 공백을 지우고 빈 값은 거부하므로(pastor/complete), 미입력 = NULL 로 판단한다.
 */
export function applyBibleCardStageFilter<Q>(query: Q, filter: BibleCardStageFilter): Q {
  const q = query as any;
  switch (filter) {
    case 'pending':
      return q.eq('status', 'pending');
    case 'assigned':
      return q.eq('status', 'assigned');
    case 'no_verse':
      return q.eq('status', 'assigned').is('bible_verse', null);
    case 'verse_entered':
      return q.eq('status', 'assigned').not('bible_verse', 'is', null);
    case 'completed':
      return q.eq('status', 'completed');
    case 'delivered':
      return q.eq('status', 'delivered');
    default:
      return query;
  }
}

/** 그룹 하나가 어디까지 진행됐는지 (그룹별 현황 표의 '진행' 열) */
export function getGroupProgressLabel(c: BibleCardStageCounts): { label: string; stage: BibleCardStage } {
  if (c.total > 0 && c.delivered === c.total) return { label: '전달완료', stage: 'delivered' };
  if (c.total > 0 && c.completed + c.delivered === c.total) {
    return { label: c.delivered > 0 ? '전달 중' : '작성완료 · 전달 대기', stage: 'completed' };
  }
  if (c.pending > 0) return { label: '미배정 있음', stage: 'pending' };
  if (c.no_verse > 0) return { label: '말씀 입력 중', stage: 'no_verse' };
  return { label: '입력 끝 · 작성완료 대기', stage: 'verse_entered' };
}

/** 관리자 통계 API(/api/bible-card/admin/stats) 응답 */
export interface BibleCardStatsResponse {
  overall: BibleCardStageCounts;
  byGroup: (BibleCardStageCounts & { groupId: number | null; name: string })[];
  byCommunity: Record<string, BibleCardStageCounts>;
  byPastor: (BibleCardStageCounts & { pastorId: string; name: string })[];
  /** 일괄 작성완료 이력 (같은 completed_at = 한 번의 일괄 처리) */
  completeBatches: { at: string; count: number }[];
}
