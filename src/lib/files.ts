import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { notify } from "./feedback";
import { IMAGE_TYPES, type PickedFile, safeFileName } from "./rules";
import { supabase } from "./supabase";
import { logDev } from "./util";

/*
 * 6 Dec 2026: choosing files on the phone, uploading them to Supabase
 * Storage and opening files from posts, chats and workspaces.
 */

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  zip: "application/zip",
  json: "application/json",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  webm: "audio/webm",
};

/** The MIME type the phone gave, or one guessed from the file name. */
export function guessMime(name: string, given?: string | null) {
  if (given && given !== "application/octet-stream") return given.toLowerCase();
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return MIME_BY_EXT[ext] || given || "";
}

/** Lets the member choose one or more files (any type). Empty when cancelled. */
export async function pickDocuments(options: { multiple?: boolean } = {}): Promise<PickedFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: options.multiple ?? true,
    copyToCacheDirectory: true,
    type: "*/*",
  });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    uri: asset.uri,
    name: asset.name || `file-${Date.now()}`,
    mimeType: guessMime(asset.name || "", asset.mimeType),
    size: asset.size ?? 0,
  }));
}

/** One picture from the gallery, cropped to `aspect` when given. Null when cancelled. */
export async function pickImage(options: { aspect?: [number, number] } = {}): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted && Platform.OS !== "web") {
    notify("Allow AcademicOrbit to use your photos in the phone's settings.", "info");
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: Boolean(options.aspect),
    aspect: options.aspect,
    quality: 0.9,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const name = asset.fileName || `photo-${Date.now()}.jpg`;
  return {
    uri: asset.uri,
    name,
    mimeType: guessMime(name, asset.mimeType || "image/jpeg"),
    size: asset.fileSize ?? 0,
  };
}

/**
 * A smaller copy of a photo for upload (the website's Phase 5 rule): the
 * longest side at most `maxSide`, saved again as WebP. That also drops the
 * hidden data phones add, such as where a photo was taken. GIFs stay as they
 * are. If anything goes wrong, the original is used.
 */
export async function shrinkImage(file: PickedFile, maxSide: number): Promise<PickedFile> {
  if (file.mimeType === "image/gif" || !IMAGE_TYPES.includes(file.mimeType)) return file;
  try {
    const original = await ImageManipulator.manipulate(file.uri).renderAsync();
    const { width, height } = original;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const sized =
      scale < 1
        ? await ImageManipulator.manipulate(file.uri)
            .resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
            .renderAsync()
        : original;
    const saved = await sized.saveAsync({ format: SaveFormat.WEBP, compress: 0.82 });
    const size = await fileSize(saved.uri);
    return {
      uri: saved.uri,
      name: file.name.replace(/\.[a-z0-9]+$/i, "") + ".webp",
      mimeType: "image/webp",
      size: size || file.size,
    };
  } catch (error) {
    logDev("SHRINK IMAGE ERROR:", error);
    return file;
  }
}

async function fileSize(uri: string) {
  if (Platform.OS === "web") return 0;
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

/** The file's bytes, for an upload. */
export async function readBytes(uri: string): Promise<Uint8Array> {
  if (Platform.OS === "web") {
    const response = await fetch(uri);
    return new Uint8Array(await response.arrayBuffer());
  }
  return new File(uri).bytes();
}

/** Uploads one file to a storage bucket. Throws the storage error. */
export async function uploadFile(bucket: string, path: string, file: PickedFile, contentType: string) {
  const bytes = await readBytes(file.uri);
  if (bytes.byteLength === 0) throw new Error(`"${file.name}" is empty or could not be read.`);
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
    cacheControl: "3600",
    upsert: false,
    contentType,
  });
  if (error) throw error;
  return bytes.byteLength;
}

/**
 * Opens a file from a link: on the phone it is downloaded first and then
 * opened with the app the member uses for that type (a PDF reader, Word,
 * a gallery...). On the web it opens in a new tab.
 */
export async function openRemoteFile(url: string, name: string, mimeType?: string | null) {
  if (!url) {
    notify("This file is not available.", "error");
    return;
  }
  if (Platform.OS === "web") {
    window.open(url, "_blank", "noopener");
    return;
  }
  try {
    const target = new File(Paths.cache, `${Date.now()}-${safeFileName(name)}`);
    const file = await File.downloadFileAsync(url, target, { idempotent: true });
    const type = guessMime(name, mimeType) || "application/octet-stream";
    try {
      await file.preview({ mimeType: type, title: name });
      return;
    } catch (previewError) {
      logDev("FILE PREVIEW ERROR:", previewError);
    }
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(file.uri, { mimeType: type, dialogTitle: name });
      return;
    }
    await WebBrowser.openBrowserAsync(url);
  } catch (error) {
    logDev("OPEN FILE ERROR:", error);
    notify("This file could not be opened. Check your connection and try again.", "error");
  }
}

/** Saves text (for example the data download) as a file and offers to share or save it. */
export async function shareTextFile(fileName: string, text: string, mimeType = "application/json") {
  if (Platform.OS === "web") {
    const blob = new Blob([text], { type: mimeType });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
    return;
  }
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: fileName });
  } else {
    notify("Sharing is not available on this phone.", "error");
  }
}

/** Opens a web page in the in-app browser (legal pages, links in posts). */
export async function openWebPage(url: string) {
  if (Platform.OS === "web") {
    window.open(url, "_blank", "noopener");
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch (error) {
    logDev("OPEN PAGE ERROR:", error);
    notify("The page could not be opened.", "error");
  }
}
