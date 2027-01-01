import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { getPictureSource, type PictureCopy } from '@/server/operations';
import { categories, categoryColors, colors, fonts } from '@/theme';

type PersonPictureProps = {
  firstName: string;
  /** Null if they have no picture, or the server won't show it to this person. */
  pictureId: string | null;
  size: number;
  copy?: PictureCopy;
};

/** Someone's picture, or their coloured initial while there is none to show. */
export function PersonPicture({ firstName, pictureId, size, copy = 'small' }: PersonPictureProps) {
  const [source, setSource] = useState<ImageSourcePropType>();

  useEffect(() => {
    if (!pictureId) return;
    let current = true;
    getPictureSource(pictureId, copy).then(
      (found) => {
        if (current) setSource(found);
      },
      () => {}, // The initial stays.
    );
    return () => {
      current = false;
      setSource(undefined);
    };
  }, [pictureId, copy]);

  const initial = [...firstName][0] ?? '?';
  const color = categoryColors[categories[initial.codePointAt(0)! % categories.length]];
  return (
    <View
      role="img"
      aria-label={pictureId ? `${firstName}’s picture` : `${firstName}, no picture`}
      style={[styles.circle, { width: size, height: size, backgroundColor: color }]}>
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial.toUpperCase()}</Text>
      {source && <Image source={source} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    borderRadius: 999,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: { fontFamily: fonts.heading, color: colors.card },
});
