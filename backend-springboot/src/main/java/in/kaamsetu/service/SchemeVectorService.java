package in.kaamsetu.service;

import in.kaamsetu.util.PrivacyGuard;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
import org.springframework.stereotype.Service;

/**
 * Zero-Token 256-dim Local Semantic Vector DB for KaamSetu schemes.
 *
 * Eliminates Gemini API calls for routine semantic scheme searches, duplicate checks,
 * and factual Q&A (documents, eligibility, benefits, official portals), and provides
 * compact ~90-token RAG chunks when Gemini reasoning or regional-language replies are needed.
 */
@Service
public class SchemeVectorService {

  private static final int DIMS = 256;

  private static final Set<String> STOP_WORDS = Set.of(
      "the", "is", "are", "for", "and", "with", "that", "this", "from", "what", "which",
      "how", "can", "does", "need", "have", "want", "get", "about", "scheme", "schemes",
      "yojana", "govt", "government", "india", "indian", "please", "tell", "give", "show",
      "me", "my", "do", "to", "in", "of", "on", "a", "an", "i", "be");

  private static final Map<String, List<String>> SYNONYMS = Map.ofEntries(
      Map.entry("farmer", List.of("kisan", "krishi", "agriculture", "crop", "farm", "land")),
      Map.entry("kisan", List.of("farmer", "agriculture", "krishi", "crop", "land")),
      Map.entry("woman", List.of("women", "mahila", "ladki", "ladli", "beti", "mother", "sister")),
      Map.entry("women", List.of("woman", "mahila", "ladki", "ladli", "beti", "mother", "sister")),
      Map.entry("mahila", List.of("women", "woman", "ladki", "ladli", "female")),
      Map.entry("house", List.of("housing", "awas", "home", "ghar", "pmay")),
      Map.entry("housing", List.of("house", "awas", "home", "ghar", "pmay")),
      Map.entry("awas", List.of("housing", "house", "home", "ghar", "pmay")),
      Map.entry("health", List.of("ayushman", "hospital", "medical", "doctor", "swasthya", "insurance")),
      Map.entry("ayushman", List.of("health", "hospital", "medical", "insurance", "pmjay")),
      Map.entry("student", List.of("education", "scholarship", "college", "school", "vidya")),
      Map.entry("education", List.of("student", "scholarship", "college", "school", "vidya")),
      Map.entry("loan", List.of("mudra", "credit", "business", "svanidhi", "employment")),
      Map.entry("job", List.of("employment", "rozgar", "mgnrega", "work", "skill")),
      Map.entry("pension", List.of("vridha", "elderly", "senior", "old", "widow", "atal")),
      Map.entry("solar", List.of("surya", "rooftop", "electricity", "bijli")),
      Map.entry("gas", List.of("ujjwala", "lpg", "cylinder", "cooking")));

  private static final Pattern ASKS_DOCS = Pattern.compile(
      "\\b(document|documents|paper|papers|checklist|proof|certificate|required|bring)\\b",
      Pattern.CASE_INSENSITIVE);
  private static final Pattern ASKS_ELIG = Pattern.compile(
      "\\b(eligib|who can apply|qualify|criteria|income limit|age limit)\\b",
      Pattern.CASE_INSENSITIVE);
  private static final Pattern ASKS_BENEFIT = Pattern.compile(
      "\\b(benefit|amount|money|rupee|subsidy|how much|payout|assistance)\\b",
      Pattern.CASE_INSENSITIVE);
  private static final Pattern ASKS_PORTAL = Pattern.compile(
      "\\b(portal|website|link|where to apply|how to apply|official site|url|register)\\b",
      Pattern.CASE_INSENSITIVE);
  private static final Pattern ASKS_DISCOVERY = Pattern.compile(
      "\\b(which scheme|what scheme|schemes for|recommend|find scheme|available for|list schemes)\\b",
      Pattern.CASE_INSENSITIVE);
  private static final Pattern COMPLEX_PERSONAL = Pattern.compile(
      "\\b(rejected|pending|installment stopped|joint khata|dispute|spelling mistake|deceased|complaint|status stuck)\\b",
      Pattern.CASE_INSENSITIVE);

