import { type ReactNode, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";

import { colors, fonts, hitSlop } from "@/constants/theme";

import { Check, Eye, EyeOff, type LucideIcon, Search, X } from "./icons";
import { T } from "./Text";

/*
 * 6 Dec 2026: buttons, fields and small controls. Flat: no shadows, pill
 * buttons like the website, fields on the warm grey fill.
 */

type ButtonVariant = "primary" | "outline" | "soft" | "ghost" | "danger" | "dangerOutline" | "orbit";

const BUTTON_COLORS: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.white, border: colors.primary },
  outline: { bg: colors.sheet, fg: colors.text, border: colors.lineStrong },
  soft: { bg: colors.primarySoft, fg: colors.primary, border: colors.primarySoft },
  ghost: { bg: "transparent", fg: colors.primary, border: "transparent" },
  danger: { bg: colors.danger, fg: colors.white, border: colors.danger },
  dangerOutline: { bg: colors.sheet, fg: colors.dangerInk, border: "#fecaca" },
  orbit: { bg: colors.orbitInk, fg: colors.white, border: colors.orbitInk },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  disabled = false,
  full = false,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const c = BUTTON_COLORS[variant];
  const height = size === "sm" ? 34 : size === "lg" ? 50 : 42;
  const fontSize = size === "sm" ? 14 : size === "lg" ? 17 : 15;
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: off, busy: loading }}
      style={({ pressed }) => [
        {
          height,
          paddingHorizontal: size === "sm" ? 14 : 18,
          borderRadius: height / 2,
          backgroundColor: c.bg,
          borderWidth: variant === "ghost" ? 0 : 1,
          borderColor: c.border,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          alignSelf: full ? "stretch" : "flex-start",
          opacity: off ? 0.5 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={c.fg} />
      ) : Icon ? (
        <Icon size={fontSize + 2} color={c.fg} strokeWidth={2} />
      ) : null}
      <T weight="semibold" size={fontSize} color={c.fg} numberOfLines={1} leading={1.2}>
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  size = 40,
  iconSize = 22,
  color = colors.text,
  background = "transparent",
  disabled = false,
  badge = 0,
  style,
}: {
  icon: LucideIcon;
  onPress?: () => void;
  label: string;
  size?: number;
  iconSize?: number;
  color?: string;
  background?: string;
  disabled?: boolean;
  badge?: number;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge}` : label}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pressed ? colors.fill : background,
          alignItems: "center",
          justifyContent: "center",
          opacity: disabled ? 0.4 : 1,
        },
        style,
      ]}
    >
      <Icon size={iconSize} color={color} strokeWidth={2} />
      {badge > 0 ? <CountBadge count={badge} style={{ position: "absolute", top: 2, right: 0 }} /> : null}
    </Pressable>
  );
}

export function CountBadge({ count, style }: { count: number; style?: ViewStyle }) {
  if (count <= 0) return null;
  return (
    <View
      style={[
        {
          minWidth: 18,
          height: 18,
          borderRadius: 9,
          paddingHorizontal: 5,
          backgroundColor: colors.danger,
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1.5,
          borderColor: colors.sheet,
        },
        style,
      ]}
    >
      <T weight="bold" size={10.5} color={colors.white} leading={1.1}>
        {count > 99 ? "99+" : String(count)}
      </T>
    </View>
  );
}

type FieldProps = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
  icon?: LucideIcon;
  /** A password field with a show / hide button. */
  secret?: boolean;
  containerStyle?: ViewStyle;
  large?: boolean;
};

export function TextField({
  label,
  hint,
  error,
  icon: Icon,
  secret = false,
  containerStyle,
  large,
  style,
  multiline,
  onFocus,
  onBlur,
  ...props
}: FieldProps) {
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  return (
    <View style={containerStyle}>
      {label ? (
        <T weight="semibold" size={14} style={{ marginBottom: 6 }}>
          {label}
        </T>
      ) : null}
      <View
        style={[
          styles.field,
          multiline && { alignItems: "flex-start", paddingVertical: 10 },
          focused && { borderColor: colors.primary, backgroundColor: colors.sheet },
          Boolean(error) && { borderColor: colors.danger },
        ]}
      >
        {Icon ? <Icon size={18} color={colors.muted} style={{ marginRight: 8, marginTop: multiline ? 2 : 0 }} /> : null}
        <TextInput
          placeholderTextColor={colors.faint}
          selectionColor={colors.primary}
          secureTextEntry={secret && hidden}
          multiline={multiline}
          textAlignVertical={multiline ? "top" : "center"}
          {...props}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            {
              flex: 1,
              fontFamily: large ? fonts.semibold : fonts.regular,
              fontSize: large ? 19 : 16,
              color: colors.text,
              paddingVertical: multiline ? 2 : 0,
              minHeight: multiline ? 96 : undefined,
              maxHeight: multiline ? 260 : undefined,
            },
            style,
          ]}
        />
        {secret ? (
          <Pressable
            onPress={() => setHidden((value) => !value)}
            hitSlop={hitSlop}
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Show password" : "Hide password"}
          >
            {hidden ? <Eye size={20} color={colors.muted} /> : <EyeOff size={20} color={colors.muted} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <T size={13} color={colors.dangerInk} style={{ marginTop: 5 }}>
          {error}
        </T>
      ) : hint ? (
        <T size={13} color={colors.muted} style={{ marginTop: 5 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function SearchField({
  value,
  onChangeText,
  placeholder = "Search",
  onSubmit,
  autoFocus,
  style,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
  autoFocus?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.search, style]}>
      <Search size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoFocus={autoFocus}
        autoCorrect={false}
        autoCapitalize="none"
        selectionColor={colors.primary}
        style={{ flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text, paddingVertical: 0 }}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={hitSlop} accessibilityLabel="Clear search">
          <X size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A choice that looks like a field and opens a list (see chooseAction). */
export function SelectField({
  label,
  value,
  placeholder = "Choose…",
  hint,
  onPress,
}: {
  label?: string;
  value: string;
  placeholder?: string;
  hint?: string;
  onPress: () => void;
}) {
  return (
    <View>
      {label ? (
        <T weight="semibold" size={14} style={{ marginBottom: 6 }}>
          {label}
        </T>
      ) : null}
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label ? `${label}: ${value || placeholder}` : value || placeholder}
        style={({ pressed }) => [styles.field, pressed && { backgroundColor: colors.fillStrong }]}
      >
        <T size={16} color={value ? colors.text : colors.faint} style={{ flex: 1 }} numberOfLines={1}>
          {value || placeholder}
        </T>
        <T size={16} color={colors.muted}>
          ▾
        </T>
      </Pressable>
      {hint ? (
        <T size={13} color={colors.muted} style={{ marginTop: 5 }}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected = false,
  onPress,
  count,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  count?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: colors.ink, borderColor: colors.ink },
        pressed && !selected && { backgroundColor: colors.fill },
      ]}
    >
      <T weight="semibold" size={14} color={selected ? colors.white : colors.text} leading={1.2}>
        {label}
        {typeof count === "number" ? ` ${count}` : ""}
      </T>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}
    >
      {children}
    </ScrollView>
  );
}

export function CheckRow({
  checked,
  onChange,
  children,
  invalid = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  children: ReactNode;
  invalid?: boolean;
}) {
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 6 }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 6,
          borderWidth: 1.5,
          borderColor: invalid ? colors.danger : checked ? colors.primary : colors.lineStrong,
          backgroundColor: checked ? colors.primary : colors.sheet,
          alignItems: "center",
          justifyContent: "center",
          marginTop: 1,
        }}
      >
        {checked ? <Check size={15} color={colors.white} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

export function SwitchRow({
  title,
  text,
  value,
  onChange,
  disabled = false,
}: {
  title: string;
  text?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T weight="semibold" size={16}>
          {title}
        </T>
        {text ? (
          <T size={14} color={colors.muted} style={{ marginTop: 2 }}>
            {text}
          </T>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: colors.fillStrong, true: colors.primary }}
        thumbColor={colors.white}
        accessibilityLabel={title}
      />
    </View>
  );
}

export function Divider({ inset = 0, style }: { inset?: number; style?: ViewStyle }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong, marginLeft: inset }, style]} />;
}

export function ProgressBar({ value, color = colors.orbit }: { value: number; color?: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.fillStrong, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, value))}%`, height: 6, backgroundColor: color }} />
    </View>
  );
}

