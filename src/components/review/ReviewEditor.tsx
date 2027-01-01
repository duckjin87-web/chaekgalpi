import { useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { useLibraryStore } from "../../store/useLibraryStore";
import RatingStars from "./RatingStars";
import QuoteList from "./QuoteList";
import PromptsCard from "./PromptsCard";
import PhotoLightbox from "../common/PhotoLightbox";
import { fileToCompressedDataUrl } from "../../lib/compressImage";
import { notify } from "../../store/useUndoStore";

interface ReviewEditorProps {
  bookId: string;
}

export default function ReviewEditor({ bookId }: ReviewEditorProps) {
  const review = useLibraryStore((s) => s.getReview(bookId));
  const upsertReview = useLibraryStore((s) => s.upsertReview);
  const book = useLibraryStore((s) => s.books.find((b) => b.id === bookId));
  const [showPreview, setShowPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const content = review?.content ?? "";
  const rating = review?.rating ?? 0;
  const photoUrl = review?.photoUrl;
  const quotes = review?.quotes ?? [];

  async function handleFile(file: File) {
    setUploading(true);
    try {
      const url = await fileToCompressedDataUrl(file);
      upsertReview(bookId, { photoUrl: url });
    } catch {
      notify("이미지를 불러오지 못했어요.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3">
      {/* 서평 생각거리 — 저장 후에도 새 질문 받기 · 고치기 · 되돌리기 */}
      {book && <PromptsCard book={book} />}

      {/* 별점 */}
      <div className="paper-card flex items-center justify-between p-4">
        <h3 className="card-title">별점</h3>
        <RatingStars value={rating} onChange={(value) => upsertReview(bookId, { rating: value })} />
      </div>

      {/* 독후감 본문 */}
      <div className="paper-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="card-title">독후감</h3>
          <button
            onClick={() => setShowPreview((p) => !p)}
            className="btn btn-sm btn-secondary"
          >
            {showPreview ? "편집하기" : "미리보기"}
          </button>
        </div>
        {showPreview ? (
          <div className="prose prose-sm field mt-2 min-h-[200px] max-w-none">
            <ReactMarkdown>{content || "*아직 작성한 내용이 없어요.*"}</ReactMarkdown>
          </div>
        ) : (
          <textarea
            className="field mt-2 w-full resize-y leading-relaxed"
            rows={12}
            value={content}
            onChange={(e) => upsertReview(bookId, { content: e.target.value })}
            placeholder="읽고 난 생각을 자유롭게 적어 보세요."
          />
        )}
      </div>

      {/* 사진 첨부 (독후감 대표 사진) */}
      <div className="paper-card p-4">
        <div className="flex items-center justify-between">
          <h3 className="card-title">대표 사진</h3>
          <div className="flex items-center gap-2">
            {uploading && <span className="text-xs text-stone-500">이미지 처리 중…</span>}
            <button
              onClick={() => fileRef.current?.click()}
              className="btn btn-sm btn-secondary"
            >
              {photoUrl ? "사진 교체" : "사진 추가"}
            </button>
            {photoUrl && (
              <button
                onClick={() => upsertReview(bookId, { photoUrl: undefined })}
                className="btn btn-sm btn-text text-red-600"
              >
                제거
              </button>
            )}
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = "";
          }}
        />
        {photoUrl && (
          <img
            src={photoUrl}
            alt="독후감 첨부 사진"
            className="mt-2 max-h-72 w-full cursor-zoom-in rounded-[var(--r-ctl)] border border-stone-200 object-contain"
            onClick={() => setLightbox(photoUrl)}
          />
        )}
      </div>

      {/* 구절·하이라이트 (독후감에 포함) */}
      <div className="paper-card p-4">
        <QuoteList
          quotes={quotes}
          onChange={(next) => upsertReview(bookId, { quotes: next })}
          onRestore={(q) => {
            const now = useLibraryStore.getState().getReview(bookId)?.quotes ?? [];
            if (now.some((x) => x.id === q.id)) return;
            upsertReview(bookId, { quotes: [...now, q].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
          }}
        />
      </div>

      {lightbox && <PhotoLightbox src={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  );
}
