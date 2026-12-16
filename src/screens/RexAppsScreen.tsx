import React from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Alert, Image as RNImage } from 'react-native';
import { rexIcons } from '../lib/rex-icons.generated';
import { SafeAreaView } from '../lib/window-controls';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/types';
import {
  ArrowLeft, Mail, Phone, KeyRound, Shield, FileText, PenLine, File, ScanSearch, Folder, UserCircle, MessageSquare,
  Smartphone, MapPin, Car, Heart, Bed, FlaskConical, Truck, Image, Eraser, Package, Layers, Building,
  type AppIcon,
} from '../components/icons';
import { spacing, typography, radius, type ThemePalette } from '../theme/tokens';
import { useColors } from '../theme/colors';
import { useLocaleStore } from '../stores/locale-store';
import { useBackWhileFocused } from '../lib/use-back-while-focused';
import {
  cellState, rexAppsDirectory, sectionViews, tapAction, type RexCell, type RexSection, type RexTapContext,
} from '../lib/rex-apps';
import { loadTapContext, openStorePage, runAction } from '../lib/rex-apps-native';

type Props = NativeStackScreenProps<RootStackParamList, 'RexApps'>;

// The common icon set is named by the directory's `icon`; until the shared set is bundled, each name maps to the
// closest glyph this app already has. An unknown name falls back to a package.
const ICONS: Record<string, AppIcon> = {
  portal: Smartphone, mail: Mail, vault: KeyRound, phone: Phone, ptt: MessageSquare, vpn: Shield, fax: FileText,
  tapsign: PenLine, viewer: File, scanner: ScanSearch, files: Folder, badge: UserCircle, primo: Building,
  orude: Building, gis: Layers, driver: Car, medical: Heart, pet: Heart, onsen: Bed, hydrogen: FlaskConical,
  michinoeki: Truck, photousb: Image, cleaner: Eraser,
};

const EMPTY_CTX: RexTapContext = { ownPackage: '', installed: new Set(), inWorkProfile: false };

export default function RexAppsScreen({ navigation }: Props) {
  const c = useColors();
  const styles = React.useMemo(() => makeStyles(c), [c]);
  const t = useLocaleStore((s) => s.t);
  const [ctx, setCtx] = React.useState<RexTapContext>(EMPTY_CTX);
  // The category whose smaller grid is open; null is the top grid.
  const [group, setGroup] = React.useState<RexCell | null>(null);
  const views = React.useMemo(() => sectionViews(), []);
  const sectionOf = React.useCallback((id?: string): RexSection | undefined => rexAppsDirectory.sections.find((s) => s.id === id), []);

  React.useEffect(() => {
    let live = true;
    void loadTapContext().then((next) => { if (live) setCtx(next); });
    return () => { live = false; };
  }, []);

  const goBack = React.useCallback(() => {
    if (group) setGroup(null);
    else navigation.goBack();
  }, [group, navigation]);
  // Back closes an open sub-grid first; otherwise it leaves the screen as usual.
  useBackWhileFocused(group !== null, goBack);

  const press = async (cell: RexCell, sectionId?: string) => {
    if (cell.row.kind === 'group') { setGroup(cell); return; }
    const action = tapAction(cell.row, sectionOf(sectionId), ctx);
    const result = await runAction(action);
    if (result === 'portal-missing') {
      Alert.alert(t('rex_apps.portal_missing_title', 'Company apps are not available'), t('rex_apps.portal_missing', 'Portal is not installed in this profile.'));
    } else if (result === 'open-failed') {
      Alert.alert(cell.row.name, t('rex_apps.open_failed', 'This app could not be opened.'));
    } else if (result === 'store-failed') {
      Alert.alert(t('rex_apps.store_failed_title', 'Cannot open the store'), t('rex_apps.store_failed', 'The store could not be opened on this device.'));
    } else if (result === 'confirm-store' && action.type === 'store-confirm') {
      Alert.alert(
        cell.row.name,
        t('rex_apps.work_profile_missing', 'This profile does not have it. If it is installed on your personal side, open it from the personal home screen. To install it here, open the store.'),
        [
          { text: t('rex_apps.close', 'Close'), style: 'cancel' },
          {
            text: t('rex_apps.open_store', 'Open the store'),
            onPress: () => { void openStorePage(action.package).then((ok) => { if (!ok) Alert.alert(t('rex_apps.store_failed_title', 'Cannot open the store'), t('rex_apps.work_store_blocked', 'This company device cannot install it.')); }); },
          },
        ],
      );
    }
  };

  const renderCell = (cell: RexCell, sectionId: string | undefined) => {
    const state = cellState(cell, ctx);
    const Icon = ICONS[cell.row.icon] ?? Package;
    const faded = state === 'missing' || state === 'self';
    const caption = state === 'self'
      ? t('rex_apps.current', 'Open now')
      : state === 'missing' ? t('rex_apps.install', 'Install') : null;
    return (
      <Pressable
        key={cell.row.id}
        testID={`rex-app-${cell.row.id}`}
        onPress={() => { void press(cell, sectionId); }}
        disabled={state === 'self'}
        style={styles.cell}
        accessibilityRole="button"
        accessibilityState={{ disabled: state === 'self' }}
        accessibilityLabel={caption ? `${cell.row.name}, ${caption}` : cell.row.name}
      >
        <View style={[styles.cellIcon, faded && styles.faded]}>
          {rexIcons[cell.row.id]
            ? <RNImage source={rexIcons[cell.row.id]} style={styles.cellImage} accessibilityIgnoresInvertColors />
            : <Icon size={28} color={c.text} />}
        </View>
        <Text style={[styles.cellName, faded && styles.fadedText]} numberOfLines={2}>{cell.row.name}</Text>
        {caption ? <Text style={styles.cellCaption} numberOfLines={1}>{caption}</Text> : null}
      </Pressable>
    );
  };

  const grid = (cells: RexCell[], sectionId: string | undefined) => (
    <View style={styles.grid}>{cells.map((cell) => renderCell(cell, sectionId))}</View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={goBack} style={styles.back} hitSlop={6} accessibilityRole="button" accessibilityLabel={t('common.back', 'Back')}>
          <ArrowLeft size={22} color={c.text} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>{group ? group.row.name : t('rex_apps.title', 'RE-X apps')}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {group ? grid(group.children ?? [], 'rex-other') : views.map((view) => (
          <View key={view.section.id} style={styles.section}>
            <Text style={styles.sectionTitle}>{view.section.title}</Text>
            {grid(view.cells, view.section.id)}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (c: ThemePalette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  header: { flexDirection: 'row', alignItems: 'center', height: 56, paddingHorizontal: spacing.sm },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  title: { ...typography.h3, color: c.text, flex: 1, marginLeft: spacing.xs },
  body: { padding: spacing.md, paddingBottom: spacing.xl },
  section: { marginBottom: spacing.lg },
  sectionTitle: { ...typography.bodySemibold, color: c.textMuted, marginBottom: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '33.333%', alignItems: 'center', paddingVertical: spacing.sm, paddingHorizontal: spacing.xs },
  cellIcon: { width: 56, height: 56, borderRadius: radius.lg, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' },
  cellImage: { width: 56, height: 56, borderRadius: radius.lg },
  faded: { opacity: 0.45 },
  cellName: { ...typography.body, color: c.text, textAlign: 'center', marginTop: spacing.xs },
  fadedText: { opacity: 0.6 },
  cellCaption: { ...typography.caption, color: c.textMuted, marginTop: 2 },
});