  public record VectorEntry(
      String schemeId,
      Map<String, Object> scheme,
      double[] vector,
      String compactChunk) {}

  public record SearchHit(VectorEntry entry, double score) {}

  private final SchemeCatalogService catalogService;
  private final Map<String, VectorEntry> index = new ConcurrentHashMap<>();
  private final AtomicInteger directHits = new AtomicInteger(0);
  private final AtomicInteger tokensSaved = new AtomicInteger(0);

  public SchemeVectorService(SchemeCatalogService catalogService) {
    this.catalogService = catalogService;
    rebuildFromCatalog();
  }

  public int rebuildFromCatalog() {
    List<Map<String, Object>> all = catalogService.listSchemes("all", "all", "All", "");
    int count = 0;
    for (Map<String, Object> scheme : all) {
      if (upsertScheme(scheme)) {
        count++;
      }
    }
    return count;
  }

  public boolean upsertScheme(Map<String, Object> scheme) {
    String id = asString(scheme.get("id"));
    if (id.isEmpty()) return false;

    String chunk = formatCompactChunk(scheme);
    String fullText = String.join(
        " ",
        asString(scheme.get("name")),
        asString(scheme.get("shortName")),
        asString(scheme.get("stateLabel")),
        asString(scheme.get("stateCode")),
        asString(scheme.get("sector")),
        asString(scheme.get("benefitLine")),
        asString(scheme.get("documentHint")),
        asString(scheme.get("summary")),
        extractListTitles(scheme.get("checklist"), "title"),
        extractListTitles(scheme.get("questions"), "title"));

    index.put(id, new VectorEntry(id, scheme, embedLocal256(fullText), chunk));
    return true;
  }

  public boolean isNearDuplicate(Map<String, Object> candidate, double threshold) {
    String id = asString(candidate.get("id"));
    if (index.containsKey(id)) return true;
    String text = String.join(
        " ",
        asString(candidate.get("name")),
        asString(candidate.get("shortName")),
        asString(candidate.get("stateLabel")),
        asString(candidate.get("sector")),
        asString(candidate.get("summary")));
    double[] qVec = embedLocal256(text);
    for (VectorEntry entry : index.values()) {
      if (dotCosine(qVec, entry.vector()) >= threshold) {
        return true;
      }
    }
    return false;
  }

  public List<SearchHit> search(String query, int topK) {
    if (query == null || query.isBlank()) return List.of();
    double[] qVec = embedLocal256(query);
    List<SearchHit> hits = new ArrayList<>();
    for (VectorEntry entry : index.values()) {
      double score = dotCosine(qVec, entry.vector());
      if (score > 0.05) {
        hits.add(new SearchHit(entry, score));
      }
    }
    hits.sort(Comparator.comparingDouble(SearchHit::score).reversed());
    return hits.size() > topK ? hits.subList(0, topK) : hits;
  }

