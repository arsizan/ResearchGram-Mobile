import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Avatar } from "@/components/ui/Avatar";
import { FileText, Pause, Pin, Play } from "@/components/ui/icons";
import { T } from "@/components/ui/Text";
import { colors } from "@/constants/theme";
import { formatDuration, formatFileSize } from "@/lib/format";
import { type MessageRow, type ProfileLite, personName } from "@/lib/messages";

/*
 * 6 Dec 2026: one message in a chat, like Messenger: your messages on the
 * right in blue, the others' on the left in grey (in group chats with the
 * sender's name and photo), pictures, voice messages and files inside the
 * bubble, and the time, "Edited", a pin and "Seen" under it.
 */

export function VoicePlayer({ url, seconds, mine }: { url: string | null | undefined; seconds: number | null | undefined; mine: boolean }) {
  const player = useAudioPlayer(url ? { uri: url } : null);
  const status = useAudioPlayerStatus(player);
  const duration = status.duration > 0 ? status.duration : seconds || 0;
  const position = status.currentTime || 0;
  const progress = duration > 0 ? Math.min(1, position / duration) : 0;
  const tint = mine ? colors.white : colors.primary;

  const toggle = () => {
    if (!url) return;
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.didJustFinish || (duration > 0 && position >= duration - 0.05)) void player.seekTo(0);
    player.play();
  };

  return (
    <View style={styles.voice}>
      <Pressable
        onPress={toggle}
        disabled={!url}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? "Pause voice message" : "Play voice message"}
        style={[styles.voiceButton, { backgroundColor: mine ? "rgba(255,255,255,0.22)" : colors.primarySoft }]}
      >
        {status.playing ? <Pause size={18} color={tint} fill={tint} /> : <Play size={18} color={tint} fill={tint} />}
      </Pressable>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={[styles.voiceTrack, { backgroundColor: mine ? "rgba(255,255,255,0.3)" : colors.lineStrong }]}>
          <View style={[styles.voiceFill, { width: `${progress * 100}%`, backgroundColor: tint }]} />
        </View>
        <T size={12} color={mine ? "#dbe4ff" : colors.muted}>
          {formatDuration(status.playing || position > 0 ? position : duration)}
        </T>
      </View>
    </View>
  );
}

type BubbleProps = {
  message: MessageRow;
  mine: boolean;
  /** Group chats: the sender above the first message of a run, the photo next to the last. */
  sender: ProfileLite | null;
  showName: boolean;
  showAvatar: boolean;
  group: boolean;
  seen: boolean;
  onLongPress: (message: MessageRow) => void;
  onOpenImage: (message: MessageRow) => void;
  onOpenFile: (message: MessageRow) => void;
  onOpenProfile: (userId: string) => void;
};

