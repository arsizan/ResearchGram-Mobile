import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";

import { Button } from "@/components/ui/Controls";
import { BookOpen, ExternalLink, FileText, Quote, Search as SearchIcon, Sparkles, TrendingUp, X } from "@/components/ui/icons";
import { Header, RowLine, Screen } from "@/components/ui/Screen";
import { T } from "@/components/ui/Text";
import { colors, fonts, hitSlop } from "@/constants/theme";
import { SITE_URL } from "@/lib/env";
import { openWebPage } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { logDev } from "@/lib/util";

/*
 * 6 Dec 2026: Discover (the website's /discover): search 250 million
 * published works through the website's research search (OpenAlex and
 * Semantic Scholar). Every result shows its citations, journal metrics, a
 * short summary and links to the free PDF and the DOI.
 */

type Paper = {
  id: string;
  doi: string | null;
  title: string;
  abstract: string | null;
  tldr: string | null;
  year: number | null;
  authors: { name: string; institution: string | null }[];
  journal: { name: string; twoYearMeanCitedness: number | null; hIndex: number | null } | null;
  citationCount: number;
  influentialCitationCount: number | null;
  isOpenAccess: boolean;
  pdfUrl: string | null;
  landingPageUrl: string | null;
  topics: string[];
};

type SearchResult = {
  query: string;
  totalFound: number;
  papers: Paper[];
  diagnostics: { openAlexOk: boolean; journalMetricsOk: boolean; semanticScholarOk: boolean; tookMs: number; notes: string[] };
};

const EXAMPLE_SEARCHES = [
  "federated learning for medical imaging",
  "rice leaf disease detection CNN",
  "low-cost IoT air quality monitoring",
  "Bangla natural language processing",
];

function formatAuthors(authors: Paper["authors"]) {
  if (authors.length === 0) return "Unknown authors";
  const names = authors.slice(0, 3).map((author) => author.name);
  if (authors.length > 3) names.push(`+${authors.length - 3} more`);
  return names.join(", ");
}

function compactNumber(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value);
}

function Metric({ icon: Icon, value, label }: { icon: typeof Quote; value: string; label: string }) {
  return (
    <View style={styles.metric}>
      <Icon size={13} color={colors.muted} />
      <T size={12.5} color={colors.text} weight="semibold">
        {value}
      </T>
      <T size={12.5} color={colors.muted}>
        {label}
      </T>
    </View>
  );
}

