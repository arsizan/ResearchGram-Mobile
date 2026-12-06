import { fetch as expoFetch } from "expo/fetch";
import { useRouter } from "expo-router";
import { type ComponentRef, Fragment, useCallback, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Avatar } from "@/components/ui/Avatar";
import { Chip, ChipRow, IconButton } from "@/components/ui/Controls";
import { ArrowRight, ExternalLink, FileText, Quote, Send, Sparkles, Trash2 } from "@/components/ui/icons";
import { Header, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, fonts } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { confirmAction } from "@/lib/feedback";
import { openWebPage } from "@/lib/files";
import { routeForLink } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: the research assistant (the website's assistant panel, the
 * same /api/assistant endpoint): questions about research get an answer
 * written only from papers it found first, with the papers and the
 * members working on the same topic; questions about using AcademicOrbit
 * get help. The answer streams in. The thread stays while the app is open.
 */

type Paper = {
  id: string;
  doi: string | null;
  title: string;
  year: number | null;
  authors: { name: string }[];
  journal: { name: string } | null;
  citationCount: number;
  isOpenAccess: boolean;
  pdfUrl: string | null;
  landingPageUrl: string | null;
};

type Member = { id: string; fullName: string; department: string | null; profilePicUrl: string | null; reason: string };

type Answer = {
  kind: "research" | "product_help" | "general_knowledge" | "chit_chat" | "unclear";
  answer: string;
  papers: Paper[];
  papersPending?: boolean;
  members: Member[];
  relatedQueries: string[];
  links?: { href: string; label: string }[];
  totalFound: number;
  searchedFor: string;
};

type Stage = "routing" | "searching" | "writing";

type Turn = { id: string; question: string; status: "pending" | "done" | "error"; answer: Answer | null; errorMessage: string | null; stage?: Stage };

type AssistantEvent =
  | { type: "status"; stage: Stage }
  | { type: "papers"; papers: Paper[]; totalFound: number; searchedFor: string }
  | { type: "members"; members: Member[] }
  | { type: "answer_progress"; text: string; kind?: Answer["kind"] }
  | { type: "done"; answer: Answer }
  | { type: "error"; message: string };

const SUGGESTIONS = [
  "What are the main approaches to federated learning in healthcare?",
  "What datasets exist for Bangla sentiment analysis?",
  "How do I find a research collaborator here?",
  "What can people without an account see about me?",
];

const MAX_TURNS = 15;
const IN_APP_PATH = /^\/(?!\/)[\w\-/?=&.]*$/;

// The thread lives while the app is open (like the website's session storage).
let savedTurns: Turn[] = [];

function recentTurns(turns: Turn[]) {
  return turns
    .filter((turn) => turn.status === "done" && turn.answer?.answer)
    .slice(-3)
    .map((turn) => ({ question: turn.question.slice(0, 300), answer: (turn.answer?.answer ?? "").slice(0, 700) }));
}

type Block = { type: "p"; lines: string[] } | { type: "ol"; start: number; items: string[] } | { type: "ul"; items: string[] };

function toBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let last: Block | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#{1,6}\s+/, "");
    if (!line) {
      last = undefined;
      continue;
    }
    const numbered = line.match(/^(\d{1,2})[.)]\s+(.+)$/);
    const bullet = line.match(/^[-•*]\s+(.+)$/);
    if (numbered) {
      if (last?.type === "ol") last.items.push(numbered[2]);
      else blocks.push((last = { type: "ol", start: Number(numbered[1]), items: [numbered[2]] }));
    } else if (bullet) {
      if (last?.type === "ul") last.items.push(bullet[1]);
      else blocks.push((last = { type: "ul", items: [bullet[1]] }));
    } else if (last?.type === "p") last.lines.push(line);
    else blocks.push((last = { type: "p", lines: [line] }));
  }
  return blocks;
}

function paperLink(paper: Paper) {
  return paper.landingPageUrl || (paper.doi ? `https://doi.org/${paper.doi}` : "") || paper.pdfUrl || "";
}

