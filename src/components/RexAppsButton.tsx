import React from 'react';
import { Pressable } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import { useColors } from '../theme/colors';
import { useLocaleStore } from '../stores/locale-store';
import { rexAppsAvailable } from '../lib/rex-apps-native';

/**
 * The 3x3 grid of nine squares, the same icon in every RE-X app (spec design/rex-app-links.md §1). 24dp icon in
 * a 48dp target; the colour is the bar's foreground.
 */
export function RexAppsGridIcon({ size = 24, color }: { size?: number; color: string }) {
  const cells: React.ReactNode[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      cells.push(<Rect key={`${row}${col}`} x={3 + col * 6} y={3 + row * 6} width={4} height={4} rx={1} fill={color} />);
    }
  }
  return <Svg width={size} height={size} viewBox="0 0 24 24">{cells}</Svg>;
}

/** The entry at the right end of the main top bar. It opens the full-screen RE-X apps grid. */
export default function RexAppsButton() {
  const c = useColors();
  const t = useLocaleStore((s) => s.t);
  const navigation = useNavigation<{ navigate: (name: 'RexApps') => void }>();
  if (!rexAppsAvailable) return null;
  return (
    <Pressable
      testID="rex-apps-button"
      onPress={() => navigation.navigate('RexApps')}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={t('rex_apps.button', 'Apps')}
    >
      <RexAppsGridIcon color={c.text} />
    </Pressable>
  );
}
