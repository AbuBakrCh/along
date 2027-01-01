import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { getPictureSource, type PictureCopy } from '@/server/operations';

/** What an image needs to load someone's picture, once it's known, or whether that failed. */
export function usePictureSource(pictureId: string | null, copy: PictureCopy) {
  const [found, setFound] = useState<{ source?: ImageSourcePropType; failed?: boolean }>({});

  useEffect(() => {
    if (!pictureId) return;
    let current = true;
    getPictureSource(pictureId, copy).then(
      (source) => {
        if (current) setFound({ source });
      },
      () => {
        if (current) setFound({ failed: true });
      },
    );
    return () => {
      current = false;
      setFound({});
    };
  }, [pictureId, copy]);

  return found;
}
