import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 배정됨 + 말씀 입력된 신청들을 일괄 작성완료(completed) 상태로 변경
 */
export async function PUT() {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    // 조회 후 id 목록으로 갱신하면 1000건 조회 제한·긴 URL 문제가 생기므로 조건으로 바로 갱신한다.
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("bible_card_applications")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("status", "assigned")
      .not("bible_verse", "is", null)
      .neq("bible_verse", "")
      .select("id");

    if (updateError) {
      console.error("Error bulk updating:", updateError);
      return Response.json({ error: "일괄 처리 중 오류가 발생했습니다." }, { status: 500 });
    }

    const updatedCount = updated?.length ?? 0;
    if (updatedCount === 0) {
      return Response.json(
        { message: "작성완료 처리할 신청이 없습니다. (배정됨 + 말씀 입력된 건이 없음)", updatedCount: 0 },
        { status: 200 }
      );
    }

    return Response.json(
      {
        message: `${updatedCount}건이 작성완료 상태로 변경되었습니다.\n이제 CSV 다운로드로 디자인팀에 전달할 수 있습니다.`,
        updatedCount,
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