/** **bold** and [n] citation markers inside a line. */
function Inline({ text, papers }: { text: string; papers: Paper[] }) {
  return (
    <>
      {text.split(/(\*\*[^*\n]+\*\*|\[\d+\])/g).map((piece, index) => {
        if (/^\*\*[^*\n]+\*\*$/.test(piece)) {
          return (
            <T key={index} weight="semibold" size={15.5}>
              {piece.slice(2, -2)}
            </T>
          );
        }
        const marker = piece.match(/^\[(\d+)\]$/);
        if (marker) {
          const paper = papers[Number(marker[1]) - 1];
          if (!paper) return null;
          const link = paperLink(paper);
          return (
            <T key={index} weight="bold" size={13} color={colors.primary} onPress={link ? () => void openWebPage(link) : undefined}>
              [{marker[1]}]
            </T>
          );
        }
        return <Fragment key={index}>{piece}</Fragment>;
      })}
    </>
  );
}

function AnswerView({ answer, onAsk, onNavigate }: { answer: Answer; onAsk: (question: string) => void; onNavigate: (href: string) => void }) {
  const links = (answer.links ?? []).filter((link) => IN_APP_PATH.test(link.href));
  return (
    <View style={{ gap: 14 }}>
      {answer.answer.trim() ? (
        <View style={{ gap: 8 }}>
          {toBlocks(answer.answer).map((block, index) =>
            block.type === "p" ? (
              <T key={index} size={15.5} leading={1.5} selectable>
                {block.lines.map((line, lineIndex) => (
                  <Fragment key={lineIndex}>
                    {lineIndex > 0 ? "\n" : ""}
                    <Inline text={line} papers={answer.papers} />
                  </Fragment>
                ))}
              </T>
            ) : (
              <View key={index} style={{ gap: 4 }}>
                {block.items.map((item, itemIndex) => (
                  <View key={itemIndex} style={{ flexDirection: "row", gap: 8 }}>
                    <T size={15.5} leading={1.5} color={colors.muted} style={{ minWidth: 18 }}>
                      {block.type === "ol" ? `${block.start + itemIndex}.` : "•"}
                    </T>
                    <T size={15.5} leading={1.5} style={{ flex: 1 }} selectable>
                      <Inline text={item} papers={answer.papers} />
                    </T>
                  </View>
                ))}
              </View>
            ),
          )}
        </View>
      ) : null}

      {links.length > 0 ? (
        <View style={{ gap: 6 }}>
          {links.map((link) => (
            <Pressable key={link.href} onPress={() => onNavigate(link.href)} accessibilityRole="link" style={({ pressed }) => [styles.link, pressed && { backgroundColor: colors.primaryTint }]}>
              <T weight="semibold" size={14.5} color={colors.primary} style={{ flex: 1 }}>
                {link.label}
              </T>
              <ArrowRight size={16} color={colors.primary} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {answer.papers.length > 0 ? (
        <View style={{ gap: 10 }}>
          <T weight="bold" size={12} color={colors.muted} uppercase tracking={1}>
            {answer.papersPending ? "Papers found" : "Papers cited"}
          </T>
          {answer.papers.map((paper, index) => {
            const link = paperLink(paper);
            return (
              <Pressable key={paper.id} onPress={link ? () => void openWebPage(link) : undefined} accessibilityRole="link" style={({ pressed }) => [styles.paper, pressed && { backgroundColor: colors.fill }]}>
                <T weight="bold" size={13} color={colors.primary} style={{ width: 22 }}>
                  {index + 1}
                </T>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T weight="semibold" size={14.5} leading={1.35}>
                    {paper.title}
                  </T>
                  <T size={12.5} color={colors.muted} numberOfLines={1}>
                    {paper.authors.slice(0, 3).map((author) => author.name).join(", ") || "Unknown authors"}
                    {paper.year ? ` · ${paper.year}` : ""}
                  </T>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                      <Quote size={12} color={colors.muted} />
                      <T size={12.5} color={colors.muted}>
                        {paper.citationCount} citations
                      </T>
                    </View>
                    {paper.journal?.name ? (
                      <T size={12.5} color={colors.muted} italic numberOfLines={1} style={{ flexShrink: 1 }}>
                        {paper.journal.name}
                      </T>
                    ) : null}
                    {paper.pdfUrl ? (
                      <T size={12.5} weight="semibold" color={colors.success} onPress={() => void openWebPage(paper.pdfUrl as string)}>
                        Free PDF
                      </T>
                    ) : null}
                  </View>
                </View>
                {link ? <ExternalLink size={15} color={colors.faint} /> : <FileText size={15} color={colors.faint} />}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {answer.members.length > 0 ? (
        <View style={{ gap: 10 }}>
          <T weight="bold" size={12} color={colors.muted} uppercase tracking={1}>
            Researchers on AcademicOrbit
          </T>
          {answer.members.map((member) => (
            <Pressable key={member.id} onPress={() => onNavigate(`/researchers/${member.id}`)} accessibilityRole="button" style={({ pressed }) => [styles.member, pressed && { backgroundColor: colors.fill }]}>
              <Avatar name={member.fullName} uri={member.profilePicUrl} size={38} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="semibold" size={14.5} numberOfLines={1}>
                  {member.fullName}
                </T>
                <T size={12.5} color={colors.muted} numberOfLines={2}>
                  {member.reason || member.department || ""}
                </T>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {answer.relatedQueries.length > 0 ? (
        <View style={{ gap: 6 }}>
          <T weight="bold" size={12} color={colors.muted} uppercase tracking={1}>
            Ask next
          </T>
          {answer.relatedQueries.map((query) => (
            <T key={query} size={14.5} color={colors.primary} onPress={() => onAsk(query)} accessibilityRole="button" style={{ paddingVertical: 3 }}>
              {query}
            </T>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function AssistantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [turns, setTurnsState] = useState<Turn[]>(savedTurns);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const turnsRef = useRef(turns);

  const setTurns = useCallback((update: (current: Turn[]) => Turn[]) => {
    setTurnsState((current) => {
      const next = update(current).slice(-MAX_TURNS);
      turnsRef.current = next;
      savedTurns = next.filter((turn) => turn.status !== "pending");
      return next;
    });
  }, []);

  const ask = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;
      if (trimmed.length > 500) {
        setQuestion(trimmed);
        return;
      }
      const turnId = `${Date.now()}`;
      const history = recentTurns(turnsRef.current);
      setTurns((current) => [...current, { id: turnId, question: trimmed, status: "pending", answer: null, errorMessage: null, stage: "routing" }]);
      setQuestion("");
      setBusy(true);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
      const settle = (patch: Partial<Turn>) => setTurns((current) => current.map((turn) => (turn.id === turnId ? { ...turn, ...patch } : turn)));
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) {
          settle({ status: "error", errorMessage: "Your session expired. Sign in again to keep asking." });
          return;
        }
        const response = await expoFetch(`${SITE_URL}/api/assistant`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ question: trimmed, page: "", history }),
        });
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          settle({ status: "error", errorMessage: payload?.error || "That did not work. Please try again." });
          return;
        }
        if (!response.body) {
          settle({ status: "error", errorMessage: "That did not work. Please try again." });
          return;
        }
        let draft: Answer | null = null;
        let settled = false;
        const handle = (event: AssistantEvent) => {
          switch (event.type) {
            case "status":
              settle({ stage: event.stage });
              return;
            case "papers":
              draft = { kind: "research", answer: "", papers: event.papers, papersPending: true, members: [], relatedQueries: [], totalFound: event.totalFound, searchedFor: event.searchedFor };
              settle({ answer: draft });
              return;
            case "members":
              if (!draft) return;
              draft = { ...draft, members: event.members };
              settle({ answer: draft });
              return;
            case "answer_progress":
              if (!draft) {
                if (!event.kind) return;
                draft = { kind: event.kind, answer: "", papers: [], members: [], relatedQueries: [], totalFound: 0, searchedFor: "" };
              }
              draft = { ...draft, answer: event.text };
              settle({ answer: draft });
              return;
            case "done":
              settled = true;
              settle({ status: "done", answer: event.answer, stage: undefined });
              return;
            case "error":
              settled = true;
              settle({ status: "error", errorMessage: event.message });
              return;
          }
        };
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf("\n");
          while (newline !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            newline = buffer.indexOf("\n");
            if (!line) continue;
            try {
              handle(JSON.parse(line) as AssistantEvent);
            } catch {
              // A line that cannot be read is not a reason to lose the rest.
            }
          }
        }
        const rest = buffer.trim();
        if (rest) {
          try {
            handle(JSON.parse(rest) as AssistantEvent);
          } catch {
            // ignore
          }
        }
        if (!settled) settle({ status: "error", errorMessage: "The answer stopped partway. Please try again." });
      } catch (error) {
        logDev("ASSISTANT ERROR:", error);
        settle({ status: "error", errorMessage: "Could not reach the assistant. Check your connection." });
      } finally {
        setBusy(false);
      }
    },
    [busy, setTurns],
  );

  const navigate = (href: string) => {
    const route = routeForLink(href) ?? (href.startsWith("/researchers/") ? href : null);
    if (route) router.push(route as never);
  };

  const clear = async () => {
    const ok = await confirmAction({ title: "Clear the conversation?", message: "The questions and answers on this screen are removed.", confirmLabel: "Clear" });
    if (ok) setTurns(() => []);
  };

  return (
    <Screen style={{ backgroundColor: colors.sheet }}>
      <Header
        title="Research assistant"
        subtitle="Research questions and help with AcademicOrbit"
        right={turns.length > 0 && !busy ? <IconButton icon={Trash2} label="Clear the conversation" onPress={() => void clear()} /> : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 22, paddingBottom: 24 }}>
          {turns.length === 0 ? (
            <View style={{ gap: 14 }}>
              <View style={styles.hello}>
                <Sparkles size={26} color={colors.orbitInk} />
                <T weight="bold" size={20} leading={1.3}>
                  Ask about research or using AcademicOrbit
                </T>
                <T size={14.5} color={colors.muted} leading={1.45}>
                  Research answers are written only from published papers it finds first, with the papers listed, and the members here who work on
                  the same topic.
                </T>
              </View>
              <T weight="bold" size={12} color={colors.muted} uppercase tracking={1}>
                Try
              </T>
              {SUGGESTIONS.map((item) => (
                <Pressable key={item} onPress={() => void ask(item)} accessibilityRole="button" style={({ pressed }) => [styles.suggestion, pressed && { backgroundColor: colors.fill }]}>
                  <T size={15} style={{ flex: 1 }}>
                    {item}
                  </T>
                  <ArrowRight size={16} color={colors.muted} />
                </Pressable>
              ))}
            </View>
          ) : (
            turns.map((turn) => (
              <View key={turn.id} style={{ gap: 12 }}>
                <View style={styles.question}>
                  <T size={15.5} color={colors.white} leading={1.4}>
                    {turn.question}
                  </T>
                </View>
                {turn.answer ? <AnswerView answer={turn.answer} onAsk={(next) => void ask(next)} onNavigate={navigate} /> : null}
                {turn.status === "pending" ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <ActivityIndicator color={colors.orbitInk} />
                    <T size={14} color={colors.muted}>
                      {turn.stage === "searching" ? "Searching the literature…" : turn.stage === "writing" ? "Writing the answer…" : "Reading your question…"}
                    </T>
                  </View>
                ) : null}
                {turn.status === "error" ? (
                  <View style={styles.error}>
                    <T size={14.5} color={colors.dangerInk} leading={1.4}>
                      {turn.errorMessage}
                    </T>
                    <T weight="semibold" size={14.5} color={colors.primary} onPress={() => void ask(turn.question)}>
                      Try again
                    </T>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </ScrollView>

        {turns.length > 0 && !busy ? (
          <ChipRow>
            {SUGGESTIONS.slice(2).map((item) => (
              <Chip key={item} label={item} onPress={() => void ask(item)} />
            ))}
          </ChipRow>
        ) : null}

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          <TextInput
            value={question}
            onChangeText={setQuestion}
            placeholder="Ask about research or using AcademicOrbit…"
            placeholderTextColor={colors.faint}
            multiline
            maxLength={500}
            selectionColor={colors.primary}
            accessibilityLabel="Your question"
            style={styles.input}
          />
          <Pressable
            onPress={() => void ask(question)}
            disabled={busy || !question.trim()}
            accessibilityRole="button"
            accessibilityLabel="Ask"
            style={[styles.send, (busy || !question.trim()) && { opacity: 0.4 }]}
          >
            {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Send size={18} color={colors.white} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hello: { gap: 8, borderRadius: 16, backgroundColor: colors.orbitSoft, padding: 16 },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  question: { alignSelf: "flex-end", maxWidth: "85%", borderRadius: 18, borderBottomRightRadius: 6, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 9 },
  link: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, backgroundColor: colors.primarySoft, paddingHorizontal: 12, paddingVertical: 10 },
  paper: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 10, paddingVertical: 6 },
  member: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 10, paddingVertical: 4 },
  error: { gap: 6, borderRadius: 12, backgroundColor: colors.dangerSoft, padding: 12 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
    backgroundColor: colors.sheet,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 130,
    borderRadius: 21,
    backgroundColor: colors.fill,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.orbitInk, alignItems: "center", justifyContent: "center" },
});
