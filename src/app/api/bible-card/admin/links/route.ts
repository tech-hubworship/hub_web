import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";
import { DRIVE_LINK_RULE, extractDriveFileId } from "@src/lib/bibleCardLinks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!(session?.user as any)?.isAdmin) {
      return Response.json({ error: "권한이 없습니다." }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    const { applicationId, drive_link_1, drive_link_2 } = body ?? {};

    if (!applicationId) {
      return Response.json({ error: "신청 ID가 필요합니다." }, { status: 400 });
    }

    const link1 = typeof drive_link_1 === "string" ? drive_link_1.trim() : "";
    const link2 = typeof drive_link_2 === "string" ? drive_link_2.trim() : "";
    if (!link1 && !link2) {
      // 링크 없이 전달완료가 되면 신청자 다운로드 화면에 받을 파일이 없다.
      return Response.json({ error: "링크를 하나 이상 입력해주세요." }, { status: 400 });
    }
    const badLinks = [
      link1 && !extractDriveFileId(link1) ? "링크 1" : null,
      link2 && !extractDriveFileId(link2) ? "링크 2" : null,
    ].filter(Boolean);
    if (badLinks.length > 0) {
      return Response.json(
        { error: `${badLinks.join(", ")}이(가) 구글 드라이브 파일 링크가 아닙니다.\n${DRIVE_LINK_RULE}` },
        { status: 400 }
      );
    }

    const { data: updated, error } = await supabaseAdmin
      .from("bible_card_applications")
      .update({
        drive_link_1: link1 || null,
        drive_link_2: link2 || null,
        links_added_at: new Date().toISOString(),
        status: "delivered",
      })
      .eq("id", applicationId)
      .in("status", ["completed", "delivered"])
      .select("id");

    if (error) {
      console.error("Error updating links:", error);
      return Response.json({ error: "링크 저장 중 오류가 발생했습니다." }, { status: 500 });
    }

    if (!updated || updated.length === 0) {
      return Response.json(
        { error: "작성완료 또는 전달완료 상태인 신청에만 링크를 등록할 수 있습니다." },
        { status: 400 }
      );
    }

    return Response.json({ message: "링크가 저장되었습니다." }, { status: 200 });
  } catch (error) {
    console.error("Error in links API:", error);
    return Response.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}

export async function GET() {
  return methodNotAllowed(["PUT"]);
}