  public Map<String, Object> resolveQuestion(
      String question, String languageName, String activeSchemeName) {
    String safeQ = PrivacyGuard.redactPii(question == null ? "" : question.trim());
    boolean isEnglish = languageName == null
        || languageName.isBlank()
        || languageName.toLowerCase(Locale.ROOT).startsWith("en");

    List<SearchHit> hits = search(safeQ, 3);
    VectorEntry activeEntry = null;
    if (activeSchemeName != null && !activeSchemeName.isBlank()) {
      String target = activeSchemeName.toLowerCase(Locale.ROOT);
      for (VectorEntry e : index.values()) {
        String name = asString(e.scheme().get("name")).toLowerCase(Locale.ROOT);
        String shortName = asString(e.scheme().get("shortName")).toLowerCase(Locale.ROOT);
        if (name.equals(target) || shortName.equals(target) || target.contains(shortName)) {
          activeEntry = e;
          break;
        }
      }
    }

    VectorEntry targetEntry = (!hits.isEmpty() && hits.get(0).score() >= 0.32)
        ? hits.get(0).entry()
        : (activeEntry != null ? activeEntry : (!hits.isEmpty() ? hits.get(0).entry() : null));

    StringBuilder compactCtx = new StringBuilder();
    for (int i = 0; i < Math.min(2, hits.size()); i++) {
      if (i > 0) compactCtx.append("\n");
      compactCtx.append(hits.get(i).entry().compactChunk());
    }
    if (compactCtx.isEmpty() && activeEntry != null) {
      compactCtx.append(activeEntry.compactChunk());
    }

    Map<String, Object> out = new HashMap<>();
    out.put("answeredDirectly", false);
    out.put("compactContext", compactCtx.toString());

    if (isEnglish && !COMPLEX_PERSONAL.matcher(safeQ).find()) {
      if (ASKS_DISCOVERY.matcher(safeQ).find() && !hits.isEmpty() && hits.get(0).score() >= 0.22) {
        List<String> lines = new ArrayList<>();
        for (int i = 0; i < Math.min(3, hits.size()); i++) {
          Map<String, Object> s = hits.get(i).entry().scheme();
          lines.add(asString(s.get("shortName")) + " (" + asString(s.get("stateLabel")) + "): "
              + asString(s.get("benefitLine")) + " — portal: " + asString(s.get("portalLabel")));
        }
        Map<String, Object> first = hits.get(0).entry().scheme();
        directHits.incrementAndGet();
        tokensSaved.addAndGet(450);
        out.put("answeredDirectly", true);
        out.put("answer", "Based on our Firestore Vector DB, top matching schemes are: "
            + String.join(" | ", lines)
            + ". KaamSetu is an independent preparation aid; verify final eligibility on the official .gov.in portal.");
        out.put("followUps", List.of(
            "What documents are required for " + asString(first.get("shortName")) + "?",
            "Who is eligible for " + asString(first.get("shortName")) + "?"));
        return out;
      }

      if (targetEntry != null) {
        Map<String, Object> s = targetEntry.scheme();
        String name = asString(s.get("name"));
        String shortName = asString(s.get("shortName"));
        String state = asString(s.get("stateLabel"));
        String portal = asString(s.get("portalLabel"));
        String answer = null;

        if (ASKS_DOCS.matcher(safeQ).find()) {
          String docs = extractListTitles(s.get("checklist"), "title");
          answer = "For " + name + " (" + state + "), prepare these documents: "
              + (docs.isEmpty() ? asString(s.get("documentHint")) : docs)
              + ". Never share Aadhaar numbers or OTPs here — submit originals directly on " + portal + ".";
        } else if (ASKS_ELIG.matcher(safeQ).find()) {
          String checks = extractListTitles(s.get("questions"), "shortLabel");
          answer = "For " + name + " (" + state + "), key official eligibility checks cover: "
              + (checks.isEmpty() ? asString(s.get("summary")) : checks)
              + ". Benefit: " + asString(s.get("benefitLine"))
              + ". Verify final eligibility directly on " + portal + ".";
        } else if (ASKS_BENEFIT.matcher(safeQ).find()) {
          answer = name + " (" + state + ") provides: " + asString(s.get("benefitLine"))
              + ". Review full official guidelines on " + portal + ".";
        } else if (ASKS_PORTAL.matcher(safeQ).find()) {
          answer = "The official government portal for " + name + " is "
              + asString(s.get("portalUrl")) + " (" + portal
              + "). KaamSetu is an independent preparation assistant — complete your checklist here, then submit directly on "
              + portal + ".";
        }

        if (answer != null) {
          directHits.incrementAndGet();
          tokensSaved.addAndGet(420);
          out.put("answeredDirectly", true);
          out.put("answer", answer);
          out.put("followUps", List.of(
              "What documents do I need for " + shortName + "?",
              "Where is the official portal for " + shortName + "?"));
          return out;
        }
      }
    }

    return out;
  }