function PaperRow({ paper }: { paper: Paper }) {
  const journal = paper.journal;
  const link = paper.landingPageUrl || (paper.doi ? `https://doi.org/${paper.doi}` : "");
  return (
    <View style={styles.paper}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
        <T weight="semibold" size={16.5} leading={1.3} color={link ? colors.primaryDark : colors.text} onPress={link ? () => void openWebPage(link) : undefined} style={{ flex: 1 }}>
          {paper.title}
        </T>
        {paper.isOpenAccess ? (
          <View style={styles.oa}>
            <T weight="bold" size={10.5} color={colors.success} uppercase tracking={0.5}>
              Open access
            </T>
          </View>
        ) : null}
      </View>
      <T size={13.5} color={colors.muted} numberOfLines={2}>
        {formatAuthors(paper.authors)}
        {paper.authors[0]?.institution ? ` · ${paper.authors[0].institution}` : ""}
      </T>
      <T size={13.5} color={colors.muted} italic numberOfLines={1}>
        {journal?.name || "Unknown venue"}
        {paper.year ? ` · ${paper.year}` : ""}
      </T>
      {paper.tldr ? (
        <View style={styles.tldr}>
          <Sparkles size={14} color={colors.orbitInk} />
          <T size={14} leading={1.42} style={{ flex: 1 }}>
            {paper.tldr}
          </T>
        </View>
      ) : paper.abstract ? (
        <T size={14} leading={1.42} numberOfLines={4}>
          {paper.abstract}
        </T>
      ) : null}
      <View style={styles.metrics}>
        <Metric icon={Quote} value={compactNumber(paper.citationCount)} label="citations" />
        {paper.influentialCitationCount !== null ? (
          <Metric icon={TrendingUp} value={compactNumber(paper.influentialCitationCount)} label="influential" />
        ) : null}
        {journal?.twoYearMeanCitedness !== null && journal?.twoYearMeanCitedness !== undefined ? (
          <Metric icon={BookOpen} value={journal.twoYearMeanCitedness.toFixed(2)} label="journal impact" />
        ) : null}
        {journal?.hIndex !== null && journal?.hIndex !== undefined ? <Metric icon={FileText} value={compactNumber(journal.hIndex)} label="journal h-index" /> : null}
      </View>
      {paper.topics.length > 0 ? (
        <T size={12.5} color={colors.primary} numberOfLines={2}>
          {paper.topics.join(" · ")}
        </T>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
        {paper.pdfUrl ? <Button label="Free PDF" size="sm" variant="soft" icon={FileText} onPress={() => void openWebPage(paper.pdfUrl as string)} /> : null}
        {paper.doi ? <Button label="DOI" size="sm" variant="outline" icon={ExternalLink} onPress={() => void openWebPage(`https://doi.org/${paper.doi}`)} /> : null}
      </View>
    </View>
  );
}

export default function DiscoverScreen() {
  const params = useLocalSearchParams<{ q?: string }>();
  const initial = typeof params.q === "string" ? params.q : "";
  const [query, setQuery] = useState(initial);
  const [submitted, setSubmitted] = useState(initial.trim());
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const requestRef = useRef(0);

  useEffect(() => {
    const q = submitted.trim();
    if (!q) return;
    const requestId = ++requestRef.current;
    void (async () => {
      setSearching(true);
      setErrorMessage("");
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        if (requestId === requestRef.current) {
          setErrorMessage("Your session expired. Sign in again to keep searching.");
          setSearching(false);
        }
        return;
      }
      try {
        const response = await fetch(`${SITE_URL}/api/research?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${token}` } });
        const payload = await response.json().catch(() => null);
        if (requestId !== requestRef.current) return;
        if (!response.ok) {
          setErrorMessage((payload as { error?: string } | null)?.error || "Search failed. Please try again.");
          setResult(null);
          return;
        }
        setResult(payload as SearchResult);
      } catch (error) {
        logDev("DISCOVER ERROR:", error);
        if (requestId === requestRef.current) setErrorMessage("Could not reach the search service. Check your connection.");
      } finally {
        if (requestId === requestRef.current) setSearching(false);
      }
    })();
  }, [submitted]);

  const run = (value: string) => {
    setQuery(value);
    setSubmitted(value.trim());
  };

  const degraded = result ? !result.diagnostics.journalMetricsOk || !result.diagnostics.semanticScholarOk : false;

  const top = (
    <View style={styles.top}>
      <T size={14} color={colors.muted} leading={1.45}>
        Search 250 million published works. Every result carries its citations, journal metrics and a free PDF link where one exists.
      </T>
      <View style={styles.field}>
        <SearchIcon size={18} color={colors.muted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => run(query)}
          placeholder="e.g. federated learning for medical imaging"
          placeholderTextColor={colors.faint}
          returnKeyType="search"
          autoCorrect={false}
          selectionColor={colors.primary}
          accessibilityLabel="Search the research literature"
          style={styles.input}
        />
        {query ? (
          <Pressable onPress={() => setQuery("")} hitSlop={hitSlop} accessibilityRole="button" accessibilityLabel="Clear search">
            <X size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      <Button label={searching ? "Searching…" : "Search"} full disabled={searching || !query.trim()} onPress={() => run(query)} />
      {errorMessage ? (
        <T size={14} color={colors.dangerInk} leading={1.4}>
          {errorMessage}
        </T>
      ) : null}
      {!result && !searching && !errorMessage ? (
        <View style={{ gap: 8 }}>
          <T weight="bold" size={12} color={colors.muted} uppercase tracking={1}>
            Try one of these
          </T>
          {EXAMPLE_SEARCHES.map((term) => (
            <T key={term} size={15} color={colors.primary} onPress={() => run(term)} accessibilityRole="button" style={{ paddingVertical: 4 }}>
              {term}
            </T>
          ))}
        </View>
      ) : null}
      {searching ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ActivityIndicator color={colors.primary} />
          <T size={14} color={colors.muted}>
            Searching OpenAlex and Semantic Scholar…
          </T>
        </View>
      ) : null}
      {result && !searching ? (
        <View style={{ gap: 6 }}>
          <T size={14} color={colors.muted}>
            <T weight="bold" size={14}>
              {result.totalFound.toLocaleString()}
            </T>{" "}
            works match. Showing the {result.papers.length} most relevant. ({result.diagnostics.tookMs} ms)
          </T>
          {degraded ? (
            <T size={13} color={colors.warningInk} leading={1.4}>
              Some enrichment was unavailable for this search
              {result.diagnostics.notes.length > 0 ? `: ${result.diagnostics.notes.join("; ")}` : ""}. Titles, citations and links are unaffected.
            </T>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen>
      <Header title="Discover" subtitle="Search published research" />
      <FlatList
        data={result && !searching ? result.papers : []}
        keyExtractor={(paper) => paper.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={top}
        renderItem={({ item }) => <PaperRow paper={item} />}
        ItemSeparatorComponent={() => <RowLine inset={16} />}
        ListEmptyComponent={
          result && !searching ? (
            <T size={14.5} color={colors.muted} style={{ padding: 16, backgroundColor: colors.sheet }}>
              No works matched. Try other words.
            </T>
          ) : undefined
        }
        ListFooterComponent={<View style={{ height: 32 }} />}
        style={{ backgroundColor: colors.paper }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { gap: 14, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16, marginBottom: 8 },
  field: {
    height: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 23,
    backgroundColor: colors.fill,
    paddingHorizontal: 14,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 16, color: colors.text, paddingVertical: 0 },
  paper: { gap: 6, backgroundColor: colors.sheet, paddingHorizontal: 16, paddingVertical: 16 },
  oa: { borderRadius: 6, backgroundColor: colors.successSoft, paddingHorizontal: 6, paddingVertical: 2 },
  tldr: { flexDirection: "row", gap: 8, borderRadius: 10, backgroundColor: colors.orbitSoft, padding: 10 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 2 },
  metric: { flexDirection: "row", alignItems: "center", gap: 4 },
});
