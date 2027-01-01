import Svg, { Path } from 'react-native-svg';
import { categoryColors, type Category } from '@/theme';

/** The kite that stands for a Category. Decorative: always show the name too. */
export function Kite({ category, size = 22 }: { category: Category; size?: number }) {
  const color = categoryColors[category];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d="M12 1 22 11 12 21 2 11z" fill={color} />
      <Path d="M12 1v20L2 11z" fill="#fff" opacity={0.28} />
      <Path d="m12 21-3 3h6z" fill={color} />
    </Svg>
  );
}
