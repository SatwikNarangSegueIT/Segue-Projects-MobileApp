import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useColorScheme,
  type TextInputProps,
} from 'react-native';

export type IconName = ComponentProps<typeof Ionicons>['name'];
const light = {
  bg: '#f1f5fa', surface: '#ffffff', ink: '#132d48', muted: '#52677d', line: '#d9e3ed',
  brand: '#075cb8', soft: '#e4efff', hero: '#102f50', heroTint: '#20466d', onHero: '#e0eeff',
  danger: '#ad243b', dangerSoft: '#ffe6eb', green: '#076746',
};
const dark: typeof light = {
  bg: '#0b1724', surface: '#142536', ink: '#e9f3ff', muted: '#a8bad0', line: '#2c4156',
  brand: '#8cc2ff', soft: '#1d3651', hero: '#163658', heroTint: '#244a72', onHero: '#e0eeff',
  danger: '#ff9aab', dangerSoft: '#452331', green: '#6bd9ac',
};
export const usePalette = () => useColorScheme() === 'dark' ? dark : light;

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const p = usePalette();
  return <Ionicons name={name} size={size} color={color ?? p.brand} />;
}

export function IconButton({ name, label, onPress }: { name: IconName; label: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? p.soft : p.surface, borderColor: p.line }]}>
      <Icon name={name} />
    </Pressable>
  );
}

export function Button({ label, icon, onPress, disabled, primary, danger, testID }: {
  label: string; icon?: IconName; onPress: () => void; disabled?: boolean; primary?: boolean; danger?: boolean; testID?: string;
}) {
  const p = usePalette();
  const color = primary ? p.surface : danger ? p.danger : p.brand;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.button, {
        backgroundColor: primary ? p.brand : danger ? p.dangerSoft : p.soft,
        opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
      }]}>
      {icon && <Icon name={icon} size={17} color={color} />}
      <Text style={[styles.action, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Heading({ children, action }: PropsWithChildren<{ action?: ReactNode }>) {
  const p = usePalette();
  return <View style={styles.heading}><Text accessibilityRole="header" style={[styles.headingText, { color: p.ink }]}>{children}</Text>{action}</View>;
}

export function Card({ children }: PropsWithChildren) {
  const p = usePalette();
  return <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.line }]}>{children}</View>;
}

export function Row({ title, subtitle, icon, indicator, onPress, trailing, testID }: {
  title: string; subtitle?: string; icon?: IconName; indicator?: string | null; onPress?: () => void; trailing?: ReactNode; testID?: string;
}) {
  const p = usePalette();
  const content = <>
    {icon && <View style={[styles.rowIcon, { backgroundColor: p.soft }]}><Icon name={icon} /></View>}
    {indicator && <View style={[styles.dot, { backgroundColor: indicator }]} />}
    <View style={styles.fill}>
      <Text style={[styles.rowTitle, { color: p.ink }]}>{title}</Text>
      {!!subtitle && <Text style={[styles.body, { color: p.muted }]}>{subtitle}</Text>}
    </View>
    {trailing ?? (onPress && <Icon name="chevron-forward" color={p.muted} size={16} />)}
  </>;
  const rowStyle = [styles.row, { borderBottomColor: p.line }];
  return onPress
    ? <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: p.soft }]}>{content}</Pressable>
    : <View testID={testID} style={rowStyle}>{content}</View>;
}

export function Info({ text, error, retry }: { text: string; error?: boolean; retry?: () => void }) {
  const p = usePalette();
  return (
    <View style={[styles.info, { backgroundColor: error ? p.dangerSoft : p.surface, borderColor: p.line }]}>
      <Text accessibilityLiveRegion="polite" style={[styles.body, { color: error ? p.danger : p.muted }]}>{text}</Text>
      {!!retry && <Button label="Retry" onPress={retry} />}
    </View>
  );
}

export function Loading() {
  const p = usePalette();
  return <ActivityIndicator accessibilityLabel="Loading" style={styles.loading} color={p.brand} />;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const p = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[styles.action, { color: p.ink }]}>{label}</Text>
      <TextInput {...props} accessibilityLabel={label} placeholderTextColor={p.muted}
        style={[styles.input, { color: p.ink, backgroundColor: p.surface, borderColor: p.line }, props.multiline && styles.multiline]} />
    </View>
  );
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { gap: 16, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 24, width: '100%', maxWidth: 850, alignSelf: 'center' },
  section: { gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headingText: { fontSize: 20, fontWeight: '800', flexShrink: 1 },
  body: { fontSize: 14, lineHeight: 21 },
  action: { fontSize: 14, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 13, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dot: { height: 9, width: 9, borderRadius: 5 },
  buttons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  button: { minHeight: 44, flexDirection: 'row', paddingHorizontal: 13, paddingVertical: 8, justifyContent: 'center', alignItems: 'center', gap: 6, borderRadius: 13 },
  iconButton: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1 },
  info: { padding: 16, gap: 10, alignItems: 'flex-start', borderWidth: 1, borderRadius: 16 },
  loading: { padding: 22 },
  field: { gap: 5 },
  input: { minHeight: 46, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
});
