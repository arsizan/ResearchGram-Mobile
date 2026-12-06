import { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts } from "@/constants/theme";
import {
  type DialogRequest,
  type Notice,
  subscribeToDialogs,
  subscribeToNotices,
} from "@/lib/feedback";

import { Button } from "./ui/Controls";
import { Check, CircleCheck, Info, TriangleAlert } from "./ui/icons";
import { T } from "./ui/Text";

/*
 * 6 Dec 2026: shows notify() messages at the top of the screen and the
 * questions from confirmAction(), chooseAction() and askText(), one at a
 * time. Mounted once in the root layout.
 */

const NOTICE_MS = 3600;

export default function FeedbackHost() {
  const insets = useSafeAreaInsets();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timerMap = timers.current;
    const stopNotices = subscribeToNotices((notice) => {
      setNotices((current) => [...current.slice(-2), notice]);
      const timer = setTimeout(() => {
        setNotices((current) => current.filter((item) => item.id !== notice.id));
        timerMap.delete(notice.id);
      }, NOTICE_MS);
      timerMap.set(notice.id, timer);
    });
    const stopDialogs = subscribeToDialogs((dialog) => setQueue((current) => [...current, dialog]));
    return () => {
      stopNotices();
      stopDialogs();
      timerMap.forEach((timer) => clearTimeout(timer));
      timerMap.clear();
    };
  }, []);

  const dialog = queue[0] ?? null;
  const finish = () => setQueue((current) => current.slice(1));

  return (
    <>
      {notices.length > 0 ? (
        <View pointerEvents="box-none" style={[styles.noticeArea, { top: insets.top + 8 }]}>
          {notices.map((notice) => (
            <Pressable
              key={notice.id}
              onPress={() => setNotices((current) => current.filter((item) => item.id !== notice.id))}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.notice, notice.kind === "error" && { backgroundColor: "#7f1d1d" }]}
            >
              {notice.kind === "success" ? (
                <CircleCheck size={20} color="#86efac" />
              ) : notice.kind === "error" ? (
                <TriangleAlert size={20} color="#fecaca" />
              ) : (
                <Info size={20} color={colors.orbitBright} />
              )}
              <T size={15} color={colors.white} style={{ flex: 1 }} leading={1.35}>
                {notice.message}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}

      {dialog?.kind === "confirm" ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => (dialog.resolve(false), finish())}>
          <View style={styles.center}>
            <View style={styles.dialog} accessibilityViewIsModal>
              <T weight="semibold" size={19} accessibilityRole="header">
                {dialog.title}
              </T>
              {dialog.message ? (
                <T size={15} color={colors.muted} style={{ marginTop: 8 }} leading={1.5}>
                  {dialog.message}
                </T>
              ) : null}
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 22, flexWrap: "wrap" }}>
                <Button
                  label={dialog.cancelLabel}
                  variant="outline"
                  onPress={() => {
                    dialog.resolve(false);
                    finish();
                  }}
                />
                <Button
                  label={dialog.confirmLabel}
                  variant={dialog.tone === "danger" ? "danger" : "primary"}
                  onPress={() => {
                    dialog.resolve(true);
                    finish();
                  }}
                />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}

      {dialog?.kind === "actions" ? (
        <Modal transparent visible animationType="slide" onRequestClose={() => (dialog.resolve(null), finish())}>
          <Pressable style={styles.backdrop} onPress={() => (dialog.resolve(null), finish())} accessibilityLabel="Close" />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 10 }]} accessibilityViewIsModal>
            <View style={styles.grabber} />
            {dialog.title ? (
              <T weight="semibold" size={17} style={{ paddingHorizontal: 20, paddingTop: 6 }} numberOfLines={2}>
                {dialog.title}
              </T>
            ) : null}
            {dialog.message ? (
              <T size={14} color={colors.muted} style={{ paddingHorizontal: 20, paddingTop: 4 }}>
                {dialog.message}
              </T>
            ) : null}
            <ScrollView style={{ maxHeight: 520, marginTop: 8 }} bounces={false}>
              {dialog.options.map((option, index) => (
                <View key={`${option.value}-${index}`}>
                  {option.group && option.group !== dialog.options[index - 1]?.group ? (
                    <T
                      weight="semibold"
                      size={12}
                      color={colors.muted}
                      uppercase
                      tracking={0.8}
                      style={{ paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4 }}
                    >
                      {option.group}
                    </T>
                  ) : null}
                  <Pressable
                    disabled={option.disabled}
                    onPress={() => {
                      dialog.resolve(option.value);
                      finish();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: option.selected, disabled: option.disabled }}
                    style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.fill }, option.disabled && { opacity: 0.45 }]}
                  >
                    <View style={{ flex: 1 }}>
                      <T
                        weight={option.selected ? "semibold" : "medium"}
                        size={17}
                        color={option.tone === "danger" ? colors.dangerInk : option.selected ? colors.primary : colors.text}
                      >
                        {option.label}
                      </T>
                      {option.hint ? (
                        <T size={13.5} color={colors.muted} style={{ marginTop: 1 }}>
                          {option.hint}
                        </T>
                      ) : null}
                    </View>
                    {option.selected ? <Check size={20} color={colors.primary} /> : null}
                  </Pressable>
                </View>
              ))}
            </ScrollView>
            <Pressable
              onPress={() => {
                dialog.resolve(null);
                finish();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.option, { justifyContent: "center", marginTop: 4 }, pressed && { backgroundColor: colors.fill }]}
            >
              <T weight="semibold" size={17} color={colors.muted}>
                Cancel
              </T>
            </Pressable>
          </View>
        </Modal>
      ) : null}

      {dialog?.kind === "text" ? <TextDialog key={dialog.id} dialog={dialog} onDone={finish} bottom={insets.bottom} /> : null}
    </>
  );
}

