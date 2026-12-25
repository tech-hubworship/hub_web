import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";
import { extractDriveFileId } from "@src/lib/bibleCardLinks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// 수백 건을 묶음으로 차례대로 저장하므로 기본 실행 시간보다 넉넉히 둔다
export const maxDuration = 60;

interface UpdateLink {
  id: number;
  drive_link: string;
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "관리자 권한이 필요합니다." }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const data: UpdateLink[] = body?.data;

    if (!data || !Array.isArray(data) || data.length === 0) {
      return Response.json({ error: "업데이트할 데이터가 없습니다." }, { status: 400 });
    }

    const updateOne = async (item: UpdateLink) => {
      const link = String(item.drive_link ?? "").trim();
      if (!link) {
        return { id: item.id, success: false, error: "링크가 비어 있습니다." };
      }
      if (!extractDriveFileId(link)) {
        return { id: item.id, success: false, error: "구글 드라이브 파일 링크가 아닙니다." };
      }

      const { data: updated, error } = await supabaseAdmin
        .from("bible_card_applications")
        .update({
          drive_link_1: link,
          links_added_at: new Date().toISOString(),
          status: "delivered",
        })
        .eq("id", item.id)
        .in("status", ["completed", "delivered"])
        .select("id");

      if (error) {
        console.error(`Error updating application ${item.id}:`, error);
        return { id: item.id, success: false, error: (error as any).message };
      }

      if (!updated || updated.length === 0) {
        return { id: item.id, success: false, error: "작성완료 상태가 아닙니다." };
      }

      return { id: item.id, success: true };
    };

    // 수백 건을 한꺼번에 보내면 시간 초과·일부 실패가 나므로 묶음 단위로 차례대로 저장한다.
    const CHUNK_SIZE = 25;
    const results: { id: number; success: boolean; error?: string }[] = [];
    for (let i = 0; i < data.length; i += CHUNK_SIZE) {
      results.push(...(await Promise.all(data.slice(i, i + CHUNK_SIZE).map(updateOne))));
    }
    const successCount = results.filter((r) => r.success).length;
    const failureCount = results.filter((r) => !r.success).length;
    const failures = results.filter((r) => !r.success);

    return Response.json(
      { success: true, total: data.length, successCount, failureCount, failures },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Error in update-links-from-excel API:", error);
    return Response.json({ error: error?.message || "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function GET() {
  return methodNotAllowed(["POST"]);
}

