import { useEffect } from 'react';

/** Sets the browser tab title for the current page. */
export function useDocumentTitle(title: string | null): void {
  useEffect(() => {
    document.title = title ? `${title} · MelodyPath` : 'MelodyPath – learn piano at your own pace';
  }, [title]);
}