function TextDialog({
  dialog,
  onDone,
  bottom,
}: {
  dialog: Extract<DialogRequest, { kind: "text" }>;
  onDone: () => void;
  bottom: number;
}) {
  const [value, setValue] = useState(dialog.initial);
  const canSend = dialog.allowEmpty || value.trim().length > 0;
  const close = (answer: string | null) => {
    dialog.resolve(answer);
    onDone();
  };
  return (
    <Modal transparent visible animationType="slide" onRequestClose={() => close(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Pressable style={styles.backdrop} onPress={() => close(null)} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: bottom + 14, paddingHorizontal: 20 }]} accessibilityViewIsModal>
          <View style={styles.grabber} />
          <T weight="semibold" size={18} style={{ marginTop: 6 }} accessibilityRole="header">
            {dialog.title}
          </T>
          {dialog.message ? (
            <T size={14} color={colors.muted} style={{ marginTop: 4 }} numberOfLines={3}>
              {dialog.message}
            </T>
          ) : null}
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={dialog.placeholder}
            placeholderTextColor={colors.faint}
            multiline={dialog.multiline}
            maxLength={dialog.maxLength}
            autoFocus
            textAlignVertical="top"
            selectionColor={colors.primary}
            accessibilityLabel={dialog.title}
            style={{
              marginTop: 14,
              minHeight: dialog.multiline ? 110 : 48,
              maxHeight: 220,
              borderRadius: 12,
              backgroundColor: colors.fill,
              paddingHorizontal: 14,
              paddingTop: 12,
              paddingBottom: 12,
              fontFamily: fonts.regular,
              fontSize: 16,
              color: colors.text,
            }}
          />
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
            <Button label="Cancel" variant="outline" onPress={() => close(null)} />
            <Button label={dialog.confirmLabel} disabled={!canSend} onPress={() => close(value)} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  noticeArea: { position: "absolute", left: 12, right: 12, gap: 8, zIndex: 1000, elevation: 1000 },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.ink,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  center: { flex: 1, backgroundColor: colors.overlay, alignItems: "center", justifyContent: "center", padding: 24 },
  dialog: { width: "100%", maxWidth: 420, backgroundColor: colors.sheet, borderRadius: 18, padding: 22 },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.sheet,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
  },
  grabber: { alignSelf: "center", width: 40, height: 4.5, borderRadius: 3, backgroundColor: colors.fillStrong, marginBottom: 8 },
  option: { minHeight: 52, paddingHorizontal: 20, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 12 },
});
