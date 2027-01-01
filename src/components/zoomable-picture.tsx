import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { usePictureSource } from '@/components/use-picture-source';
import { ErrorText, Note } from '@/components/text';

const closest = 4;
const doubleTapped = 2.5;

type ZoomablePictureProps = { firstName: string; pictureId: string };

/**
 * Someone's full-size picture, filling the space it's given. Pinch or double-tap to zoom,
 * and drag to move around. Only for people the server lets open it.
 */
export function ZoomablePicture({ firstName, pictureId }: ZoomablePictureProps) {
  const { source, failed } = usePictureSource(pictureId, 'full');
  const [shown, setShown] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  /** Zooms and moves it, no further than its edges. */
  function place(toScale: number, toX: number, toY: number) {
    'worklet';
    const zoom = Math.min(Math.max(toScale, 1), closest);
    const mostX = (width.get() * (zoom - 1)) / 2;
    const mostY = (height.get() * (zoom - 1)) / 2;
    return {
      scale: zoom,
      x: Math.min(Math.max(toX, -mostX), mostX),
      y: Math.min(Math.max(toY, -mostY), mostY),
    };
  }

  function move(to: { scale: number; x: number; y: number }) {
    'worklet';
    scale.set(to.scale);
    x.set(to.x);
    y.set(to.y);
  }

  const pinch = usePinchGesture({
    onUpdate: ({ scaleChange }) => {
      'worklet';
      // Keeps whatever is in the middle there.
      move(place(scale.get() * scaleChange, x.get() * scaleChange, y.get() * scaleChange));
    },
  });
  const pan = usePanGesture({
    onUpdate: ({ changeX, changeY }) => {
      'worklet';
      move(place(scale.get(), x.get() + changeX, y.get() + changeY));
    },
  });
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: () => {
      'worklet';
      scale.set(withTiming(scale.get() > 1 ? 1 : doubleTapped));
      x.set(withTiming(0));
      y.set(withTiming(0));
    },
  });
  const gestures = useSimultaneousGestures(pinch, pan, doubleTap);

  const placed = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  if (failed || shown === 'failed') {
    return <ErrorText>This picture couldn’t be loaded. Go back and try again.</ErrorText>;
  }
  return (
    // Nothing above this sets gestures up.
    <GestureHandlerRootView style={styles.frame}>
      {shown === 'loading' && <Note style={styles.loading}>Loading…</Note>}
      <GestureDetector gesture={gestures}>
        <View
          style={styles.fill}
          onLayout={({ nativeEvent: { layout } }) => {
            width.set(layout.width);
            height.set(layout.height);
          }}>
          {source && (
            <Animated.Image
              role="img"
              aria-label={`${firstName}’s full picture`}
              source={source}
              resizeMode="contain"
              onLoad={() => setShown('loaded')}
              onError={() => setShown('failed')}
              style={[styles.fill, placed]}
            />
          )}
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  loading: { position: 'absolute', alignSelf: 'center' },
});
