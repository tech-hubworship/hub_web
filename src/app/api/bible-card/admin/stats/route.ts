import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";
import {
  addToStageCounts,
  emptyStageCounts,
  type BibleCardStageCounts,
  type BibleCardStatsResponse,
} from "@src/lib/bibleCardStage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 말씀카드 관리 통계 (신청 관리 · 완료 관리 공통)
 * 전체 신청을 한 번에 읽어(1000행 제한 회피용 페이지 조회) 같은 기준으로 집계한다.
 * 단계 정의는 src/lib/bibleCardStage.ts 참고.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const rows: any[] = [];
    const PAGE_SIZE = 1000;
    for (let from = 0; ; from += PAGE_SIZE) {
      const { data: page, error: pageError } = await supabaseAdmin
        .from("bible_card_applications")
        .select(
          "id, status, community, group_id, bible_verse, assigned_pastor_id, completed_at, group:group_id(name), pastor:assigned_pastor_id(name)"
        )
        .order("id", { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (pageError) {
        console.error("Error fetching bible card stats:", pageError);
        return Response.json({ error: "통계 조회 중 오류가 발생했습니다." }, { status: 500 });
      }
      if (!page || page.length === 0) break;
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    const overall = emptyStageCounts();
    const groupStats: Record<string, BibleCardStageCounts & { groupId: number | null; name: string }> = {};
    const communityStats: Record<string, BibleCardStageCounts> = {};
    const pastorStats: Record<string, BibleCardStageCounts & { pastorId: string; name: string }> = {};
    const batchCounts: Record<string, number> = {};

    for (const app of rows) {
      addToStageCounts(overall, app.status, app.bible_verse);

      // 그룹이 없는 신청: 타공동체는 "타공동체", 그 외는 "허브 (그룹 미선택)"
      const noGroupLabel = app.community === "타공동체" ? "타공동체" : "허브 (그룹 미선택)";
      const groupKey = app.group_id ? String(app.group_id) : `none:${noGroupLabel}`;
      if (!groupStats[groupKey]) {
        groupStats[groupKey] = {
          ...emptyStageCounts(),
          groupId: app.group_id ?? null,
          name: String(app.group?.name || noGroupLabel).trim(),
        };
      }
      addToStageCounts(groupStats[groupKey], app.status, app.bible_verse);

      const communityKey = app.community || "미지정";
      if (!communityStats[communityKey]) communityStats[communityKey] = emptyStageCounts();
      addToStageCounts(communityStats[communityKey], app.status, app.bible_verse);

      if (app.assigned_pastor_id) {
        if (!pastorStats[app.assigned_pastor_id]) {
          pastorStats[app.assigned_pastor_id] = {
            ...emptyStageCounts(),
            pastorId: app.assigned_pastor_id,
            name: app.pastor?.name || "알수없음",
          };
        }
        addToStageCounts(pastorStats[app.assigned_pastor_id], app.status, app.bible_verse);
      }

      // 일괄 작성완료는 한 번에 같은 completed_at을 기록한다. 전달완료 후에도 completed_at은 남는다.
      if ((app.status === "completed" || app.status === "delivered") && app.completed_at) {
        batchCounts[app.completed_at] = (batchCounts[app.completed_at] || 0) + 1;
      }
    }

    const byGroup = Object.values(groupStats).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    const byPastor = Object.values(pastorStats).sort((a, b) => a.name.localeCompare(b.name, "ko"));
    const completeBatches = Object.entries(batchCounts)
      .map(([at, count]) => ({ at, count }))
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .slice(0, 10);

    const body: BibleCardStatsResponse = {
      overall,
      byGroup,
      byCommunity: communityStats,
      byPastor,
      completeBatches,
    };
    return Response.json(body, { status: 200 });
  } catch (error) {
    console.error("Error in stats API:", error);
    return Response.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function POST() {
  return methodNotAllowed(["GET"]);
}
