export type BookStatus = "읽고싶음" | "읽는중" | "완독";

export interface ReadingPrompts {
  /** 책의 서평·비평에서 자주 논의되는 쟁점 기반 질문 3가지 */
  questions: string[];
  /** (구버전 호환) 깊이 생각해볼 핵심 주제 */
  coreTheme?: string;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  coverUrl?: string;
  /** YES24 책등(SIDE) 이미지 URL — 없으면 색상 책등으로 대체 */
  spineUrl?: string;
  /** 책등 자동 조회를 이미 시도했는지 (없는 책 반복 조회 방지) */
  spineChecked?: boolean;
  /** 책등 조회 로직 버전 — 올라가면 기존 결과를 무효화하고 재조회 */
  spineV?: number;
  /** 책등 조회가 통신 실패한 시각(ms) — 하루 동안은 다시 묻지 않음 */
  spineFailAt?: number;
  /** 빠진 출판사 등 책 정보를 자동으로 채우려고 이미 조회했는지 */
  metaChecked?: boolean;
  /** 제목만 저장한 뒤 책 정보 자동 채우기를 아직 못 한 상태 (통신 실패 → 다음에 다시) */
  enrichPending?: boolean;
  /** 제목만으로는 어느 책인지 애매할 때의 후보 — '이 책이 맞나요?'에서 고른다 */
  matchCandidates?: BookCandidate[];
  pageCount?: number;
  currentPage?: number;
  isbn?: string;
  publisher?: string;
  publishedDate?: string;
  description?: string;
  bookType?: string;
  toc?: string[];
  status: BookStatus;
  rating?: number;
  startDate?: string;
  finishDate?: string;
  tags: string[];
  createdAt: string;
  /** 책 추가 시 제안되는 몰입형 독서 생각거리 */
  readingPrompts?: ReadingPrompts;
  /** 생각거리 질문별 간략 답변(질문과 같은 순서) */
  promptAnswers?: string[];
  /** 바꾸기 전 질문 묶음과 그때의 답변 (되돌리기용) */
  promptHistory?: { questions: string[]; answers?: string[]; at: string }[];
  /** 독서 기록(타이머·페이지) — 북모리에서 가져온 기록 등 */
  sessions?: ReadingSession[];
  /** 가져온 출처 (중복 가져오기 방지) */
  importedFrom?: string;
}

export interface ReadingSession {
  /** 읽기 시작 시각 (ISO) */
  start: string;
  /** 읽은 시간(초) */
  sec?: number;
  /** 기록 시점의 페이지(전자책은 %) */
  page?: number;
  /** 한 줄 메모 */
  memo?: string;
}

export interface BookCandidate {
  title: string;
  author: string;
  coverUrl?: string;
  isbn?: string;
  publisher?: string;
  publishedDate?: string;
  pageCount?: number;
}

export interface NodeAttachment {
  id: string;
  url: string;
  name: string;
}

export type NodeLevel = "title" | "major" | "medium" | "minor";

export type MindNodeKind = "bookmark" | "memo";

export interface MindMapNodeData extends Record<string, unknown> {
  text: string;
  color: string;
  memo: string;
  attachments: NodeAttachment[];
  /** 대/중/소 주제 구분 (bookmark 노드) */
  level?: NodeLevel;
  /** 포스트잇 메모 폰트 크기(px) */
  fontSize?: number;
  /** 포스트잇 메모 투명도 (0~1) */
  opacity?: number;
  /** 새로 만든 노드는 바로 편집(타이핑) 상태로 시작 */
  autoEdit?: boolean;
  /** 인상 깊은 문장에 곁들일 사진 (data URL) */
  photoUrl?: string;
  /** 가지 접기 — 하위 노드를 숨긴다 */
  collapsed?: boolean;
  /** 마커(⭐ ❗ 등) — 글 앞에 붙는 표시 */
  marker?: string;
  /** 중요 표시 — 밝은 바탕 + 빨간 테두리 */
  important?: boolean;
  /** 중요 표시 전의 색 (해제하면 되돌린다) */
  prevColor?: string;
  /** 크기를 손으로 조절했는지 — 아니면 글에 맞춰 자동으로 커진다 */
  manualSize?: boolean;
  /** 높이도 손으로 정했는지 (일반 노드) */
  manualHeight?: boolean;
}

export interface MindMapNode {
  id: string;
  type?: MindNodeKind;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  data: MindMapNodeData;
}

export interface MindMapEdge {
  id: string;
  source: string;
  target: string;
}

export interface MindMap {
  id: string;
  bookId: string;
  title: string;
  nodes: MindMapNode[];
  edges: MindMapEdge[];
  updatedAt: string;
  /** 마인드맵 배치/노드 모양 프리셋 id */
  layoutPreset?: string;
}

export type QuoteColor = "yellow" | "blue" | "pink" | "green" | "cream";

export interface Quote {
  id: string;
  bookId?: string;
  text: string;
  page?: string;
  color: QuoteColor;
  photoUrl?: string;
  createdAt: string;
}

export interface Review {
  id: string;
  bookId: string;
  content: string;
  rating: number;
  photoUrl?: string;
  quotes: Quote[];
  updatedAt: string;
}
