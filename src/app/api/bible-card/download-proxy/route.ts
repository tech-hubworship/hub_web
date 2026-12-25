import { getServerSession } from "next-auth";
import { authOptions } from "@src/lib/auth";
import { supabaseAdmin } from "@src/lib/supabase";
import { methodNotAllowed } from "@src/lib/api/response";
import { canSeeBibleCard } from "@src/lib/bibleCardConfig";
import { extractDriveFileId } from "@src/lib/bibleCardLinks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });
  }

  // 공개일 전에는 사전 테스트 역할만 이미지를 받을 수 있다
  if (!canSeeBibleCard((session.user as any)?.roles)) {
    return Response.json({ error: "말씀카드 공개 전입니다." }, { status: 403 });
  }

  const urlObj = new URL(req.url);
  const url = urlObj.searchParams.get("url");
  const filename = urlObj.searchParams.get("filename");
  const isViewMode = urlObj.searchParams.get("view") === "true";

  if (!url) {
    return Response.json({ error: "URL is required" }, { status: 400 });
  }

  // 구글 드라이브 파일 링크만 처리 (임의 주소를 서버가 대신 가져오지 않도록)
  const fileId = extractDriveFileId(url);
  if (!fileId) {
    return Response.json({ error: "구글 드라이브 파일 링크가 아닙니다." }, { status: 400 });
  }

  // 본인 신청에 등록된 파일만 받을 수 있다
  const { data: myApp } = await supabaseAdmin
    .from("bible_card_applications")
    .select("drive_link_1, drive_link_2")
    .eq("user_id", session.user.id)
    .maybeSingle();
  const myFileIds = [(myApp as any)?.drive_link_1, (myApp as any)?.drive_link_2].map(extractDriveFileId);
  if (!myFileIds.includes(fileId)) {
    return Response.json({ error: "본인의 말씀카드만 받을 수 있습니다." }, { status: 403 });
  }

  try {
    const urlAttempts = [
      `https://drive.google.com/uc?export=download&id=${fileId}`,
      `https://drive.google.com/uc?export=view&id=${fileId}`,
      `https://drive.google.com/thumbnail?id=${fileId}&sz=w2000`,
    ];

    let imageResponse: Response | null = null;
    let lastError: Error | null = null;

    for (const attemptUrl of urlAttempts) {
      try {
        imageResponse = await fetch(attemptUrl, {
          method: "GET",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
            Referer: "https://drive.google.com/",
          },
        });

        if (
          imageResponse.ok &&
          imageResponse.headers.get("content-type")?.startsWith("image/")
        ) {
          break;
        } else {
          imageResponse = null;
        }
      } catch (error) {
        lastError = error as Error;
        imageResponse = null;
      }
    }

    if (!imageResponse || !imageResponse.ok) {
      console.error("[Download Proxy] All attempts failed. Last error:", lastError);
      return Response.json({ error: "다운로드에 실패했습니다." }, { status: 500 });
    }

    const contentType = imageResponse.headers.get("content-type") || "image/jpeg";

    let extension = ".jpg";
    if (contentType.includes("png")) extension = ".png";
    else if (contentType.includes("webp")) extension = ".webp";
    else if (contentType.includes("gif")) extension = ".gif";

    let finalFilename: string;
    if (filename && filename.trim()) {
      const nameWithoutExt = filename.replace(/\.[^.]*$/, "");
      finalFilename = nameWithoutExt + extension;
    } else {
      finalFilename = `download${extension}`;
    }

    const headers = new Headers();
    headers.set("Content-Type", contentType);

    if (!isViewMode) {
      const encodedFilename = encodeURIComponent(finalFilename).replace(/['()]/g, escape as any);
      headers.set(
        "Content-Disposition",
        `attachment; filename*=UTF-8''${encodedFilename}`
      );
    } else {
      headers.set("Access-Control-Allow-Origin", "*");
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
    }

    const arrayBuffer = await imageResponse.arrayBuffer();
    return new Response(arrayBuffer, { status: 200, headers });
  } catch (error) {
    console.error("[Download Proxy] Error:", error);
    return Response.json({ error: "다운로드에 실패했습니다." }, { status: 500 });
  }
}

export async function POST() {
  return methodNotAllowed(["GET"]);
}

