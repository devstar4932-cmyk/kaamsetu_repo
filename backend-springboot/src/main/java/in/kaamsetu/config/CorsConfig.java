package in.kaamsetu.config;

import java.util.Arrays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class CorsConfig implements WebMvcConfigurer {

  @Value("${kaamsetu.cors.allowed-origins}")
  private String allowedOrigins;

  @Value("${APP_URL:}")
  private String appUrl;

  @Override
  public void addCorsMappings(CorsRegistry registry) {
    java.util.List<String> patterns = new java.util.ArrayList<>(
        Arrays.stream(allowedOrigins.split(","))
            .map(String::trim)
            .map(s -> s.replaceAll("/+$", ""))
            .filter(s -> !s.isEmpty() && !"*".equals(s) && (s.startsWith("http://") || s.startsWith("https://")))
            .toList());
    String cleanAppUrl = appUrl == null ? "" : appUrl.trim().replaceAll("/+$", "");
    if (!cleanAppUrl.isEmpty() && !"*".equals(cleanAppUrl)
        && (cleanAppUrl.startsWith("http://") || cleanAppUrl.startsWith("https://"))) {
      patterns.add(cleanAppUrl);
    }
    // Allow Google Cloud Shell & AI Studio Web Preview origins
    patterns.add("https://*.cloudshell.dev");
    patterns.add("https://ais-dev-*.run.app");
    patterns.add("https://ais-pre-*.run.app");

    registry.addMapping("/api/**")
        .allowedOriginPatterns(patterns.toArray(String[]::new))
        .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
        .allowedHeaders(
            "Content-Type",
            "Authorization",
            "X-Sync-Secret",
            "X-KaamSetu-Uid",
            "X-Requested-With")
        .maxAge(600);
  }
}
