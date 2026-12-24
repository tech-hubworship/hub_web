import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";
import { applyBibleCardGroupScope, getNoGroupLabel, isBibleCardGroupKey } from "@src/lib/bibleCardStage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * '말씀 입력' 단계(배정됨 + 말씀 입력) 신청을 작성완료(completed)로 확정
 * - body 없음: 전체
 * - body { groupKey }: 그룹 하나만 (groupKey 형식은 src/lib/bibleCardStage.ts getBibleCardGroupKey)
 */
export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const groupKey = body?.groupKey ?? null;
    if (groupKey !== null && !isBibleCardGroupKey(groupKey)) {
      return Response.json({ error: "그룹 정보가 올바르지 않습니다." }, { status: 400 });
    }

    // 조회 후 id 목록으로 갱신하면 1000건 조회 제한·긴 URL 문제가 생기므로 조건으로 바로 갱신한다.
    let query = supabaseAdmin
      .from("bible_card_applications")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("status", "assigned")
      .not("bible_verse", "is", null)
      .neq("bible_verse", "");
    if (groupKey) query = applyBibleCardGroupScope(query, groupKey);

    const { data: updated, error: updateError } = await query.select("id, group_id, community");

    if (updateError) {
      console.error("Error bulk updating:", updateError);
      return Response.json({ error: "일괄 처리 중 오류가 발생했습니다." }, { status: 500 });
    }

    const updatedCount = updated?.length ?? 0;
    if (updatedCount === 0) {
      return Response.json(
        {
          message: groupKey
            ? "이 그룹에는 작성완료 처리할 신청이 없습니다. ('말씀 입력' 단계인 신청이 없음)"
            : "작성완료 처리할 신청이 없습니다. ('말씀 입력' 단계인 신청이 없음)",
          updatedCount: 0,
          byGroup: [],
        },
        { status: 200 }
      );
    }

    // 그룹별로 몇 건이 작성완료됐는지 (통계 API와 같은 그룹 이름 규칙)
    const groupIds = [...new Set((updated as any[]).map((r) => r.group_id).filter((id) => id != null))];
    const { data: groupRows } = groupIds.length
      ? await supabaseAdmin.from("hub_groups").select("id, name").in("id", groupIds)
      : { data: [] as any[] };
    const groupName = new Map((groupRows as any[] | null)?.map((g) => [g.id, g.name]) ?? []);

    const countByGroup: Record<string, number> = {};
    (updated as any[]).forEach((r) => {
      const name = r.group_id ? groupName.get(r.group_id) || `그룹 ${r.group_id}` : getNoGroupLabel(r.community);
      countByGroup[name] = (countByGroup[name] || 0) + 1;
    });
    const byGroup = Object.entries(countByGroup)
      .map(([name, count]) => ({ name: name.trim(), count }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko"));

    return Response.json(
      {
        message: groupKey
          ? `${byGroup[0]?.name ?? "선택한 그룹"} ${updatedCount}건이 작성완료로 확정되었습니다.\n\n이제 CSV 다운로드로 디자인팀에 전달할 수 있습니다.`
          : `${updatedCount}건이 작성완료로 확정되었습니다. (${byGroup.length}개 그룹)\n` +
            byGroup.map((g) => `· ${g.name} ${g.count}건`).join("\n") +
            "\n\n이제 CSV 다운로드로 디자인팀에 전달할 수 있습니다.",
        updatedCount,
        byGroup,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in bulk-complete API:", error);
    return Response.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function GET() {
  return methodNotAllowed(["PUT"]);
}
