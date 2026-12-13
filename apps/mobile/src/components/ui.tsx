import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Couleurs : thème sombre, lisible en salle et économe en batterie. */
export const colors = {
  background: '#0b1120',
  card: '#111a2e',
  cardBorder: '#1f2a44',
  text: '#f1f5f9',
  muted: '#94a3b8',
  primary: '#f59e0b',
  primaryText: '#111827',
  red: '#b91c1c',
  redSoft: 'rgba(185, 28, 28, 0.18)',
  blue: '#1d4ed8',
  blueSoft: 'rgba(29, 78, 216, 0.18)',
  success: '#16a34a',
  successSoft: 'rgba(22, 163, 74, 0.18)',
  warning: '#d97706',
  warningSoft: 'rgba(217, 119, 6, 0.2)',
  danger: '#dc2626',
  dangerSoft: 'rgba(220, 38, 38, 0.18)',
  info: '#0284c7',
  infoSoft: 'rgba(2, 132, 199, 0.18)',
  deduction: '#b45309',
};

/**
 * Écran de l'application. `noHeader` : écran sans barre de titre, qui doit
 * lui-même éviter la barre d'état (heure, encoche, Dynamic Island).
 */
export function Screen({ children, scroll = true, testID, noHeader = false }: { children: ReactNode; scroll?: boolean; testID?: string; noHeader?: boolean }) {
  return (
    <SafeAreaView style={styles.safe} edges={noHeader ? ['top', 'bottom', 'left', 'right'] : ['bottom', 'left', 'right']} testID={testID}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.content, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Body({ children, muted, style, testID }: { children: ReactNode; muted?: boolean; style?: StyleProp<TextStyle>; testID?: string }) {
  return (
    <Text style={[styles.body, muted && styles.muted, style]} testID={testID}>
      {children}
    </Text>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View style={[styles.card, style]} testID={testID}>
      {children}
    </View>
  );
}

type ButtonVariant = 'primary' | 'outline' | 'danger' | 'ghost' | 'success';

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  large,
  testID,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  busy?: boolean;
  large?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        large && styles.buttonLarge,
        variant === 'primary' && { backgroundColor: colors.primary },
        variant === 'success' && { backgroundColor: colors.success },
        variant === 'danger' && { backgroundColor: colors.danger },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card },
        variant === 'ghost' && { backgroundColor: 'transparent' },
        pressed && { opacity: 0.75 },
        off && { opacity: 0.45 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={variant === 'primary' ? colors.primaryText : colors.text} style={{ marginRight: 8 }} /> : null}
      <Text
        style={[
          styles.buttonText,
          large && { fontSize: 20 },
          variant === 'primary' && { color: colors.primaryText },
          variant === 'ghost' && { color: colors.primary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({ label, hint, error, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        accessibilityLabel={props.accessibilityLabel ?? label}
        style={[styles.input, error ? { borderColor: colors.danger } : null, props.style]}
      />
      {error ? <Text style={[styles.small, { color: colors.danger }]}>{error}</Text> : hint ? <Text style={[styles.small, styles.muted]}>{hint}</Text> : null}
    </View>
  );
}

type Tone = 'info' | 'success' | 'warning' | 'danger';
const toneColors: Record<Tone, { bg: string; border: string }> = {
  info: { bg: colors.infoSoft, border: colors.info },
  success: { bg: colors.successSoft, border: colors.success },
  warning: { bg: colors.warningSoft, border: colors.warning },
  danger: { bg: colors.dangerSoft, border: colors.danger },
};

export function Banner({ tone = 'info', title, children, testID }: { tone?: Tone; title?: string; children?: ReactNode; testID?: string }) {
  return (
    <View style={[styles.banner, { backgroundColor: toneColors[tone].bg, borderColor: toneColors[tone].border }]} testID={testID} accessibilityRole="alert">
      {title ? <Text style={[styles.body, { fontWeight: '700' }]}>{title}</Text> : null}
      {typeof children === 'string' ? <Text style={styles.body}>{children}</Text> : children}
    </View>
  );
}

export function Badge({ label, tone = 'info', testID }: { label: string; tone?: Tone | 'neutral'; testID?: string }) {
  const palette = tone === 'neutral' ? { bg: colors.card, border: colors.cardBorder } : toneColors[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg, borderColor: palette.border }]} testID={testID}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Loading({ label = 'Chargement…' }: { label?: string }) {
  return (
    <View style={{ padding: 24, alignItems: 'center', gap: 12 }}>
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={[styles.body, styles.muted]}>{label}</Text>
    </View>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <Banner tone="danger" testID="error">
      {message}
    </Banner>
  );
}

export function KeyValue({ label, value, testID }: { label: string; value: ReactNode; testID?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 4 }}>
      <Text style={[styles.body, styles.muted]}>{label}</Text>
      <Text style={[styles.body, { flexShrink: 1, textAlign: 'right' }]} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14 },
  title: { color: colors.text, fontSize: 24, fontWeight: '800' },
  subtitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  body: { color: colors.text, fontSize: 16 },
  small: { fontSize: 13, color: colors.text },
  muted: { color: colors.muted },
  label: { color: colors.text, fontSize: 15, fontWeight: '600' },
  card: { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  button: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonLarge: { minHeight: 64 },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: '#0f172a',
    color: colors.text,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  banner: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { color: colors.text, fontSize: 13, fontWeight: '600' },
});
