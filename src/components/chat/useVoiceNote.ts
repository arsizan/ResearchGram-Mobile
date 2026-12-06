import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { File } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { MAX_VOICE_SECONDS } from "@/lib/messages";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: a voice message (the website's useVoiceRecorder): up to two
 * minutes, recorded with the phone's microphone as AAC (.m4a, audio/mp4),
 * one channel at 64 kbit/s so it stays small. Stops by itself at the limit.
 */

export type VoiceNote = { uri: string; name: string; mimeType: string; size: number; seconds: number };

const VOICE_PRESET = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 64000 };

export function useVoiceNote(onProblem: (message: string) => void) {
  const recorder = useAudioRecorder(VOICE_PRESET);
  const state = useAudioRecorderState(recorder, 250);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [note, setNote] = useState<VoiceNote | null>(null);
  const recordingRef = useRef(false);
  const seconds = recording ? Math.floor(state.durationMillis / 1000) : 0;

  const start = useCallback(async () => {
    if (recordingRef.current || starting) return false;
    setStarting(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        onProblem("Allow AcademicOrbit to use the microphone in the phone's settings to record a voice message.");
        return false;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      recordingRef.current = true;
      setNote(null);
      setRecording(true);
      return true;
    } catch (error) {
      logDev("VOICE START ERROR:", error);
      onProblem("Could not start recording. Check the microphone and try again.");
      return false;
    } finally {
      setStarting(false);
    }
  }, [recorder, starting, onProblem]);

  const finish = useCallback(
    async (keep: boolean) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      const elapsed = Math.round((recorder.currentTime || state.durationMillis / 1000) || 0);
      try {
        await recorder.stop();
      } catch (error) {
        logDev("VOICE STOP ERROR:", error);
      }
      setRecording(false);
      try {
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      } catch (error) {
        logDev("VOICE AUDIO MODE ERROR:", error);
      }
      if (!keep) return;
      const uri = recorder.uri;
      if (!uri) {
        onProblem("The recording could not be saved. Try again.");
        return;
      }
      let size = 0;
      try {
        if (Platform.OS === "web") size = (await (await fetch(uri)).blob()).size;
        else size = new File(uri).size ?? 0;
      } catch (error) {
        logDev("VOICE SIZE ERROR:", error);
      }
      const web = Platform.OS === "web";
      setNote({
        uri,
        name: web ? "voice.webm" : "voice.m4a",
        mimeType: web ? "audio/webm" : "audio/mp4",
        size,
        seconds: Math.min(Math.max(elapsed, 1), MAX_VOICE_SECONDS),
      });
    },
    [recorder, state.durationMillis, onProblem],
  );

  const stop = useCallback(() => finish(true), [finish]);
  const cancel = useCallback(() => finish(false), [finish]);
  const discard = useCallback(() => setNote(null), []);

  // The limit: the recording stops by itself and is kept.
  const limitReached = recording && state.durationMillis >= MAX_VOICE_SECONDS * 1000;
  useEffect(() => {
    if (limitReached) void stop();
  }, [limitReached, stop]);

  // Leaving the chat while recording throws the recording away.
  useEffect(() => {
    return () => {
      if (recordingRef.current) {
        recordingRef.current = false;
        try {
          void recorder.stop().catch(() => undefined);
        } catch {
          // The recorder was already released with the screen.
        }
      }
    };
  }, [recorder]);

  return { recording, starting, seconds, note, start, stop, cancel, discard };
}
