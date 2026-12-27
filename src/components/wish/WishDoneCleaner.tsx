import { useEffect } from "react";
import { snapshotBooks, useLibraryStore } from "../../store/useLibraryStore";
import { useUndoStore } from "../../store/useUndoStore";
import { wishDoneTwins } from "../../lib/bookDup";

const KEEP = "chaekgalpi-wish-keep";
function readKeep(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEEP) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/** 완독한 책이 '읽고 싶은 책'에도 남아 있으면 저절로 뺀다 (되돌리면 그 책은 다시 빼지 않음) */
export default function WishDoneCleaner() {
  const books = useLibraryStore((s) => s.books);
  useEffect(() => {
    const keep = readKeep();
    const victims = wishDoneTwins(books).filter((b) => !keep.has(b.id));
    if (!victims.length) return;
    const ids = victims.map((b) => b.id);
    const snaps = snapshotBooks(ids);
    const { removeBook, restoreBooks } = useLibraryStore.getState();
    ids.forEach((id) => removeBook(id));
    useUndoStore.getState().show(
      victims.length === 1 ? `완독한 “${victims[0].title}”을(를) 읽고 싶은 책에서 뺐어요` : `완독한 책 ${victims.length}권을 읽고 싶은 책에서 뺐어요`,
      () => {
        try {
          localStorage.setItem(KEEP, JSON.stringify([...readKeep(), ...ids]));
        } catch {
          /* 무시 */
        }
        restoreBooks(snaps);
      }
    );
  }, [books]);
  return null;
}