  public Map<String, Object> stats() {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("indexedSchemes", index.size());
    m.put("localVectorDims", DIMS);
    m.put("localVectorModel", "local-tfidf-256");
    m.put("zeroTokenDirectHits", directHits.get());
    m.put("estimatedTokensSaved", tokensSaved.get());
    return m;
  }

  private static double[] embedLocal256(String text) {
    double[] vec = new double[DIMS];
    List<String> words = tokenize(text);
    for (int i = 0; i < words.size(); i++) {
      String w = words.get(i);
      addFeature(vec, "w:" + w, 1.0);
      if (i + 1 < words.size()) {
        addFeature(vec, "b:" + w + "_" + words.get(i + 1), 1.25);
      }
      if (w.length() >= 4 && w.length() <= 16) {
        for (int c = 0; c <= w.length() - 3; c++) {
          addFeature(vec, "c:" + w.substring(c, c + 3), 0.25);
        }
      }
    }
    double normSq = 0;
    for (double v : vec) normSq += v * v;
    double norm = Math.sqrt(normSq);
    if (norm == 0) norm = 1.0;
    for (int i = 0; i < DIMS; i++) {
      vec[i] = Math.round((vec[i] / norm) * 10000.0) / 10000.0;
    }
    return vec;
  }

  private static void addFeature(double[] vec, String feat, double weight) {
    int h = fnv1a32(feat);
    int idx = Integer.remainderUnsigned(h, DIMS);
    vec[idx] += ((h & 1) == 0 ? 1.0 : -1.0) * weight;
  }

  private static int fnv1a32(String s) {
    int hash = 0x811c9dc5;
    for (int i = 0; i < s.length(); i++) {
      hash ^= s.charAt(i);
      hash *= 0x01000193;
    }
    return hash;
  }

  private static List<String> tokenize(String text) {
    String cleaned = text == null ? "" : text.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9\\s]", " ");
    String[] raw = cleaned.split("\\s+");
    List<String> out = new ArrayList<>();
    for (String w : raw) {
      if (w.length() < 2 || STOP_WORDS.contains(w)) continue;
      out.add(w);
      List<String> syns = SYNONYMS.get(w);
      if (syns != null) out.addAll(syns);
    }
    return out;
  }

  private static double dotCosine(double[] a, double[] b) {
    double sum = 0;
    for (int i = 0; i < Math.min(a.length, b.length); i++) sum += a[i] * b[i];
    return sum;
  }

  @SuppressWarnings("unchecked")
  private static String extractListTitles(Object listObj, String key) {
    if (!(listObj instanceof List<?> list)) return "";
    List<String> items = new ArrayList<>();
    for (Object item : list) {
      if (item instanceof Map<?, ?> map) {
        String val = asString(((Map<String, Object>) map).get(key));
        if (!val.isEmpty()) items.add(val);
      }
      if (items.size() >= 4) break;
    }
    return String.join(", ", items);
  }

  private static String formatCompactChunk(Map<String, Object> s) {
    String docs = extractListTitles(s.get("checklist"), "title");
    String raw = String.join(
        " | ",
        asString(s.get("name")) + " (" + asString(s.get("shortName")) + ")",
        asString(s.get("stateLabel")) + " | " + asString(s.get("sector")),
        "Benefit: " + asString(s.get("benefitLine")),
        "Docs: " + (docs.isEmpty() ? asString(s.get("documentHint")) : docs),
        "Portal: " + asString(s.get("portalLabel")),
        asString(s.get("summary")));
    return raw.length() > 680 ? raw.substring(0, 680) : raw;
  }

  private static String asString(Object v) {
    return v == null ? "" : String.valueOf(v).trim();
  }
}
