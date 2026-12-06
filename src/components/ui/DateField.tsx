import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";

import { colors, hitSlop } from "@/constants/theme";

import { TextField } from "./Controls";
import { Calendar, X } from "./icons";
import { T } from "./Text";

/*
 * 6 Dec 2026: a date (or date and time) field. On the phone it opens the
 * phone's own calendar; on the web build it is a text box (YYYY-MM-DD).
 * A date is kept as "YYYY-MM-DD", a date and time as an ISO timestamp.
 */

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function toDateString(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parse(value: string, mode: "date" | "datetime") {
  if (!value) return null;
  const date = mode === "date" ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function shown(value: string, mode: "date" | "datetime") {
  const date = parse(value, mode);
  if (!date) return "";
  return mode === "date"
    ? date.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })
    : date.toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function DateField({
  label,
  value,
  onChange,
  mode = "date",
  placeholder = "Choose a date",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  mode?: "date" | "datetime";
  placeholder?: string;
}) {
  const [iosOpen, setIosOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(new Date());

  if (Platform.OS === "web") {
    return (
      <TextField
        label={label}
        value={mode === "date" ? value : value.slice(0, 16).replace("T", " ")}
        onChangeText={(text) => {
          if (mode === "date") onChange(text.trim());
          else {
            const date = new Date(text.trim().replace(" ", "T"));
            onChange(Number.isFinite(date.getTime()) ? date.toISOString() : text.trim());
          }
        }}
        placeholder={mode === "date" ? "YYYY-MM-DD" : "YYYY-MM-DD HH:MM"}
      />
    );
  }

  const open = () => {
    const start = parse(value, mode) ?? new Date();
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: start,
        mode: "date",
        onChange: (event: DateTimePickerEvent, picked?: Date) => {
          if (event.type !== "set" || !picked) return;
          if (mode === "date") {
            onChange(toDateString(picked));
            return;
          }
          DateTimePickerAndroid.open({
            value: picked,
            mode: "time",
            onChange: (timeEvent: DateTimePickerEvent, time?: Date) => {
              if (timeEvent.type !== "set" || !time) return;
              const full = new Date(picked);
              full.setHours(time.getHours(), time.getMinutes(), 0, 0);
              onChange(full.toISOString());
            },
          });
        },
      });
      return;
    }
    setDraft(start);
    setIosOpen(true);
  };

  const text = shown(value, mode);

  return (
    <View style={{ gap: 6 }}>
      <T weight="semibold" size={14}>
        {label}
      </T>
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${label}: ${text || "not set"}`} style={({ pressed }) => [styles.field, pressed && { backgroundColor: colors.fill }]}>
        <Calendar size={18} color={colors.muted} />
        <T size={16} color={text ? colors.text : colors.faint} style={{ flex: 1 }}>
          {text || placeholder}
        </T>
        {value ? (
          <Pressable onPress={() => onChange("")} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel={`Clear ${label}`}>
            <X size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </Pressable>
      {Platform.OS === "ios" ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setIosOpen(false)}>
            <Pressable style={styles.sheet} onPress={() => undefined}>
              <DateTimePicker value={draft} mode={mode} display="inline" onChange={(_event, picked) => picked && setDraft(picked)} themeVariant="light" />
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 20, paddingTop: 8 }}>
                <T weight="semibold" size={16} color={colors.muted} onPress={() => setIosOpen(false)}>
                  Cancel
                </T>
                <T
                  weight="semibold"
                  size={16}
                  color={colors.primary}
                  onPress={() => {
                    onChange(mode === "date" ? toDateString(draft) : draft.toISOString());
                    setIosOpen(false);
                  }}
                >
                  Done
                </T>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.sheet,
    paddingHorizontal: 14,
  },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", padding: 20 },
  sheet: { borderRadius: 16, backgroundColor: colors.sheet, padding: 16 },
});