function BubbleBase({ message, mine, sender, showName, showAvatar, group, seen, onLongPress, onOpenImage, onOpenFile, onOpenProfile }: BubbleProps) {
  const time = message.created_at ? new Date(message.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  const sending = message.id.startsWith("temp-");
  const kind = message.attachment_kind;
  const textColor = mine ? colors.white : colors.text;
  const name = personName(sender);

  return (
    <View style={[styles.line, mine ? styles.lineMine : null]}>
      {!mine && group ? (
        <View style={{ width: 30 }}>
          {showAvatar ? (
            <Pressable onPress={() => sender && onOpenProfile(sender.id)} accessibilityRole="button" accessibilityLabel={`${name}'s profile`}>
              <Avatar name={name} uri={sender?.profile_pic_url} size={28} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={{ maxWidth: "78%", alignItems: mine ? "flex-end" : "flex-start" }}>
        {!mine && group && showName ? (
          <T size={12.5} color={colors.muted} weight="medium" style={{ marginLeft: 12, marginBottom: 2 }}>
            {name}
          </T>
        ) : null}
        <Pressable
          onLongPress={() => onLongPress(message)}
          delayLongPress={300}
          disabled={sending}
          accessibilityHint="Hold for message options"
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleOther,
            kind === "image" && !message.body ? { padding: 3 } : null,
            sending && { opacity: 0.6 },
          ]}
        >
          {kind === "image" ? (
            <Pressable onPress={() => onOpenImage(message)} onLongPress={() => onLongPress(message)} accessibilityRole="imagebutton" accessibilityLabel={message.attachment_name || "Picture"}>
              {message.attachment_url ? (
                <Image source={{ uri: message.attachment_url }} style={styles.image} contentFit="cover" transition={120} accessibilityIgnoresInvertColors />
              ) : (
                <View style={[styles.image, { alignItems: "center", justifyContent: "center", backgroundColor: colors.fillStrong }]}>
                  <T size={13} color={colors.muted}>
                    Picture
                  </T>
                </View>
              )}
            </Pressable>
          ) : null}
          {kind === "voice" ? <VoicePlayer url={message.attachment_url} seconds={message.attachment_duration_seconds} mine={mine} /> : null}
          {kind === "file" || (message.attachment_path && !kind) ? (
            <Pressable
              onPress={() => onOpenFile(message)}
              onLongPress={() => onLongPress(message)}
              accessibilityRole="button"
              style={[styles.file, { backgroundColor: mine ? "rgba(255,255,255,0.16)" : colors.sheet }]}
            >
              <FileText size={22} color={mine ? colors.white : colors.primary} />
              <View style={{ flexShrink: 1 }}>
                <T weight="semibold" size={14} color={textColor} numberOfLines={2}>
                  {message.attachment_name || "File"}
                </T>
                {message.attachment_size ? (
                  <T size={12} color={mine ? "#dbe4ff" : colors.muted}>
                    {formatFileSize(message.attachment_size)}
                  </T>
                ) : null}
              </View>
            </Pressable>
          ) : null}
          {message.body ? (
            <T size={15.5} leading={1.4} color={textColor} selectable={false} style={kind === "image" ? { paddingHorizontal: 9, paddingTop: 6, paddingBottom: 4 } : null}>
              {message.body}
            </T>
          ) : null}
        </Pressable>
        <View style={[styles.meta, mine ? { justifyContent: "flex-end" } : { marginLeft: 6 }]}>
          {message.pinned_at ? <Pin size={11} color={colors.orbitInk} /> : null}
          <T size={11.5} color={colors.faint}>
            {sending ? "Sending…" : time}
            {message.edited_at ? " · Edited" : ""}
            {seen ? " · Seen" : ""}
          </T>
        </View>
      </View>
    </View>
  );
}

export const Bubble = memo(BubbleBase);

/** "Today", "Yesterday" or the date, between the days of a chat. */
export function DayLabel({ iso }: { iso: string | null }) {
  if (!iso) return null;
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const label = same(date, today)
    ? "Today"
    : same(date, yesterday)
      ? "Yesterday"
      : date.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short", year: date.getFullYear() === today.getFullYear() ? undefined : "numeric" });
  return (
    <View style={styles.day}>
      <T size={12} weight="semibold" color={colors.muted}>
        {label}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 12, marginTop: 3 },
  lineMine: { justifyContent: "flex-end" },
  bubble: { borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, overflow: "hidden" },
  bubbleMine: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  bubbleOther: { backgroundColor: colors.fill, borderBottomLeftRadius: 6 },
  image: { width: 230, height: 230, borderRadius: 15 },
  file: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, padding: 10, minWidth: 180 },
  voice: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 200, paddingVertical: 2 },
  voiceButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  voiceTrack: { height: 4, borderRadius: 2, overflow: "hidden" },
  voiceFill: { height: 4, borderRadius: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2, marginBottom: 2, minHeight: 14 },
  day: { alignSelf: "center", marginVertical: 12, paddingHorizontal: 10, paddingVertical: 3 },
});
