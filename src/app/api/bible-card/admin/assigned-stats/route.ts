import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 완료 관리 페이지용 현황
 * - assignedCount: 배정됨(assigned) 전체 = 말씀 입력됨 + 말씀 미입력
 * - assignedWithVerseCount: 배정됨 중 말씀 입력됨 (일괄 작성완료 대상)
 * - completedCount: 작성완료(completed) = CSV 다운로드 대상
 * - deliveredCount: 전달완료(delivered) = 링크 등록됨
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const countByStatus = (status: string) =>
      supabaseAdmin
        .from("bible_card_applications")
        .select("id", { count: "exact", head: true })
        .eq("status", status)
        .then(({ count }) => count ?? 0);

    const [assignedCount, assignedWithVerseCount, completedCount, deliveredCount] = await Promise.all([
      countByStatus("assigned"),
      supabaseAdmin
        .from("bible_card_applications")
        .select("id", { count: "exact", head: true })
        .eq("status", "assigned")
        .not("bible_verse", "is", null)
        .neq("bible_verse", "")
        .then(({ count }) => count ?? 0),
      countByStatus("completed"),
      countByStatus("delivered"),
    ]);

    return Response.json(
      { assignedCount, assignedWithVerseCount, completedCount, deliveredCount },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error in assigned-stats API:", error);
    return Response.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function POST() {
  return methodNotAllowed(["GET"]);
}
