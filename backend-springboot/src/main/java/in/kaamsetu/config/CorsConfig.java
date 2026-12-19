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

  @Override
  public void addCorsMappings(CorsRegistry registry) {
    String[] origins = Arrays.stream(allowedOrigins.split(","))
        .map(String::trim)
        .map(s -> s.replaceAll("/+$", ""))
        .filter(s -> !s.isEmpty() && !"*".equals(s) && (s.startsWith("http://") || s.startsWith("https://")))
        .toArray(String[]::new);

    registry.addMapping("/api/**")
        .allowedOrigins(origins)
        .allowedMethods("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS")
        .allowedHeaders(
            "Content-Type",
            "Authorization",
            "X-Sync-Secret",
            "X-KaamSetu-Uid",
            "X-Kaamsetu-Uid",
            "X-Requested-With")
        .maxAge(600);
  }
}
