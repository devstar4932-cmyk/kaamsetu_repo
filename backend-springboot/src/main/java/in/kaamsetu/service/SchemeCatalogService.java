package in.kaamsetu.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.InputStream;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

/**
 * Serves all 43 Central, State, and UT government scheme schemas dynamically
 * from classpath:data/schemes.json so the frontend never hardcodes scheme rules.
 */
@Service
public class SchemeCatalogService {

  private final List<Map<String, Object>> schemes;

  public SchemeCatalogService(ObjectMapper objectMapper) {
    List<Map<String, Object>> loaded;
    try {
      ClassPathResource resource = new ClassPathResource("data/schemes.json");
      try (InputStream is = resource.getInputStream()) {
        loaded = objectMapper.readValue(is, new TypeReference<List<Map<String, Object>>>() {});
      }
    } catch (Exception ex) {
      throw new IllegalStateException("Failed to load classpath:data/schemes.json", ex);
    }
    this.schemes = Collections.unmodifiableList(loaded);
  }

  public List<Map<String, Object>> listSchemes(
      String level, String state, String sector, String query) {
    String normLevel = normalize(level);
    String normState = normalize(state);
    String normSector = normalize(sector);
    String normQuery = normalize(query);

    return schemes.stream()
        .filter(s -> {
          if (!normLevel.isEmpty() && !"all".equals(normLevel)) {
            if (!normLevel.equals(normalize(asString(s.get("level"))))) {
              return false;
            }
          }
          if (!normState.isEmpty() && !"all".equals(normState)) {
            String sState = normalize(asString(s.get("state")));
            String sLevel = normalize(asString(s.get("level")));
            if (!normState.equals(sState) && !"central".equals(sLevel)) {
              return false;
            }
          }
          if (!normSector.isEmpty() && !"all".equals(normSector)) {
            if (!normSector.equals(normalize(asString(s.get("sector"))))) {
              return false;
            }
          }
          if (!normQuery.isEmpty()) {
            String haystack = String.join(
                " ",
                asString(s.get("name")),
                asString(s.get("shortName")),
                asString(s.get("ministry")),
                asString(s.get("sector")),
                asString(s.get("state")),
                asString(s.get("tagline")),
                asString(s.get("summary")),
                asString(s.get("benefit"))).toLowerCase(Locale.ROOT);
            return haystack.contains(normQuery);
          }
          return true;
        })
        .toList();
  }

  public Optional<Map<String, Object>> findById(String id) {
    if (id == null || id.isBlank()) {
      return Optional.empty();
    }
    return schemes.stream()
        .filter(s -> id.equals(asString(s.get("id"))))
        .findFirst();
  }

  public int count() {
    return schemes.size();
  }

  private static String asString(Object value) {
    return value == null ? "" : String.valueOf(value);
  }

  private static String normalize(String value) {
    return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
  }
}
