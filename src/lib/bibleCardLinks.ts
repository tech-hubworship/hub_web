// 말씀카드 이미지 링크 규칙
// 신청자 다운로드(/api/bible-card/download-proxy)는 구글 드라이브 '파일' ID로 이미지를 가져오므로,
// 등록 단계(개별 저장·엑셀 업로드)에서 파일 ID를 뽑을 수 있는 링크만 받는다.

const DRIVE_HOSTS = ['drive.google.com', 'docs.google.com'];
const FILE_ID = /^[a-zA-Z0-9_-]{10,}$/;

/** 구글 드라이브 파일 링크에서 파일 ID 추출. 폴더 링크·다른 사이트·형식 오류면 null */
export function extractDriveFileId(link: string | null | undefined): string | null {
  if (!link) return null;
  let url: URL;
  try {
    url = new URL(String(link).trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !DRIVE_HOSTS.includes(url.hostname)) return null;

  // 파일 링크만: https://drive.google.com/file/d/<ID>/view?usp=sharing
  // (폴더 /drive/folders/…, 문서·시트·슬라이드 /document/d/… 등은 이미지가 아니므로 받지 않는다)
  const byPath = url.pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (byPath) return FILE_ID.test(byPath[1]) ? byPath[1] : null;

  // https://drive.google.com/open?id=<ID>, https://drive.google.com/uc?id=<ID>
  if (url.pathname === '/open' || url.pathname === '/uc') {
    const byQuery = url.searchParams.get('id');
    return byQuery && FILE_ID.test(byQuery) ? byQuery : null;
  }
  return null;
}

export const DRIVE_LINK_RULE =
  "구글 드라이브 '파일' 링크(drive.google.com/file/d/…)만 등록할 수 있습니다. 폴더 링크는 안 되고, 공유는 '링크가 있는 모든 사용자'로 설정해야 합니다.";
