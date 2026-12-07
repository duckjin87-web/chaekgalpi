/**
 * 책등 이미지 중계: /api/spine-image?no=<YES24 상품번호>
 *
 * 책등 이미지는 한 번 정해지면 바뀌지 않는 자료라서, 우리 주소로 받아
 * 1년짜리 캐시(브라우저 · Vercel CDN · 앱 서비스워커)에 저장해 두고 다시 쓰게 한다.
 * 상품번호(숫자)만 받으므로 임의 주소를 대신 받아 주는 통로가 되지 않는다.
 */
export default async function handler(req: any, res: any) {
  const no = String(req.query?.no ?? "");
  const size = req.query?.size === "L" ? "L" : "XL";
  if (!/^\d{4,12}$/.test(no)) {
    res.status(400).json({ error: "no 는 YES24 상품번호(숫자)여야 합니다." });
    return;
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 9000);
  try {
    const r = await fetch(`https://image.yes24.com/goods/${no}/SIDE/${size}`, {
      signal: ctrl.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
        Accept: "image/avif,image/webp,image/*,*/*;q=0.8",
      },
    });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !type.startsWith("image/")) {
      // 없는 책등은 잠깐만 기억 (나중에 생길 수도 있음)
      res.setHeader("Cache-Control", "public, max-age=600, s-maxage=3600");
      res.status(404).end();
      return;
    }
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Length", String(buf.length));
    res.setHeader("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
    res.status(200).send(buf);
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).end();
  } finally {
    clearTimeout(t);
  }
}