/** Tabs with an underline, like the LinkedIn and Facebook apps. */
export function UnderlineTabs<K extends string>({
  tabs,
  value,
  onChange,
  scrollable = false,
}: {
  tabs: { key: K; label: string; badge?: number }[];
  value: K;
  onChange: (key: K) => void;
  scrollable?: boolean;
}) {
  const items = tabs.map((tab) => {
    const active = tab.key === value;
    return (
      <Pressable
        key={tab.key}
        onPress={() => onChange(tab.key)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        style={{
          flex: scrollable ? undefined : 1,
          paddingHorizontal: scrollable ? 14 : 4,
          paddingVertical: 12,
          alignItems: "center",
          borderBottomWidth: 2.5,
          borderBottomColor: active ? colors.primary : "transparent",
          flexDirection: "row",
          justifyContent: "center",
          gap: 6,
        }}
      >
        <T weight="semibold" size={15} color={active ? colors.primary : colors.muted} numberOfLines={1}>
          {tab.label}
        </T>
        {tab.badge ? <CountBadge count={tab.badge} style={{ borderWidth: 0 }} /> : null}
      </Pressable>
    );
  });
  return (
    <View style={{ backgroundColor: colors.sheet, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineStrong }}>
      {scrollable ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 6 }}>
          {items}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: "row" }}>{items}</View>
      )}
    </View>
  );
}

/** A small coloured label: status, kind of request, owner… */
export function Tag({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "amber" | "red" | "violet";
}) {
  const palette = {
    neutral: { bg: colors.fill, fg: colors.muted },
    // 6 Dec 2026: "Review" in workspaces (violet, as on the website)
    violet: { bg: "#ede9fe", fg: "#6d28d9" },
    blue: { bg: colors.primarySoft, fg: colors.primary },
    green: { bg: colors.successSoft, fg: colors.success },
    amber: { bg: colors.orbitSoft, fg: colors.orbitInk },
    red: { bg: colors.dangerSoft, fg: colors.dangerInk },
  }[tone];
  return (
    <View style={{ backgroundColor: palette.bg, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: "flex-start" }}>
      <T weight="semibold" size={12} color={palette.fg} leading={1.2}>
        {label}
      </T>
    </View>
  );
}

export function PressableRow({ children, style, ...props }: PressableProps & { style?: ViewStyle; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={({ pressed }) => [{ backgroundColor: pressed ? colors.fill : colors.sheet }, style]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    backgroundColor: colors.fill,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  search: {
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.fill,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.sheet,
    alignItems: "center",
    justifyContent: "center",
  },
});
